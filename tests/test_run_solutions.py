"""Tests for the output checks that `make solutions` runs on the saved notebooks."""
import sys
from pathlib import Path

from nbformat.v4 import new_code_cell, new_markdown_cell, new_notebook, new_output

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from run_solutions import output_problems  # noqa: E402


def notebook(*outputs):
    return new_notebook(cells=[
        new_markdown_cell("✅ means correct. ❌ *Not yet* means try again."),
        new_code_cell("check(...)", outputs=list(outputs)),
    ])


def stream(text):
    return new_output("stream", name="stdout", text=text)


def test_clean_outputs_pass_and_markdown_is_ignored():
    assert output_problems(notebook(stream("✅ namespaces\n"))) == []


def test_failed_check_is_reported():
    problems = output_problems(notebook(stream("❌ Not yet — namespaces: expected 2, got 1\n")))
    assert problems == ["cell 1: a check failed (❌)"]


def test_errors_tracebacks_and_spark_warnings_are_reported():
    nb = notebook(
        new_output("error", ename="AssertionError", evalue="Expected 1,200 rows", traceback=[]),
        new_output("stream", name="stderr", text="Traceback (most recent call last):\n"),
        new_output("stream", name="stderr",
                   text="26/11/18 12:00:00 WARN Utils: Service 'SparkUI' could not bind on port 4040.\n"),
    )
    problems = output_problems(nb)
    assert len(problems) == 3
    assert problems[0].startswith("cell 1: error AssertionError")
    assert "traceback" in problems[1]
    assert "Spark log line" in problems[2] and "SparkUI" in problems[2]


def test_ordinary_output_mentioning_warn_is_fine():
    assert output_problems(notebook(stream("Setting the threshold to WARN level is fine.\n"))) == []


def test_missing_chart_is_reported_only_when_needed():
    chart = new_output("display_data", data={"image/png": "iVBORw0KGgo=", "text/plain": "<Figure>"})
    assert output_problems(notebook(stream("✅ auc\n")), needs_chart=True) == [
        "no chart (image/png output) was saved"]
    assert output_problems(notebook(chart), needs_chart=True) == []
