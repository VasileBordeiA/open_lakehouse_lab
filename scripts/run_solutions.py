#!/usr/bin/env python3
"""Execute the solution notebooks, so learners can read every expected result.

Runs inside the jupyter container (`make solutions`):

1. Runs ``99_reset_my_lab`` without saving it, so the course starts from a clean lab.
2. Runs ``00`` to ``04`` in order, each in a fresh kernel whose working folder is
   the solutions folder (as in JupyterLab), and saves their outputs in place.
   The lab is left as a learner leaves it after notebook 04.
3. Checks the saved outputs (never the markdown, which mentions ❌ on purpose):
   no failed check, no error or traceback, no Spark WARN/ERROR log line (such as
   the Spark UI's port warning), and a chart in 04.

Run `make notebooks` first when notebooks_src/ has changed: it rewrites the
solutions without outputs.

Usage: python scripts/run_solutions.py [solutions_dir]
"""
import re
import sys
from pathlib import Path

import nbformat
from nbclient import NotebookClient

RESET = "99_reset_my_lab.ipynb"
COURSE = [
    "00_start_here.ipynb",
    "01_iceberg_with_spark.ipynb",
    "02_sql_with_trino.ipynb",
    "03_changing_data_and_history.ipynb",
    "04_ml_on_the_same_table.ipynb",
]
WITH_CHARTS = {"04_ml_on_the_same_table.ipynb"}
# A Spark (log4j) log line at WARN or ERROR level, e.g. "26/11/18 14:20:18 WARN Utils: ..."
SPARK_LOG_PROBLEM = re.compile(r"^\d\d/\d\d/\d\d \d\d:\d\d:\d\d (WARN|ERROR) ")


def execute(path: Path, save: bool) -> nbformat.NotebookNode:
    """Run every cell in a new python3 kernel; raise on the first error."""
    nb = nbformat.read(path, as_version=4)
    client = NotebookClient(
        nb,
        timeout=900,
        kernel_name="python3",
        record_timing=False,  # no timestamps in the saved files
        resources={"metadata": {"path": str(path.parent)}},
    )
    client.execute()
    if save:
        nbformat.write(nb, path)
    return nb


def _output_text(output) -> str:
    if output.output_type == "stream":
        return output.get("text", "")
    data = output.get("data", {})
    return "\n".join(str(data[mime]) for mime in ("text/plain", "text/html") if mime in data)


def output_problems(nb: nbformat.NotebookNode, needs_chart: bool = False) -> list[str]:
    """Everything wrong with a notebook's saved outputs, as readable lines."""
    problems = []
    charts = 0
    for index, cell in enumerate(nb.cells):
        for output in cell.get("outputs", []):
            if output.output_type == "error":
                problems.append(f"cell {index}: error {output.ename}: {output.evalue}")
                continue
            charts += "image/png" in output.get("data", {})
            text = _output_text(output)
            if "❌" in text:
                problems.append(f"cell {index}: a check failed (❌)")
            if "Traceback" in text:
                problems.append(f"cell {index}: a traceback was printed")
            for line in text.splitlines():
                if SPARK_LOG_PROBLEM.match(line.strip()):
                    problems.append(f"cell {index}: Spark log line: {line.strip()}")
    if needs_chart and charts == 0:
        problems.append("no chart (image/png output) was saved")
    return problems


def summary(nb: nbformat.NotebookNode) -> str:
    outputs = [o for c in nb.cells for o in c.get("outputs", [])]
    passed = sum(_output_text(o).count("✅") for o in outputs)
    charts = sum("image/png" in o.get("data", {}) for o in outputs)
    return f"{len(outputs)} outputs, {passed} passed checks, {charts} charts"


def main(argv: list[str]) -> int:
    solutions = Path(argv[0]) if argv else Path("/lab/solutions")
    print(f"Resetting the lab with {RESET} (not saved) ...", flush=True)
    execute(solutions / RESET, save=False)
    failed = False
    for name in COURSE:
        print(f"Executing {name} ...", flush=True)
        nb = execute(solutions / name, save=True)
        problems = output_problems(nb, needs_chart=name in WITH_CHARTS)
        for problem in problems:
            print(f"  PROBLEM {problem}")
        failed = failed or bool(problems)
        print(f"  saved: {summary(nb)}")
    if failed:
        print("FAIL: the saved outputs need attention (see PROBLEM lines).")
        return 1
    print("OK: solutions 00-04 executed and saved with clean outputs.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
