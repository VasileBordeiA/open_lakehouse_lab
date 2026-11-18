"""Run the lab notebooks top to bottom, the way a learner would, and check the results.

Runs inside the jupyter container (`make test`). Each notebook gets its own fresh
kernel, whose working folder is the notebook's own folder (as in JupyterLab).
"""
from pathlib import Path

import nbformat
import pandas as pd
import pytest
from nbclient import NotebookClient
from nbclient.exceptions import CellExecutionError
from pyspark.sql import Row

from lab_utils import EVENT_TABLE, LAB_DB, F, check, column_exists, get_spark, table_exists, trino_sql

LEARNER_DIR = Path("/lab/notebooks")
SOLUTIONS_DIR = Path("/lab/solutions")


def run_notebook(path: Path, timeout: int = 600) -> nbformat.NotebookNode:
    """Execute every cell of a notebook in a new kernel; raise on the first error."""
    nb = nbformat.read(path, as_version=4)
    client = NotebookClient(
        nb,
        timeout=timeout,
        kernel_name="python3",
        resources={"metadata": {"path": str(path.parent)}},
    )
    client.execute()
    return nb


def reset_lab() -> None:
    """Drop every table in the learner namespace (with PURGE), then the namespace."""
    spark = get_spark()
    namespaces = [row[0] for row in spark.sql("SHOW NAMESPACES IN iceberg").collect()]
    if LAB_DB not in namespaces:
        return
    for row in spark.sql(f"SHOW TABLES IN iceberg.{LAB_DB}").collect():
        spark.sql(f"DROP TABLE IF EXISTS iceberg.{LAB_DB}.{row['tableName']} PURGE")
    spark.sql(f"DROP NAMESPACE IF EXISTS iceberg.{LAB_DB}")


def outputs_text(nb: nbformat.NotebookNode) -> str:
    """All printed and displayed output of a notebook, as one string."""
    parts = []
    for cell in nb.cells:
        for output in cell.get("outputs", []):
            if output.output_type == "stream":
                parts.append(output.text)
            elif output.output_type in ("execute_result", "display_data"):
                for mime in ("text/plain", "text/html"):
                    if mime in output.data:
                        parts.append(output.data[mime])
            elif output.output_type == "error":
                parts.append(f"{output.ename}: {output.evalue}")
    return "\n".join(parts)


def event_count() -> int:
    return int(trino_sql(f"SELECT COUNT(*) AS n FROM iceberg.{LAB_DB}.events_enriched")["n"][0])


def test_learner_00_01_execute():
    reset_lab()
    nb00 = run_notebook(LEARNER_DIR / "00_start_here.ipynb")
    nb01 = run_notebook(LEARNER_DIR / "01_iceberg_with_spark.ipynb")
    assert event_count() == 1200
    # Every unanswered exercise reaches its check and gives friendly "not yet"
    # feedback instead of an error: one exercise in 00, two in 01.
    assert outputs_text(nb00).count("❌ Not yet") == 1
    assert outputs_text(nb01).count("❌ Not yet") == 2

    # Run All on 01 again after a later notebook (03) changed the table must still
    # pass: the create step is skipped and the changed row count is explained.
    get_spark().sql(f"INSERT INTO iceberg.{EVENT_TABLE} SELECT * FROM iceberg.{EVENT_TABLE} WHERE event_id = 'e0001'")
    assert event_count() == 1201
    rerun = outputs_text(run_notebook(LEARNER_DIR / "01_iceberg_with_spark.ipynb"))
    assert "Already created — skipping" in rerun
    assert "has changed since it was created" in rerun
    assert rerun.count("❌ Not yet") == 2


def check_cell_source(notebook: Path, label: str) -> str:
    """Source of the cell that calls check() for this exercise label."""
    cells = nbformat.read(notebook, as_version=4).cells
    return next(c.source for c in cells if c.cell_type == "code" and f'check("{label}"' in c.source)


@pytest.mark.parametrize("answer", [
    None,
    ["workshop_shared", 1],                                          # mixed types
    [Row(namespace="open_lakehouse"), Row(namespace="workshop_shared")],  # rows, not names
    "open_lakehouse",
    42,
])
def test_namespaces_check_cell_never_raises(answer, capsys):
    source = check_cell_source(LEARNER_DIR / "00_start_here.ipynb", "namespaces")
    exec(source, {"check": check, "namespaces": answer})
    assert "❌ Not yet — namespaces" in capsys.readouterr().out


def test_solutions_00_01_all_correct():
    reset_lab()
    expected_checks = {
        "00_start_here.ipynb": ["✅ namespaces"],
        "01_iceberg_with_spark.ipynb": ["✅ rejected", "✅ busiest_date"],
    }
    for name, checks in expected_checks.items():
        text = outputs_text(run_notebook(SOLUTIONS_DIR / name))
        assert "❌" not in text, f"{name} has a failing check:\n{text}"
        for marker in checks:
            assert marker in text, f"{name} is missing '{marker}'"
    assert event_count() == 1200


# ---------------------------------------------------------------------------
# Notebooks 02 (SQL with Trino) and 03 (changing data and history)
# ---------------------------------------------------------------------------

NOTEBOOKS_00_03 = [
    "00_start_here.ipynb",
    "01_iceberg_with_spark.ipynb",
    "02_sql_with_trino.ipynb",
    "03_changing_data_and_history.ipynb",
]
SCRATCH_TABLE = f"{LAB_DB}.events_scratch"


def promo_rows() -> int:
    sql = f"SELECT count_if(promo_code IS NOT NULL) AS n FROM iceberg.{EVENT_TABLE}"
    return int(trino_sql(sql)["n"][0])


def snapshot_count() -> int:
    sql = f'SELECT COUNT(*) AS n FROM iceberg.{LAB_DB}."events_enriched$snapshots"'
    return int(trino_sql(sql)["n"][0])


def lab_is_after_03() -> bool:
    spark = get_spark()
    return (
        table_exists(spark, EVENT_TABLE)
        and column_exists(spark, EVENT_TABLE, "promo_code")
        and event_count() == 1207
        and promo_rows() == 7
    )


@pytest.fixture
def lab_after_03():
    """The lab as a learner leaves it after notebook 03 (built only if it isn't already)."""
    if not lab_is_after_03():
        reset_lab()
        for name in NOTEBOOKS_00_03:
            run_notebook(LEARNER_DIR / name)
    assert lab_is_after_03()


def test_skip_ahead_message():
    reset_lab()
    run_notebook(LEARNER_DIR / "00_start_here.ipynb")
    # Skipping notebook 01 stops 02 and 03 at their setup cell, naming the notebook to run.
    for name in ("02_sql_with_trino.ipynb", "03_changing_data_and_history.ipynb"):
        with pytest.raises(CellExecutionError) as error:
            run_notebook(LEARNER_DIR / name)
        message = str(error.value)
        assert "LabPrerequisiteError" in message, f"{name}:\n{message}"
        assert "01_iceberg_with_spark.ipynb" in message, f"{name}:\n{message}"


def test_solutions_02_03_all_correct():
    reset_lab()
    for name in NOTEBOOKS_00_03[:2]:
        run_notebook(SOLUTIONS_DIR / name)
    expected_checks = [
        ("02_sql_with_trino.ipynb", "✅ top3"),            # table at 1,200 rows
        ("03_changing_data_and_history.ipynb", "✅ initial_count"),
        ("02_sql_with_trino.ipynb", "✅ top3"),            # Run All again at 1,207 rows
    ]
    for name, marker in expected_checks:
        text = outputs_text(run_notebook(SOLUTIONS_DIR / name))
        assert "❌" not in text, f"{name} has a failing check:\n{text}"
        assert marker in text, f"{name} is missing '{marker}'"
    assert event_count() == 1207
    assert promo_rows() == 7
    assert not table_exists(get_spark(), SCRATCH_TABLE)


def test_notebook_03_tolerates_extra_snapshots(lab_after_03):
    # A learner's own change (for example in CloudBeaver) adds a snapshot; Run All must still pass.
    snapshots_before = snapshot_count()
    get_spark().sql(f"UPDATE iceberg.{EVENT_TABLE} SET promo_code = promo_code WHERE event_id = 'no-such-event'")
    assert snapshot_count() == snapshots_before + 1
    text = outputs_text(run_notebook(LEARNER_DIR / "03_changing_data_and_history.ipynb"))
    assert f"{snapshots_before + 1} snapshots" in text
    assert event_count() == 1207

def test_learner_02_03_execute():
    reset_lab()
    outputs = {name: outputs_text(run_notebook(LEARNER_DIR / name)) for name in NOTEBOOKS_00_03}
    assert event_count() == 1207
    assert promo_rows() == 7
    # The optional "go further" scratch table is cleaned up at the end of 03.
    assert not table_exists(get_spark(), SCRATCH_TABLE)
    # Each unanswered exercise gives friendly "not yet" feedback instead of an error.
    assert outputs["02_sql_with_trino.ipynb"].count("❌ Not yet") == 1
    assert outputs["03_changing_data_and_history.ipynb"].count("❌ Not yet") == 1


def test_notebook_03_rerun_is_safe(lab_after_03):
    snapshots_before = snapshot_count()
    text = outputs_text(run_notebook(LEARNER_DIR / "03_changing_data_and_history.ipynb"))
    assert "already applied" in text
    assert event_count() == 1207
    assert promo_rows() == 7
    # The guarded MERGE, ADD COLUMNS and UPDATE commit nothing on a re-run.
    assert snapshot_count() == snapshots_before
    assert not table_exists(get_spark(), SCRATCH_TABLE)


def spark_top3() -> list:
    rows = (
        get_spark().table(EVENT_TABLE)
        .groupBy("product_id").agg(F.sum("gross_revenue").alias("revenue"))
        .orderBy(F.desc("revenue"), "product_id")
        .limit(3)
        .collect()
    )
    return [row["product_id"] for row in rows]


@pytest.mark.parametrize("make_answer, verdict", [
    pytest.param(lambda top: None, "❌ Not yet — top3", id="no-answer"),
    pytest.param(lambda top: top, "✅ top3", id="list-of-ids"),
    pytest.param(lambda top: pd.DataFrame({"product_id": top, "revenue": [3, 2, 1]}), "✅ top3", id="trino-dataframe"),
    pytest.param(lambda top: top[::-1], "❌ Not yet — top3", id="wrong-order"),
    pytest.param(lambda top: pd.DataFrame({"id": top}), "❌ Not yet — top3", id="no-product_id-column"),
    pytest.param(lambda top: get_spark().createDataFrame([(t,) for t in top], ["product_id"]), "✅ top3",
                 id="spark-dataframe"),
    pytest.param(lambda top: "p01", "❌ Not yet — top3", id="string"),
    pytest.param(lambda top: 42, "❌ Not yet — top3", id="number"),
])
def test_top3_check_cell_never_raises(lab_after_03, make_answer, verdict, capsys):
    source = check_cell_source(LEARNER_DIR / "02_sql_with_trino.ipynb", "top3")
    answer = make_answer(spark_top3())
    exec(source, {"check": check, "spark": get_spark(), "F": F, "EVENT_TABLE": EVENT_TABLE, "top3": answer})
    assert verdict in capsys.readouterr().out


@pytest.mark.parametrize("answer, verdict", [
    pytest.param(None, "❌ Not yet — initial_count", id="no-answer"),
    pytest.param(1200, "✅ initial_count", id="number"),
    pytest.param(pd.DataFrame({"events": [1200]}), "✅ initial_count", id="whole-trino-result"),
    pytest.param(1207, "❌ Not yet — initial_count", id="current-count"),
    pytest.param("many", "❌ Not yet — initial_count", id="string"),
])
def test_initial_count_check_cell_never_raises(answer, verdict, capsys):
    source = check_cell_source(LEARNER_DIR / "03_changing_data_and_history.ipynb", "initial_count")
    exec(source, {"check": check, "initial_count": answer})
    assert verdict in capsys.readouterr().out
