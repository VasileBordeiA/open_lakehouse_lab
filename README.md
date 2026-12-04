# Open Lakehouse Lab

Build a small **lakehouse** on your own laptop, then take one dataset all the way from raw files to SQL analytics and a machine-learning model. Everything runs in Docker, and you follow the course alone, at your own pace, in Jupyter notebooks.

No data-engineering experience is needed. If you know a little Python and a little SQL, you're ready. Every new idea is explained when it first comes up, and every section ends with a checkpoint that tells you whether it worked.

## What you'll learn

You play three roles in turn, all on **one copy of the data**:

- **Data engineer.** Read raw JSON events with Spark, clean them, add product details, and save the result as an Apache Iceberg table. Later, apply corrections and late-arriving events, add columns, and update rows.
- **Analyst.** Query the same table with a second engine, Trino, from a SQL editor in your browser.
- **Data scientist.** Train a small model that predicts which visits to a web shop end in a purchase, straight from the same table.

Along the way you'll see how a lakehouse works inside: storage, catalog and compute as separate layers, the metadata files that turn a folder of Parquet files into a real table, snapshots, and time travel.

## Kickoff presentation

The course comes with a talk about the data lakehouse in general: 28 slides, about 30 minutes. It covers what a lakehouse is, how it differs from a data warehouse and a data lake, how the table layer works underneath, when to choose one and what it costs to run. It is not a walkthrough of the lab. The diagrams play by themselves when a slide opens, and three of them repeat until you move on, so no slide needs more than one key press. Every slide has speaker notes. Present it to a group, or click through it on your own with the notes open (press **S**).

**Open it.** Double-click `presentation/lakehouse-kickoff.html`. It's a single file that opens in your web browser and works offline: no internet, no install and no server.

| Key | What it does |
|---|---|
| **Right arrow**, **Space** or **Page Down** | Next slide. While a diagram is still playing, the first press shows the finished picture. |
| **Left arrow** or **Page Up** | Previous slide |
| **P** | Play the current slide's animation again |
| **Home** / **End** | First / last slide |
| A slide number, then **Enter** | Go to that slide |
| **S** | Open the presenter window: speaker notes, a timer and the next slide. It stays in step with the main window, whichever one you use, so you can show the main window on a projector and keep the presenter window on your laptop. |
| **R** | Reset the timer (in the presenter window) |
| **Down arrow** / **Up arrow** | Scroll the notes (in the presenter window). A fade at the bottom of the notes means there's more below. |
| **O** | Overview of all slides. Click one, or pick it with the arrow keys and press **Enter**. |
| **F** | Full screen |
| **?** | Show all the keys. **Esc** closes the overview or this help. |

**Print it or save it as a PDF.** Use your browser's *Print* (**Ctrl+P**, or **Cmd+P** on a Mac) and choose *Save as PDF*. You get one slide per page, each fully built, without the notes.

**Changing the slides?** See [For maintainers](#for-maintainers).

## What you need

| You need | Details |
|---|---|
| **A container tool** | Docker Desktop (recommended) or one of the alternatives below |
| **Memory** | 8 GB of memory given to Docker is comfortable, 6 GB is the minimum. A 16 GB laptop is fine. |
| **Disk** | About 10 GB free. The lab's images take about 7 GB once built. |
| **Internet** | Only for the first start, which downloads about 2.5 GB. After that, `docker compose up -d` (without `--build`) works offline. |
| **A web browser** | Any recent Chrome, Firefox, Edge or Safari |

### Install a container tool

Pick one. If you're not sure, choose **Docker Desktop**: the lab was tested with it.

| Your computer | Recommended | Alternatives |
|---|---|---|
| **Mac** (Apple Silicon or Intel) | [Docker Desktop for Mac](https://docs.docker.com/desktop/setup/install/mac-install/) | [Rancher Desktop](https://docs.rancherdesktop.io/getting-started/installation/), [Colima](https://github.com/abiosoft/colima) |
| **Windows 10/11** | [Docker Desktop for Windows](https://docs.docker.com/desktop/setup/install/windows-install/) with the WSL 2 backend ([install WSL](https://learn.microsoft.com/en-us/windows/wsl/install)) | [Rancher Desktop](https://docs.rancherdesktop.io/getting-started/installation/) |
| **Linux** | [Docker Engine](https://docs.docker.com/engine/install/) with the [Compose plugin](https://docs.docker.com/compose/install/linux/), or [Docker Desktop for Linux](https://docs.docker.com/desktop/setup/install/linux/) | [Podman Desktop](https://podman-desktop.io/) with [Compose](https://podman-desktop.io/docs/compose) |

Docker Desktop is free for personal use, but larger companies need a paid subscription to use it at work. Rancher Desktop, Colima and Podman are free alternatives (see below: Podman is untested).

Whichever tool you choose, it must provide the **`docker compose`** command (Docker Compose v2 or newer). With Rancher Desktop, choose the *dockerd (moby)* container engine. With Colima, also install the `docker` command and the Compose plugin. Podman can run the lab through Docker Compose, but the lab hasn't been tested with it.

Then check that it works. Open a terminal (on Windows: PowerShell or Windows Terminal) and run:

```bash
docker compose version
```

You should see a version number such as `Docker Compose version v2.x` or `v5.x`. Any version from v2 up works. If you get "command not found" or "'compose' is not a docker command", the tool or its Compose part isn't installed yet. If you just installed it, open a new terminal and try again.

### Give Docker enough memory

On **Mac** and **Windows**, Docker runs inside a small virtual machine with its own memory limit. Check it before you start:

- **Docker Desktop on Mac:** *Settings → Resources → Advanced → Memory limit*. Set it to 8 GB (at least 6 GB), then click *Apply & restart*.
- **Docker Desktop on Windows (WSL 2):** WSL decides the memory, and it gives half of your computer's memory by default, so a 16 GB laptop is already fine. To change it, see [the WSL settings file](https://learn.microsoft.com/en-us/windows/wsl/wsl-config) (`memory=8GB` under `[wsl2]` in `.wslconfig`).
- **Rancher Desktop:** *Preferences → Virtual Machine → Memory*. **Colima:** start it with `colima start --memory 8`.
- **Linux with Docker Engine:** nothing to do. Containers use your computer's memory directly.

## Start the lab

**1. Get the lab folder.** Clone the repository with Git, or download it as a ZIP file and unzip it. You'll have a folder called `open-lakehouse-lab` (a ZIP download may add something like `-main` to the name) with a file called `docker-compose.yml` inside.

**2. Open a terminal in that folder.** For example, if you unzipped it in your Downloads folder:

```bash
cd ~/Downloads/open-lakehouse-lab
```

**3. Start everything with one command.** Make sure Docker Desktop (or your chosen tool) is running first.

```bash
docker compose up -d --build
```

The first time, this downloads the images and builds the Jupyter image, which takes **5–10 minutes** depending on your internet connection. `-d` runs the lab in the background, so you get your terminal back, and `--build` builds the Jupyter image. For later starts, plain `docker compose up -d` is enough: it takes under a minute and works offline. Add `--build` again only after you update the lab (see [Get updates](#get-updates)).

**4. Check that it's ready.** The services need a minute or two to finish starting. Run:

```bash
docker compose ps
```

You should see five services (`cloudbeaver`, `iceberg-rest`, `jupyter`, `storage`, `trino`), each with the status `Up … (healthy)`. If some still say `(health: starting)`, wait a few seconds and run the command again. (There is also a sixth, one-shot service called `seed`. It prepares the storage and a shared table, then stops. `docker compose ps -a` shows it as `Exited (0)`, which means it succeeded.)

**5. Open JupyterLab** at **http://localhost:8888**. There's no password. The file browser on the left opens in the `notebooks` folder. Open **`00_start_here.ipynb`** and follow it.

## The lab's web pages

Every page is only reachable from your own computer.

| What | Address | Notes |
|---|---|---|
| **JupyterLab**: the notebooks | http://localhost:8888 | No password |
| **CloudBeaver**: a SQL editor | http://localhost:8978 | No login. The connection **Lakehouse (Trino)** is already set up. |
| **Trino** web UI: the queries Trino ran | http://localhost:8080 | If it asks you to log in, type any name. There is no password. |
| **Storage console**: the files in object storage | http://localhost:9001/rustfs/console/ | Log in with `lab-admin` / `lab-password-123`. Use the full address: the bare `http://localhost:9001` answers *403 Forbidden*. |
| **Iceberg REST catalog**: plain JSON | http://localhost:8181/v1/namespaces | Shows the catalog's namespaces |

These credentials are for this local lab only. The `.env` file also contains a CloudBeaver admin account. You don't need it: it's for maintainers.

## The course

Work through the notebooks in order. Each one starts with what you'll learn, how long it takes, and which notebook must be done first. If you skip ahead by mistake, the first cell tells you which notebook to run.

| Notebook | Time | What you do |
|---|---|---|
| `00_start_here` | ~20 min | Tour of the lakehouse and its services, a health check, and your own namespace created with Trino and seen from Spark |
| `01_iceberg_with_spark` | ~45 min | Read, clean and enrich raw events with Spark, write your first Iceberg table, and look inside it |
| `02_sql_with_trino` | ~30 min | Query the same table with Trino in CloudBeaver: counts, groups, and the table's metadata |
| `03_changing_data_and_history` | ~45 min | Corrections and late events with `MERGE INTO`, new columns, `UPDATE`, snapshots and time travel |
| `04_ml_on_the_same_table` | ~40 min | Train a model on the same table, grade it, and chart analytics and the model together |
| `99_reset_my_lab` | ~2 min | Optional: delete your work so you can start the course again |

That's about **3 hours** in total, and you don't have to do it in one go. A good split:

- **Session 1** (~1 h 20 min): set up the lab, then notebooks 00 and 01.
- **Session 2** (~1 h 15 min): notebooks 02 and 03.
- **Session 3** (~40 min): notebook 04.

Your tables are kept between sessions (see [Stop, resume and reset](#stop-resume-and-reset)).

### Tips for working in the notebooks

- **Run cells in order**, from top to bottom: click a code cell and press **Shift+Enter**. Re-running a cell, or a whole notebook, is always safe.
- **Checkpoints.** Each section ends with a ✅ **Checkpoint** box and a code cell that checks the numbers. If that cell finishes without an error, you're on track.
- **Exercises.** "✍️ Your turn" cells ask you to write a little code. The cell after yours checks it: ✅ means correct, ❌ *Not yet* means try again. A ❌ never stops the notebook.
- **Stuck?** The `solutions` folder has the same notebooks with every answer filled in, and notebooks 00–04 there already show every output. Reading a solution is always safe. Running one does the same work as your own notebook, on the same tables, so run them in order too.
- **One notebook at a time.** Each open notebook runs its own Spark engine, which uses about 1 GB of memory. At the end of every notebook, run the `spark.stop()` cell, then use **Kernel → Shut Down Kernel** before you open the next one. To check for leftovers, open the *Running Terminals and Kernels* panel in JupyterLab's left sidebar.
- **Your work is saved on your computer.** The `notebooks` folder you see in JupyterLab is the `notebooks` folder inside the lab folder. Save with **Ctrl+S** (**Cmd+S** on a Mac). Only `notebooks/` and `solutions/` are saved to your laptop: a file you create anywhere else in JupyterLab lives only inside the container and is lost when the lab is removed or rebuilt.

## How the pieces fit

Each box is a service started by Docker Compose, with its port on your computer. Spark has no container of its own: it runs inside the JupyterLab container.

```text
                       you, in a web browser
                 ┌───────────────┴───────────────┐
                 ▼                               ▼
          ┌─────────────┐                 ┌─────────────┐
          │ JupyterLab  │                 │ CloudBeaver │
          │ :8888       │                 │ :8978       │
          └──────┬──────┘                 └──────┬──────┘
                 ▼                               ▼
          ┌─────────────┐                 ┌─────────────┐
COMPUTE   │ Spark       │                 │ Trino       │
          │ in Jupyter  │                 │ :8080       │
          └──┬───────┬──┘                 └──┬───────┬──┘
             │       │                       │       │
             │       └───────────┬───────────┘       │
             │                   ▼                   │
             │      ┌─────────────────────────┐      │
CATALOG      │      │ Iceberg REST catalog    │      │
             │      │ :8181                   │      │
             │      └────────────┬────────────┘      │
             │                   │                   │
             └───────────────────┼───────────────────┘
                                 ▼
             ┌───────────────────────────────────────┐
STORAGE      │ Object storage                        │
             │ S3 API :9000 · web console :9001      │
             │ bucket "warehouse": data + metadata   │
             └───────────────────────────────────────┘
```

- **Storage** holds every file: the data (Parquet files) and the table metadata (Iceberg files), in a bucket called `warehouse`.
- The **catalog** is the directory of tables: it knows which tables exist and where each table's current metadata file is.
- **Compute** is the engines. Spark (inside the Jupyter container, used from Python) and Trino (SQL) never talk to each other. Each one asks the catalog where a table is, then reads or writes the files in storage directly. That's why a table written by Spark can be queried by Trino a second later, with no copy.

One more service isn't in the picture: `seed` runs at every start, creates the `warehouse` bucket and the shared products table if they're missing, then exits.

## Stop, resume and reset

Run these in a terminal in the lab folder. When you're not using the lab, stop it with `docker compose stop`: that frees memory, and the lab's pages stay closed until you start it again.

| You want to… | Command | What happens to your tables |
|---|---|---|
| Take a break, free memory | `docker compose stop` | Kept |
| Continue where you left off | `docker compose start` | Kept |
| Start again after a computer restart | Start Docker, then `docker compose up -d` | Kept |
| Remove the containers but keep the data | `docker compose down` | Kept (bring it back with `docker compose up -d`) |
| Redo the course from notebook 00 | Run the notebook `99_reset_my_lab` | Your tables are deleted. The shared products table stays. |
| Wipe the whole lab, as if just downloaded | `docker compose down -v`, then `docker compose up -d --build` | Everything is deleted, then the lab starts fresh |

What exactly does the full wipe, `docker compose down -v`, delete? The `-v` removes the lab's Docker **volumes**: every file in object storage (your tables and the shared products table), the catalog's list of tables, and CloudBeaver's workspace. On the next `docker compose up -d --build`, the seed step creates the bucket and the products table again, and CloudBeaver sets up the **Lakehouse (Trino)** connection again.

What it doesn't touch: the files in the lab folder, including your notebooks with your answers, the solutions and the raw data. The SQL you typed in CloudBeaver's editor tabs also stays, because your browser keeps it, not Docker. You'll see it again in the same browser.

## Get updates

If you cloned the lab with Git, `git pull` fetches a newer version. Your answers are saved in the notebook files that an update may change, so set your work aside first: copy the `notebooks` folder to somewhere outside the lab folder, or run `git stash`. Then:

```bash
git pull
docker compose up -d --build
```

`--build` rebuilds the Jupyter image if the update changed it. If you downloaded a ZIP instead, unzip the new version into a new folder and start the lab from there with the same command. Your old folder keeps your notebooks.

## Glossary

| Term | Meaning |
|---|---|
| **Lakehouse** | Data kept as open files in cheap storage, like a data lake, with a table format on top so the files behave like warehouse tables. Several engines can then work on the same copy of the data. |
| **Table format** | A layer of metadata files that describes which data files make up a table, its columns, and its history. It gives a folder of files a schema, safe concurrent writes, row-level changes and time travel. This lab uses **Apache Iceberg**. |
| **Catalog** | The directory of tables. It knows which tables exist and points to each table's current metadata file. Every engine asks the catalog first. Here it's an Iceberg REST catalog. |
| **Snapshot** | A complete, consistent version of a table. Every successful write creates a new one, and readers always see one whole snapshot, never a half-finished write. |
| **Partition** | A group of a table's data files that share a value, here one group per day (`event_date`). A query for one day can skip the files of every other day. |
| **Copy-on-write** | One way to change rows: the engine writes new copies of the affected data files with the changes applied, and the next snapshot points to the new files. Old files stay, for older snapshots. |
| **MERGE / upsert** | `MERGE INTO` compares your changes with the table, row by row on a key: it updates rows that match and inserts rows that don't. Update + insert in one step is called an *upsert*. |
| **Schema evolution** | Changing a table's columns in place, for example adding a column, without rewriting its data. |
| **Time travel** | Reading a table as it was at an earlier snapshot, for example to audit an old report or to undo a mistake. |
| **Namespace / schema** | A named group of tables, like a folder. Spark says *namespace*, Trino says *schema*. Your tables live in `open_lakehouse`. |
| **Object storage** | A service that keeps files (*objects*) in *buckets* and is used over HTTP, like Amazon S3. The lab runs an S3-compatible one locally. |
| **Parquet** | An open file format for table data that stores values column by column, so engines read only the columns a query needs. |

## Troubleshooting

### "Cannot connect to the Docker daemon"

Docker itself isn't running. Start Docker Desktop (or your chosen tool), wait until it says it's running, then run the command again.

### "Port is already allocated", "address already in use" or "Ports are not available"

Another program on your computer already uses one of the lab's ports (8080 is a common one). On Windows, the message can also read "Ports are not available … forbidden by its access permissions" or "Only one usage of each socket address … is normally permitted". The first one means Windows has reserved the port for itself (Hyper-V and WSL reserve ranges of ports), even if no program is using it. Pick a free port for that service in the `.env` file in the lab folder, then start again. For example, to move Trino to port 8081, change the line `TRINO_PORT=8080` to:

```text
TRINO_PORT=8081
```

then run `docker compose up -d`. The other port settings are `JUPYTER_PORT`, `CLOUDBEAVER_PORT`, `S3_PORT`, `S3_CONSOLE_PORT` and `REST_PORT`. Remember to use the new port in the address, for example http://localhost:8081 for Trino, also when a notebook gives you a link. The notebooks' code keeps working unchanged, because the services talk to each other inside Docker, not through these ports.

### Out of memory: services restart, or a kernel dies

The lab's containers have memory ceilings (Jupyter 6 GB, Trino 2 GB, CloudBeaver 1 GB), but in practice the whole lab uses about 2.5–3.5 GB with one or two notebooks open. Problems usually mean Docker has less memory than it needs, or several notebooks are still running.

1. Shut down notebooks you're not using: *Running Terminals and Kernels* panel → **Shut Down All**.
2. Check Docker's memory setting (see [Give Docker enough memory](#give-docker-enough-memory)): 8 GB is comfortable, 6 GB is the minimum.
3. `docker compose ps` shows whether a service has stopped, and `docker stats` shows how much memory each one uses (press Ctrl+C to leave it). Run `docker compose up -d` to restart anything that stopped.

### "The kernel appears to have died" or "Kernel restarted"

The notebook's Python process stopped, usually because of memory (see above). Your variables are gone, but your tables aren't. Use **Kernel → Restart Kernel**, then run the notebook again **from the top** (*Run → Run All Cells* is fine). Every step that creates or changes something checks first whether it was already done, so running cells again is safe.

### My table doesn't show up in CloudBeaver

CloudBeaver's navigator remembers what it loaded earlier. Right-click the connection **Lakehouse (Trino)** in the navigator on the left and choose **Refresh**. If the table is still missing, check that you ran the notebook that creates it (`events_enriched` is created in notebook 01). In SQL, always write the full name, for example `iceberg.open_lakehouse.events_enriched`.

The navigator also lists `jmx`, `memory`, `system`, `tpcds` and `tpch` next to `iceberg`. These are Trino's built-in sample catalogs, and you can ignore them: the lab only uses `iceberg`. CloudBeaver's *AI Chat* button isn't used in this lab either.

### The Lakehouse (Trino) connection is missing in CloudBeaver

The connection is created when CloudBeaver's workspace is first set up. To create it again, remove CloudBeaver's workspace volume and start the lab (your tables are not affected):

```bash
docker compose rm -sf cloudbeaver
docker volume rm open-lakehouse-lab_cloudbeaver-workspace
docker compose up -d
```

### `seed` failed, or Jupyter doesn't start

The `jupyter` service waits for `seed` to finish successfully. See what `seed` printed:

```bash
docker compose logs seed
```

Most often, storage was still starting or the first build was interrupted. Run `docker compose up -d --build` again. Start the lab with `docker compose up -d` (adding `--build` the first time and after updates), not service by service. The `seed` service reuses the Jupyter image (`open-lakehouse-lab/jupyter:local`), which is built on your computer, not downloaded. On a new computer, commands such as `docker compose pull` or starting `seed` on its own fail, because that image hasn't been built yet.

### The first build fails while downloading

The first build needs internet access to Docker Hub, PyPI (Python packages) and Maven Central (Java libraries). Check your connection (and VPN or proxy, if you use one), then run `docker compose up -d --build` again. It continues where it stopped.

### Apple Silicon Macs (M1 and later)

Nothing special to do. Every image in the lab runs natively on Apple Silicon. The lab was developed and tested on one.

### Windows

- Use Docker Desktop with the **WSL 2** backend (the default). Run the commands in PowerShell or Windows Terminal, from the lab folder.
- The lab folder can be anywhere. If you already work in a WSL Linux terminal, you can keep the folder in your WSL home folder (for example `~/open-lakehouse-lab`) and run the commands from that terminal, which makes file access faster.
- WSL limits Docker's memory. See [Give Docker enough memory](#give-docker-enough-memory).

### Linux: "Permission denied" when saving a notebook

Inside the container, Jupyter runs as a user with id 1000. If your own user id is different (check with `id -u`), Jupyter can't write to the lab folder's `notebooks` and `solutions` folders. Let every user write to them:

```bash
chmod -R a+rwX notebooks solutions
```

The folders stay yours, so `git pull` and editing on your computer keep working. (Giving them to user 1000 with `chown` would take that write access away from you.)

Alternatively, run the lab from an account whose user id is 1000 (often the first user on a Linux computer).

## For maintainers

Learners only need `docker compose up -d --build`. The `Makefile` and `docker-compose.dev.yml` are for people who change the lab. The dev overlay also mounts `tests/`, `notebooks_src/` and `scripts/` into the Jupyter container.

| Command | What it does |
|---|---|
| `make up` | Build and start the stack with the dev overlay, and wait until every service is healthy |
| `make test` | Run the whole test suite in the Jupyter container (about 5 minutes) |
| `make test-stack` | Only the stack checks, plus `make check-ports` (host ports can be overridden) |
| `make notebooks` | Rebuild `notebooks/` and `solutions/` from `notebooks_src/` (outputs cleared) |
| `make solutions` | Reset the lab with notebook 99, execute `solutions/00`–`04` in order and save their outputs, then check that no output shows ❌, an error, a traceback or a Spark warning |
| `make shell` | Open a shell in the Jupyter container |
| `make down` / `make reset` | `docker compose down` / `docker compose down -v` |

`make test` and `make solutions` drop and rebuild the `open_lakehouse` tables, so don't run them in a lab you're working through.

**Changing a notebook.** Edit its source in `notebooks_src/` (jupytext percent format; code cells tagged `solution` are blanked in the learner copy). Never edit `notebooks/*.ipynb` or `solutions/*.ipynb` by hand. Then run, in this order:

```bash
make notebooks   # rewrites notebooks/ and solutions/ without outputs
make test        # checks every notebook (leaves the lab as after 04: 1,207 rows)
make solutions   # executes solutions/00-04 and saves their outputs (leaves the lab as after 04)
```

**Regenerating the data.** `data/` is generated by a deterministic script that needs only the Python standard library. The notebooks and tests assert its exact checkpoint numbers (12 products, 1,212 raw events, 1,200 clean, 15 corrections, 1,207 after the merge), so run the tests afterwards:

```bash
python3 scripts/generate_data.py --out data
make test
```

**Changing the kickoff presentation.** The slides are made from the files in `presentation/src/`: `index.html` (every slide and its speaker notes), `deck.css`, `engine.js` (keys, steps, auto play, presenter window, print) and one script per animated slide in `src/slides/`. `presentation/vendor/` holds the pinned GSAP library and the IBM Plex fonts. After changing anything there, rebuild the single file (it needs only Python 3) and commit it with your change:

```bash
python3 presentation/build.py
python3 -m unittest discover -s presentation/tests -p 'test_build.py'
```

The second command tests the build script, checks that a fresh build loads nothing from outside itself and stays under 1.5 MB, and fails if the committed `presentation/lakehouse-kickoff.html` differs from a fresh build (so a forgotten rebuild doesn't ship). To test the engine, open `presentation/tests/engine-tests.html` through a local web server: for example, run `python3 -m http.server 8000 --bind 127.0.0.1` in the `presentation` folder, then open http://127.0.0.1:8000/tests/engine-tests.html. Every test should pass. Printing and the presenter window's syncing were tested in Chrome only.

**Versions.** Every image tag, Spark and Iceberg version, credential and host port is pinned in `.env`. After changing an image tag, run `bash scripts/check_images.sh`: it checks that every image publishes both `linux/amd64` and `linux/arm64`.

**Python packages.** `docker/jupyter/requirements.txt` lists the packages the lab uses directly. `docker/jupyter/constraints.txt` pins every package installed with them, including indirect ones, so later builds install exactly what was tested. It's a `pip freeze` of the tested image, without PySpark and its `py4j`, which `SPARK_VERSION` pins. To change a package, edit `requirements.txt`, empty `constraints.txt`, run `make up` and `make test`, then regenerate it from the new image:

```bash
docker run --rm open-lakehouse-lab/jupyter:local pip freeze --exclude pyspark --exclude py4j > docker/jupyter/constraints.txt
```

**Notes.**

- `docker/cloudbeaver/data-sources.json` is copied into CloudBeaver's workspace only when the `cloudbeaver-workspace` volume is first created. To pick up a change, remove that volume (see the troubleshooting entry above) or run `docker compose down -v`.
- CloudBeaver has no login: anonymous visitors are granted access to every global connection, not only **Lakehouse (Trino)**. The admin account (`CB_ADMIN_NAME` / `CB_ADMIN_PASSWORD` in `.env`) exists only to skip CloudBeaver's setup wizard. It's for maintainers, not learners.
- Tested end to end on Apple Silicon (arm64) with Docker Desktop. The amd64 images were checked by their manifests only, and Windows and Linux hosts haven't been run end to end yet.

## Credits

Inspired by the Big Data Week Bucharest 2026 lakehouse hands-on lab.
