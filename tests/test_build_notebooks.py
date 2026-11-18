"""Tests for the jupytext -> learner/solution notebook build."""
import sys
from pathlib import Path

import nbformat
import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from build_notebooks import build  # noqa: E402

SOURCE = '''\
# %% [markdown]
# # Title
# Some text.

# %%
x = 1

# %% tags=["solution"]
answer = x + 1
print(answer)
'''

BLANK = "# ✍️ Your code here\n"


@pytest.fixture
def dirs(tmp_path):
    src, learner, solutions = (tmp_path / n for n in ("src", "learner", "solutions"))
    src.mkdir()
    (src / "01_demo.py").write_text(SOURCE)
    return src, learner, solutions


def read(path):
    return nbformat.read(path, as_version=4)


def test_learner_blanks_solution_cells(dirs):
    paths = build(*dirs)
    assert paths == [dirs[1] / "01_demo.ipynb"]
    cells = read(paths[0]).cells
    assert [c.cell_type for c in cells] == ["markdown", "code", "code"]
    assert cells[1].source == "x = 1"
    assert cells[2].source == BLANK
    assert cells[2].metadata["tags"] == ["solution"]


def test_solutions_keep_answers(dirs):
    build(*dirs)
    cells = read(dirs[2] / "01_demo.ipynb").cells
    assert cells[2].source == "answer = x + 1\nprint(answer)"
    assert cells[2].metadata["tags"] == ["solution"]


def test_outputs_cleared_and_kernel(dirs):
    build(*dirs)
    for folder in (dirs[1], dirs[2]):
        nb = read(folder / "01_demo.ipynb")
        assert nb.metadata.kernelspec.name == "python3"
        assert nb.metadata.kernelspec.display_name == "Python 3 (ipykernel)"
        assert nb.metadata.language_info.name == "python"
        assert "jupytext" not in nb.metadata
        for cell in nb.cells:
            if cell.cell_type == "code":
                assert cell.outputs == []
                assert cell.execution_count is None


def test_markdown_cells_never_blanked(tmp_path):
    src = tmp_path / "src"
    src.mkdir()
    (src / "01_md.py").write_text('# %% [markdown] tags=["solution"]\n# keep me\n')
    build(src, tmp_path / "l", tmp_path / "s")
    (cell,) = read(tmp_path / "l" / "01_md.ipynb").cells
    assert cell.source == "keep me"


def test_only_numbered_sources_and_other_files_untouched(dirs):
    src, learner, solutions = dirs
    (src / "__init__.py").write_text("")
    (src / "notes.py").write_text("# %%\n1\n")
    learner.mkdir()
    (learner / "lab_utils.py").write_text("keep\n")
    (src / "02_more.py").write_text("# %%\ny = 2\n")
    paths = build(src, learner, solutions)
    assert [p.name for p in paths] == ["01_demo.ipynb", "02_more.ipynb"]
    assert sorted(p.name for p in learner.iterdir()) == [
        "01_demo.ipynb", "02_more.ipynb", "lab_utils.py"]
    assert (learner / "lab_utils.py").read_text() == "keep\n"


def test_rebuild_is_deterministic(dirs):
    paths = build(*dirs)
    first = [(p.read_bytes(), (dirs[2] / p.name).read_bytes()) for p in paths]
    build(*dirs)
    second = [(p.read_bytes(), (dirs[2] / p.name).read_bytes()) for p in paths]
    assert first == second
