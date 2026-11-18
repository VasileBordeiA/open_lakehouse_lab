#!/usr/bin/env python3
"""Build learner and solution notebooks from jupytext percent-format sources.

For every ``NN_name.py`` directly inside the source directory this writes
``NN_name.ipynb`` into both the learner and the solutions directory. Outputs are
cleared. In the learner copy, code cells tagged ``solution`` are blanked.

Usage: python scripts/build_notebooks.py [src_dir learner_dir solutions_dir]
"""
import re
import sys
from pathlib import Path

import jupytext
import nbformat

BLANK = "# ✍️ Your code here\n"
SOURCE_NAME = re.compile(r"^\d\d_.+\.py$")
KERNELSPEC = {"name": "python3", "display_name": "Python 3 (ipykernel)", "language": "python"}


def _prepare(nb):
    """Normalise metadata, clear outputs and give cells deterministic ids."""
    nb.metadata = nbformat.from_dict(
        {"kernelspec": dict(KERNELSPEC), "language_info": {"name": "python"}}
    )
    for index, cell in enumerate(nb.cells):
        cell["id"] = f"cell-{index:03d}"
        if cell.cell_type == "code":
            cell.outputs = []
            cell.execution_count = None
    return nb


def _blank_solutions(nb):
    for cell in nb.cells:
        if cell.cell_type == "code" and "solution" in cell.metadata.get("tags", []):
            cell.source = BLANK
    return nb


def build(src_dir: Path, learner_dir: Path, solutions_dir: Path) -> list[Path]:
    """Write learner and solution notebooks; return the learner paths."""
    src_dir, learner_dir, solutions_dir = Path(src_dir), Path(learner_dir), Path(solutions_dir)
    learner_dir.mkdir(parents=True, exist_ok=True)
    solutions_dir.mkdir(parents=True, exist_ok=True)
    written = []
    for source in sorted(p for p in src_dir.iterdir() if SOURCE_NAME.match(p.name)):
        name = source.with_suffix(".ipynb").name
        # Read twice so the two outputs never share cell objects.
        nbformat.write(_prepare(jupytext.read(source, fmt="py:percent")), solutions_dir / name)
        learner = _blank_solutions(_prepare(jupytext.read(source, fmt="py:percent")))
        nbformat.write(learner, learner_dir / name)
        written.append(learner_dir / name)
    return written


def main(argv: list[str]) -> int:
    dirs = [Path(a) for a in argv] or [
        Path("/lab/notebooks_src"), Path("/lab/notebooks"), Path("/lab/solutions")]
    if len(dirs) != 3:
        print(__doc__, file=sys.stderr)
        return 2
    for path in build(*dirs):
        print(path)
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
