# %% [markdown]
# # 04 · ML on the same table
#
# So far, a data engineer (notebooks 01 and 03) and an analyst (notebook 02) have used your table. In this last notebook a data scientist uses it too: you train a small machine-learning model that predicts which visits to the shop end in a purchase. The model reads the very same Iceberg table, with no export and no copy, and you finish with one picture that puts analytics and the model side by side.
#
# **What you'll learn**
# - What a classifier is, and what features, labels and a train/test split are
# - How to build training data straight from an Iceberg table, without leaking the answer into it
# - How to train a logistic regression model with a Spark ML pipeline
# - How to judge a model with AUC and a confusion matrix
# - How to chart analytics and model results together, from one copy of the data
#
# **Time:** ~40 minutes
#
# **Before you start:** run `03_changing_data_and_history.ipynb`. The model uses the table as notebook 03 left it: 1,207 events, including the late arrivals. You don't need any machine-learning experience. Every idea is explained when it first comes up.

# %% [markdown]
# Run the setup cell. It loads the helpers, starts Spark, and checks that notebooks 01 and 03 have been done: the table must exist, and it must contain `late_01`, one of the late events that notebook 03 adds.

# %%
from lab_utils import *

spark = get_spark()
require_table(spark, EVENT_TABLE, "01_iceberg_with_spark.ipynb")

if spark.table(EVENT_TABLE).filter(F.col("event_id") == "late_01").count() == 0:
    raise LabPrerequisiteError(
        f"The table iceberg.{EVENT_TABLE} doesn't have the late events from notebook 03 yet. "
        "Open and run 03_changing_data_and_history.ipynb first, then come back here."
    )
print(f"Ready — Spark {spark.version} is running and {EVENT_TABLE} has the changes from notebook 03.")

# %% [markdown]
# ## 1. Machine learning in five minutes
#
# **Machine learning (ML)** means letting a program learn a rule from examples, instead of writing the rule yourself. What it learns is called a **model**: you give it a new example, and it returns a prediction.
#
# The question in this notebook: *will a visit to the shop end in a purchase?* Each visit is a **session**: all the events with the same `session_id`, from the first page the visitor opens until they leave. A shop could use the answer while the visitor is still browsing, for example to decide who gets a reminder or a discount.
#
# A model that sorts examples into groups is called a **classifier**. Ours has two groups, *buys* and *doesn't buy*. The words you'll meet:
#
# - **Example**: one thing to make a prediction for. Here, one session.
# - **Features**: the facts the model gets about each example, as numbers. For instance: how many pages the visitor viewed, how often they added something to the cart, and which channel they came from.
# - **Label**: the correct answer for an example, which is what the model learns to predict. Here it's 1 if the session contains a purchase and 0 if it doesn't.
# - **Training**: showing the model many examples whose labels are known, so it can find a pattern that links the features to the label.
# - **Probability**: for a new session, the classifier doesn't just say yes or no. It gives the probability of a purchase, a number from 0 (certainly not) to 1 (certainly yes), and it predicts *buys* when that probability is above 0.5.
#
# To find out whether a model is any good, you test it on examples it has never seen, like an exam with new questions. So you keep some sessions apart before training, and grade the model on them afterwards.
#
# | Step | What happens | Section |
# |---|---|---|
# | 1 | Look at the sessions in the table | 1 |
# | 2 | Turn each session into features and a label | 2 |
# | 3 | Split the sessions into a training group and a test group | 3 |
# | 4 | Train the classifier on the training group | 4 |
# | 5 | Grade it on the test group | 5 |
# | 6 | Draw analytics and model results in one picture | 6 |
#
# Everything happens in Spark, on the table you built. Nothing is exported: there's no CSV file of training data and no separate feature table. Spark reads the Iceberg table, and every later step is a DataFrame in memory that disappears when you stop Spark.
#
# Keep in mind that this is a teaching model, trained on a small synthetic (made-up) dataset. It shows the steps of the work. It isn't a model you'd use in a real shop.

# %% [markdown]
# Start with the raw material. Each event has an `event_type`. On a typical visit, people view product pages (`page_view`), search (`search`), put products in their cart (`add_to_cart`), go to the checkout (`checkout`), and finally pay (`purchase`). The cell counts the event types in your table, then shows every event of one session in time order.

# %%
events = spark.table(EVENT_TABLE)
events.groupBy("event_type").count().orderBy(F.desc("count")).show()

events.filter(F.col("session_id") == "s001").orderBy("event_ts").select(
    "event_ts", "event_type", "product_id", "channel", "device", "region", "latency_ms"
).show(truncate=False)

# %% [markdown]
# Session `s001` came from the app on a phone, in the `central` region. The visitor looked at products and added some to the cart, then went to the checkout and bought. `latency_ms` is how long the shop took to respond, in milliseconds. The channel, device and region are the same for every event of a session.
#
# How many sessions are there? The cell also counts the table's snapshots now, so that section 6 can check that training a model didn't change the table.

# %%
n_events = events.count()
n_sessions = events.select("session_id").distinct().count()
snapshots_at_start = spark.sql(f"SELECT COUNT(*) AS n FROM {EVENT_TABLE}.snapshots").first()["n"]
print(f"{n_events:,} events in {n_sessions} sessions. The table has {snapshots_at_start} snapshots.")
assert n_events == 1207, f"Expected 1,207 events, got {n_events:,}"
assert n_sessions == 307, f"Expected 307 sessions, got {n_sessions}"

# %% [markdown]
# > ✅ **Checkpoint** — The table has **1,207** events in **307** sessions: the 300 sessions of the original week, plus one session for each of the 7 late arrivals from notebook 03.

# %% [markdown]
# ## 2. Features and labels, without peeking at the answer
#
# The label is easy to compute: a session's label is 1 if any of its events is a `purchase`. The features need more care.
#
# The classic trap in machine learning is **label leakage**: a feature that contains the answer, or that only exists because of the answer. A model trained with such a feature gets a superb grade, like a student who saw the answer sheet before the exam, but it has learned nothing useful.
#
# Your table holds a perfect example. The cell below marks, for each session, whether it reached the checkout and whether it bought. `F.when(condition, 1).otherwise(0)` gives 1 for each event of that type and 0 for the others, so the `F.max` of it over a session is 1 if the session has at least one such event.

# %%
per_session = events.groupBy("session_id").agg(
    F.max(F.when(F.col("event_type") == "checkout", 1).otherwise(0)).alias("reached_checkout"),
    F.max(F.when(F.col("event_type") == "purchase", 1).otherwise(0)).alias("bought"),
)
per_session.groupBy("reached_checkout", "bought").count().orderBy("reached_checkout", "bought").show()

# %% [markdown]
# Every session that reached the checkout bought something, and none of the others did, apart from the 7 late sessions, which hold a single purchase event and nothing else. A model that knew "reached the checkout" would be right almost every time, and it would be useless: by the time a visitor is at the checkout, you no longer need a prediction. The `purchase` event itself is, of course, the answer.
#
# So the features use only **browsing events**, `page_view`, `search` and `add_to_cart`: what the shop knows about a visitor *while they are still shopping*. Only the label looks at all the events.
#
# `groupBy("session_id").agg(...)` turns the browsing events into one row per session, with one column for each calculation:
#
# - `F.count("*")`: the number of browsing events in the session.
# - `F.sum(F.when(...).otherwise(0))`: the number of events of one type (each matching event adds 1).
# - `F.avg("latency_ms")`: how long the shop took to respond, on average.
# - `F.first(...)`: the region, device and channel are the same for every event of a session, so the first event's value is as good as any.
#
# The label is a decimal number (`1.0` or `0.0`) because Spark's machine-learning library expects labels in that form.

# %%
browsing = events.filter(F.col("event_type").isin("page_view", "search", "add_to_cart"))

features = browsing.groupBy("session_id").agg(
    F.count("*").alias("number_of_events"),
    F.sum(F.when(F.col("event_type") == "page_view", 1).otherwise(0)).alias("page_views"),
    F.sum(F.when(F.col("event_type") == "search", 1).otherwise(0)).alias("searches"),
    F.sum(F.when(F.col("event_type") == "add_to_cart", 1).otherwise(0)).alias("adds_to_cart"),
    F.avg("latency_ms").alias("avg_latency_ms"),
    F.first("region").alias("region"),
    F.first("device").alias("device"),
    F.first("channel").alias("channel"),
)

labels = events.groupBy("session_id").agg(
    F.max(F.when(F.col("event_type") == "purchase", 1.0).otherwise(0.0)).alias("label")
)

# %% [markdown]
# An inner join puts each session's features and label in one row. A session with no browsing events has no row in `features`, so the join leaves it out. That's the case for the 7 late sessions: each holds only a purchase, with no browsing to learn from.
#
# As always in Spark, `training_data` is a plan, not a stored table (lazy evaluation, from notebook 01).

# %%
training_data = features.join(labels, "session_id")
training_data.orderBy("session_id").show(5)
training_data.groupBy("label").count().orderBy("label").show()

n_training = training_data.count()
n_buyers = training_data.filter(F.col("label") == 1.0).count()
assert n_training == 300, f"Expected 300 training sessions, got {n_training}"
assert n_buyers == 126, f"Expected 126 sessions with a purchase, got {n_buyers}"
print(f"{n_training} sessions with features and a label: {n_buyers} bought, {n_training - n_buyers} didn't.")

# %% [markdown]
# > ✅ **Checkpoint** — **300** sessions have features and a label: **126** with a purchase and **174** without. The 7 late sessions have no browsing events, so they're left out. Every feature comes from browsing events only, so none of them gives the answer away.

# %% [markdown]
# ## 3. Split into training and test sessions
#
# To grade a model fairly, you test it on sessions it never saw during training. This is the **train/test split**. Most sessions, the **training set**, are used to train the model. The rest, the **test set**, are kept back for grading. Sessions kept back like this are called *held-out* sessions. A common choice is 80% for training and 20% for testing.
#
# The split should come out the same every time you run the notebook, so that results can be repeated and compared. So instead of picking sessions at random, the split is calculated from the session id:
#
# - `F.xxhash64("session_id")` computes a **hash**: a large whole number calculated from the text. The same id always gives the same number, but similar ids give completely different numbers, so the numbers look random.
# - `F.pmod(..., F.lit(5))` takes the remainder after dividing that number by 5, which is always 0, 1, 2, 3 or 4 (`pmod` means "positive modulo": the result is never negative, even when the hash is). This number is the session's **fold**: one of five groups of roughly equal size.
# - Fold 0 becomes the test set (about 20%). Folds 1 to 4 become the training set (about 80%).

# %%
split = training_data.withColumn("fold", F.pmod(F.xxhash64("session_id"), F.lit(5)))
train = split.filter("fold <> 0")
test = split.filter("fold = 0")

sets = split.withColumn("set", F.when(F.col("fold") == 0, "test").otherwise("train"))
sets.groupBy("set", "label").count().orderBy("set", "label").show()

# %% [markdown]
# Both sets need buyers *and* non-buyers. A model can't learn what a buyer looks like without seeing any, and it can't be graded on buyers if the test set has none.

# %%
n_train, n_test = train.count(), test.count()
print(f"Training sessions: {n_train}. Test sessions: {n_test}.")
assert n_train + n_test == 300, f"Expected the two sets to hold all 300 sessions, got {n_train + n_test}"
assert (n_train, n_test) == (239, 61), f"Expected 239 training and 61 test sessions, got {n_train} and {n_test}"
assert train.select("label").distinct().count() == 2, "The training set needs sessions with and without a purchase"
assert test.select("label").distinct().count() == 2, "The test set needs sessions with and without a purchase"

# %% [markdown]
# > ✅ **Checkpoint** — **239** training sessions and **61** test sessions (roughly 80% and 20%), with buyers and non-buyers in both. Run the notebook again and you get exactly the same split.

# %% [markdown]
# ## 4. Train a classifier
#
# You'll use **logistic regression**, one of the simplest classifiers and a good first choice. It gives each feature a weight: a positive weight pushes a session towards *buys*, a negative one towards *doesn't buy*. For each session it adds up weight × value over all the features, then turns the total into a probability between 0 and 1. Training means finding the weights that fit the training sessions best.
#
# Models only understand numbers, so the text columns (`region`, `device`, `channel`) need translating first. Spark's machine-learning library does it with a chain of steps:
#
# 1. **StringIndexer** gives each text value a number. For `channel`, for example, `social` might become 0 and `web` 1. `handleInvalid="keep"` puts a value that never appeared in training into an extra group of its own, instead of failing.
# 2. **OneHotEncoder** turns each of those numbers into a set of 0/1 values, one per possible value: "is the channel `web`?", "is it `app`?", and so on. Without this step, the model would treat `web` (1) as "more" than `social` (0), which means nothing.
# 3. **VectorAssembler** packs all the features of a session into a single column called `features`. It holds a **vector**, a list of numbers, which is the form Spark's models expect.
# 4. **LogisticRegression** learns the weights. `maxIter=20` lets training improve the weights at most 20 times. `regParam=0.1` keeps the weights small, so the model can't simply memorise its 239 training sessions (that's called *overfitting*) and does better on sessions it hasn't seen.
#
# A **pipeline** chains these steps. `pipeline.fit(train)` learns everything from the training sessions only: which number each text value gets, and the weights. The result, `model`, is the trained pipeline, and `model.transform(...)` runs other sessions through exactly the same steps. Learning even the text-to-number step from the training set keeps the test fair: nothing about the test sessions reaches the model.
#
# `fit` is an action, so training happens in this cell. It takes a few seconds. You may see two `WARN` lines that mention `BLAS`: Spark looks for an optimised maths library, doesn't find one, and uses its own built-in code instead. They're harmless.

# %%
from pyspark.ml import Pipeline
from pyspark.ml.classification import LogisticRegression
from pyspark.ml.feature import OneHotEncoder, StringIndexer, VectorAssembler

numeric_features = ["number_of_events", "page_views", "searches", "adds_to_cart", "avg_latency_ms"]
categorical = ["region", "device", "channel"]

indexers = [StringIndexer(inputCol=c, outputCol=c + "_idx", handleInvalid="keep") for c in categorical]
encoder = OneHotEncoder(inputCols=[c + "_idx" for c in categorical], outputCols=[c + "_vec" for c in categorical])
assembler = VectorAssembler(inputCols=numeric_features + [c + "_vec" for c in categorical], outputCol="features")
classifier = LogisticRegression(maxIter=20, regParam=0.1)

pipeline = Pipeline(stages=indexers + [encoder, assembler, classifier])
model = pipeline.fit(train)
print(f"Model trained on {n_train} sessions.")

# %% [markdown]
# Now ask the model about the test sessions, which it has never seen. `transform` adds three columns:
#
# - `probability`: two numbers that add up to 1, the probability of *no purchase* and then of *purchase*.
# - `prediction`: `1.0` (buys) when the probability of a purchase is above 0.5, otherwise `0.0`.
# - `rawPrediction`: the model's internal score, before it becomes a probability. You won't need it.
#
# `vector_to_array` turns the probability vector into an ordinary array, so `[1]` picks its second number: the probability of a purchase.

# %%
from pyspark.ml.functions import vector_to_array

predictions = model.transform(test)
predictions.select(
    "session_id",
    "label",
    "prediction",
    F.round(vector_to_array("probability")[1], 3).alias("purchase_probability"),
).orderBy("session_id").show(8)

n_predicted = predictions.count()
assert n_predicted == 61, f"Expected a prediction for each of the 61 test sessions, got {n_predicted}"

# %% [markdown]
# Read a few rows. Session `s017` bought (`label` 1.0), and the model gave it a high purchase probability, so it predicted 1.0: right, and confident. Session `s014` also bought, but got a probability below 0.5, so the model missed it.
#
# > ✅ **Checkpoint** — A model trained on the **239** training sessions gives each of the **61** test sessions a purchase probability and a prediction.

# %% [markdown]
# ## 5. How good is the model?
#
# The first idea is to count the share of right predictions. But that number depends on where you put the cut-off (here 0.5), and it can flatter a model when one group is much bigger than the other. A more reliable grade is the **AUC**, short for *area under the ROC curve* (you'll often see it written "ROC AUC"). The name is technical, but the meaning is simple. Take one test session that bought and one that didn't: the AUC is the chance that the model gives the buyer the higher purchase probability.
#
# - **0.5** is a coin toss: the model can't tell buyers from non-buyers.
# - **1.0** is perfect: every buyer gets a higher probability than every non-buyer.
#
# Anything clearly above 0.5 means the model has learned something real. A score very close to 1.0 deserves suspicion: it's often a sign of label leakage.
#
# `BinaryClassificationEvaluator` computes the AUC from the predictions and the labels (AUC is what it measures by default).

# %%
from pyspark.ml.evaluation import BinaryClassificationEvaluator

auc = BinaryClassificationEvaluator().evaluate(predictions)
print(f"Held-out sessions: {n_predicted}, ROC AUC: {auc:.3f}")
assert auc > 0.6, f"Expected the model to clearly beat guessing (AUC above 0.6), got {auc:.3f}"

# %% [markdown]
# In our test runs the AUC is 0.845: for about 85 of every 100 pairs of a buyer and a non-buyer, the model gives the buyer the higher probability. That's good for a handful of counts and three text columns. But keep it in proportion: there are only 61 test sessions, so a session or two scored differently would move the AUC by a few hundredths.
#
# A **confusion matrix** shows where the model is right and where it's wrong. It counts the test sessions in a 2 × 2 table, comparing the actual answer (`label`) with the predicted one (`prediction`):
#
# | | predicted: no purchase | predicted: purchase |
# |---|---|---|
# | **actually no purchase** | correct | false alarm |
# | **actually purchase** | missed buyer | correct |
#
# The cell counts each combination with `groupBy`, then copies the four counts into a small Python list, `matrix`, for the chart in section 6. `matrix[1][0]`, for example, is the number of buyers (actual 1) predicted as non-buyers (predicted 0).

# %%
confusion = predictions.groupBy("label", "prediction").count()
confusion.orderBy("label", "prediction").show()

matrix = [[0, 0], [0, 0]]  # matrix[actual][predicted]
for row in confusion.collect():
    matrix[int(row["label"])][int(row["prediction"])] = row["count"]

total = sum(matrix[0]) + sum(matrix[1])
correct = matrix[0][0] + matrix[1][1]
print(f"Correct: {correct} of {total} ({correct / total:.0%}). False alarms: {matrix[0][1]}. Missed buyers: {matrix[1][0]}.")
assert total == 61, f"Expected the confusion matrix to count all 61 test sessions, got {total}"

# %% [markdown]
# In our test runs the model got 44 of the 61 test sessions right (72%), raised 6 false alarms and missed 11 buyers. Unlike the AUC, these counts depend on the 0.5 cut-off. A lower cut-off would catch more buyers, at the price of more false alarms. Which mistake costs more is a business question: a buyer you didn't notice, or a discount given to someone who wasn't going to buy anyway?
#
# > ✅ **Checkpoint** — The AUC is well above the 0.5 of guessing (0.845 in our test runs), and the confusion matrix accounts for all **61** test sessions.

# %% [markdown]
# ## 6. The whole story in one picture
#
# Finish with one figure that shows analytics and machine learning side by side, all computed from the same table:
#
# 1. **Revenue by region**: a classic report, the total `gross_revenue` per region. It includes the corrected and late purchases from notebook 03.
# 2. **Session conversion by channel**: the share of sessions that ended in a purchase (the **conversion rate**). It's a rate per *session*. Dividing purchase events by all events would answer a different question, because most events in a buying session aren't purchases. So the cell takes each session's channel, joins its label (1.0 or 0.0), and averages the labels per channel: the average of ones and zeros is the share of ones. This chart uses all 307 sessions, including the 7 late ones, which all bought. The model only used the 300 sessions with browsing history.
# 3. **The confusion matrix** from section 5.
#
# The figure is drawn by **matplotlib**, Python's best-known plotting library. matplotlib runs in plain Python, not in Spark, so it needs the numbers in Python, which is what `collect()` does. That's only safe for small results. So Spark does the heavy work of grouping the 1,207 events, and only the answers come back: 5 region totals and 4 channel rates. The events themselves stay in the Iceberg table.

# %%
revenue = events.groupBy("region").agg(F.sum("gross_revenue").alias("revenue")).orderBy("region").collect()

session_channels = events.select("session_id", "channel").distinct()
conversion = (
    session_channels.join(labels, "session_id")
    .groupBy("channel")
    .agg(F.avg("label").alias("conversion_rate"))
    .orderBy("channel")
    .collect()
)

for row in revenue:
    print(f"{row['region']:>8}: revenue {row['revenue']:,.2f}")
for row in conversion:
    print(f"{row['channel']:>8}: {row['conversion_rate']:.0%} of sessions bought")

# %% [markdown]
# Now draw the three panels. `plt.subplots(1, 3)` makes a figure with three charts in a row, called `axes[0]`, `axes[1]` and `axes[2]`. The title counts the events in the table rather than typing the number in. Revenue values are exact decimals, and `float(...)` turns them into ordinary numbers for matplotlib.

# %%
import matplotlib.pyplot as plt

fig, axes = plt.subplots(1, 3, figsize=(15, 4.5), layout="constrained")
fig.suptitle(f"Raw data to ML | {events.count():,} events | AUC {auc:.2f}", fontsize=15)

axes[0].bar([row["region"] for row in revenue], [float(row["revenue"]) for row in revenue], color="#2a78d6")
axes[0].set(title="Revenue by region", xlabel="Region", ylabel="Revenue (synthetic currency units)")

axes[1].bar([row["channel"] for row in conversion], [100 * row["conversion_rate"] for row in conversion], color="#2a78d6")
axes[1].set(title="Session conversion by channel", xlabel="Channel", ylabel="Sessions with a purchase (%)", ylim=(0, 100))

axes[2].imshow(matrix, cmap="Blues")
biggest = max(max(row) for row in matrix)
for actual in range(2):
    for predicted in range(2):
        count = matrix[actual][predicted]
        axes[2].text(predicted, actual, str(count), ha="center", va="center", fontsize=18,
                     color="white" if count > biggest / 2 else "black")
axes[2].set(
    title=f"Model predictions for {total} test sessions",
    xlabel="Predicted", ylabel="Actual",
    xticks=[0, 1], xticklabels=["no purchase", "purchase"],
    yticks=[0, 1], yticklabels=["no purchase", "purchase"],
)

plt.show()

# %% [markdown]
# Three views of the same events: a report, a business rate and a model result. In an older setup these would often come from three copies of the data: a warehouse table for the report, a dashboard extract, and a CSV export for the data scientist, each refreshed on its own schedule. Here they all come from one table, at its latest snapshot.
#
# And nothing was written. The cell below checks that the table still has the same snapshots as at the start of this notebook.

# %%
snapshots_now = spark.sql(f"SELECT COUNT(*) AS n FROM {EVENT_TABLE}.snapshots").first()["n"]
rows_now = spark.table(EVENT_TABLE).count()
assert snapshots_now == snapshots_at_start, f"Expected {snapshots_at_start} snapshots, as at the start, got {snapshots_now}"
assert rows_now == 1207, f"Expected the table to still have 1,207 rows, got {rows_now:,}"
print(f"Still {snapshots_now} snapshots and {rows_now:,} rows: this notebook only read the table.")

# %% [markdown]
# > ✅ **Checkpoint** — One figure shows revenue, session conversion and the model's results, all calculated from the **1,207** events in your table. The table still has the same snapshots as when this notebook started: nothing was exported, copied or written.
#
# > 🔍 **Look under the hood** — Open the storage console at **http://localhost:9001/rustfs/console/** (account `lab-admin`, key `lab-password-123`), go to `warehouse` → `open_lakehouse/` → `events_enriched/` → `metadata/`, and click **Refresh**. No new files have appeared since notebook 03, and there's no other folder next to `events_enriched/`: the training data never existed as files. If the data scientist needs this exact training set again later, even after the table has changed, reading today's snapshot with time travel (notebook 03) rebuilds it exactly.

# %% [markdown]
# ### ✍️ Your turn: does one more feature help?
#
# Does it matter how many *different* products a visitor looks at? Someone comparing several products might be closer to buying than someone who looked at only one, or the other way round. Find out:
#
# 1. For each session, count the different products in its browsing events. Call the column `distinct_products`.
# 2. Add that column to `training_data`, and split the sessions with the same `fold` rule as in section 3. The test set then holds exactly the same 61 sessions as before, which makes the comparison fair.
# 3. Train the same pipeline with `distinct_products` added to the features, and compute the AUC on the new test set.
#
# Store the new AUC (a number) in a variable called **`auc_with_new_feature`**. There's no single right answer here: the check cell shows your AUC next to the one from section 5.
#
# <details><summary>💡 Hint</summary>
#
# `F.countDistinct("product_id")` counts the different values in a column. Use it inside `browsing.groupBy("session_id").agg(...)`, then join the result to `training_data` on `session_id`. Add the `fold` column exactly as in section 3.
#
# For the pipeline, you can reuse `indexers`, `encoder` and `classifier`. Only the assembler needs replacing: make a new `VectorAssembler` whose `inputCols` also include `"distinct_products"`. Then `fit` on the new training set, `transform` the new test set, and evaluate as in section 5.
#
# </details>

# %% tags=["solution"]
extra = browsing.groupBy("session_id").agg(F.countDistinct("product_id").alias("distinct_products"))
split_plus = training_data.join(extra, "session_id").withColumn("fold", F.pmod(F.xxhash64("session_id"), F.lit(5)))
train_plus = split_plus.filter("fold <> 0")
test_plus = split_plus.filter("fold = 0")

assembler_plus = VectorAssembler(
    inputCols=numeric_features + ["distinct_products"] + [c + "_vec" for c in categorical],
    outputCol="features",
)
model_plus = Pipeline(stages=indexers + [encoder, assembler_plus, classifier]).fit(train_plus)
auc_with_new_feature = BinaryClassificationEvaluator().evaluate(model_plus.transform(test_plus))
print(f"Test sessions: {test_plus.count()}. AUC with distinct_products: {auc_with_new_feature:.3f}")

# %%
import numbers

answer = globals().get("auc_with_new_feature")
base_auc = globals().get("auc")
if isinstance(answer, numbers.Real) and not isinstance(answer, bool) and 0 < answer < 1:
    if isinstance(base_auc, numbers.Real):
        print(f"✅ auc_with_new_feature: {answer:.3f} (without distinct_products: {base_auc:.3f}, difference {answer - base_auc:+.3f})")
    else:
        print(f"✅ auc_with_new_feature: {answer:.3f} (run section 5 to compare it with the model without distinct_products)")
    print("The test set is small, so a difference of a few hundredths can come from just one or two sessions: treat it as a hint, not proof.")
elif answer is None:
    print("❌ Not yet — auc_with_new_feature: no answer yet")
else:
    print(f"❌ Not yet — auc_with_new_feature: expected a number between 0 and 1, got {answer!r}")

# %% [markdown]
# ## Finish
#
# What you did:
# - Built training data straight from your Iceberg table, with features from browsing events only, so no feature gave the answer away.
# - Split the sessions reproducibly with a hash, trained a logistic regression pipeline, and graded it on held-out sessions with AUC and a confusion matrix.
# - Drew revenue, session conversion and the model's results in one figure, from the same 1,207 events, without exporting or writing anything.
#
# That's the whole course: one copy of the data in open files, used by Spark pipelines, Trino SQL and a machine-learning model, with every change recorded as a snapshot.
#
# **Next:** you've finished the course. To do it again from the start, or to give a colleague a clean lab, open `99_reset_my_lab.ipynb`.
#
# Run the cell below to stop Spark. Then use **Kernel → Shut Down Kernel** before opening the next notebook. Each notebook starts its own Spark engine, and closing it frees memory.

# %%
spark.stop()
