"""Run the lab notebooks top to bottom, the way a learner would, and check the results.

Runs inside the jupyter container (`make test`). Each notebook gets its own fresh
kernel, whose working folder is the notebook's own folder (as in JupyterLab).
"""
from pathlib import Path

import nbformat
from nbclient import NotebookClient

from lab_utils import LAB_DB, get_spark, trino_sql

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
    # Unanswered exercises give friendly "not yet" feedback instead of an error.
    for nb in (nb00, nb01):
        assert "❌ Not yet" in outputs_text(nb)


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
