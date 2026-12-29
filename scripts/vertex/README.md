# Testing forms in Vertex BD

Tools that show what Vertex BD itself does with a form, and how close the preview comes. Run them from the repo root.

| Tool | Question it answers | Vertex running? |
|---|---|---|
| `probe.js` | (library) writes a small form in each window style | no |
| `native.py` | What does Vertex draw, and which error boxes does it show? | yes |
| `preview.js` | What does the extension draw? | no |
| `compare.py` | How do the two differ, in pixels or positions? Did a change make it worse? | no |
| `sheet.py` | (viewer) many captures in one labelled picture | no |
| `dbform.py` | What happens in use: saving, triggers, F3, menus, list views? | yes |
| `problems.js` | Does a Problems check give false alarms on real forms? | no |
| `survey.py` | Which flags do real forms use, and where? | no |

Everything is written under `scratch/vertex/` (not in git): `forms/` in, `native/`, `ours/`, `diff/` and `db/` out. This repo is public: keep customer forms and pictures of them there.

## Requirements

- Python with `pywin32` and `Pillow`, Node 22 or later, Microsoft Edge.
- For the tools that need Vertex: the VertexBDCOM_API repo, for its `VertexCli.exe` (`--open-form`, `--close-form`) and its registered COM server `VertexBD.Application`.
- Display scaling 100%: `compare.py` and `preview.js` count on a window frame of 8 and 31 pixels.
- Other locations: environment variables `VERTEX_CLI` (VertexCli.exe), `VERTEX_ROOT` (default `C:/vxbd320`) and `EDGE` (msedge.exe).

## Compare the preview with Vertex

```
npm run compile
mkdir -p scratch/vertex/forms && cp test/native/*.vxf scratch/vertex/forms/
python scripts/vertex/native.py
node scripts/vertex/preview.js
python scripts/vertex/compare.py --save
```

Look at `diff/NAME.png`, change the code, then compile and run `preview.js` and `compare.py` again; forms that got worse are marked. The native captures stay valid until the forms change.

## Find out how Vertex treats something

Write a script in `scratch/vertex/` that makes one form per question with `probe()`, then run `native.py`. The `.out` file has Vertex's error boxes, `.txt` the controls it made, `.png` the look. For behaviour, use `dbform.py` as a library; its docstring has an example.

## Pitfalls

- Vertex opens no form without a field. A probe without one fails for that reason, not for the line being tested (`probe()` adds a field).
- "Illegal definition line" is a box about one line; the form usually opens without that line. Read `.out`, not only the state.
- A `trigger=` line must come after the line of its field.
- Vertex runs no other command while a form preview or dialog is open. If a test is interrupted, run `python scripts/vertex/dbform.py --close` or `VertexCli.exe --close-form`.
- Test one flag per form, or put a plain field between: Vertex's menus keep their state from the field before.
- A field's trigger ran on F5 (`key(c, 0x74)`), not when Tab was sent to the field.
- Black blocks in a native picture mean Vertex had not finished drawing: capture that form again. Title bar colour and focus outlines also differ between captures; `compare.py` crops the title bar.
- Results so far are from Vertex BD 32.0.12.
