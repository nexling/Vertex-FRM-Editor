# Vertex FRM

This VS Code extension supports Vertex FRM form files (`.frm`, `.vxf`, `.form`, `.vf`): a live, editable preview plus language features in the text editor. It replaces the separate Vertex-FRM extension; uninstall that one.

Files without an extension (such as `forms/closet`) open as Vertex FRM when their content looks like a form: a form setting such as `port_size=` or `header=` plus an element such as `text(1)=` or `field(1)=` near the top. Turn this off with the `vertexFrmPreview.detectFormsWithoutExtension` setting. If you switch such a file back to Plain Text, it stays that way until VS Code restarts.

## Install

Download the `.vsix` from the [latest release](https://github.com/nexling/Vertex-FRM-Editor/releases/latest). In VS Code or Cursor, open the Command Palette (Ctrl+Shift+P), run **Extensions: Install from VSIX...** and pick the file. Install a newer version the same way; there are no automatic updates.

## Text editor

- Syntax colours, including tagged comments (`TODO`, `PROBLEM`, `TEMP`, `DEBUG`, `OLD`, `NEW`, `QUEST`, `INFO`). The FRM-specific colours work under any theme.
- Completion and hover help for keywords, at the start of a line, and `RADIO`/`CHECKBOX` on button lines.
- Problems, updated as you type:
  - The form itself: malformed `port_size`, `text_font`, `field_font`, `vxdbase_winstyle` or `header`; duplicate indexes, and which of them Vertex draws (the same index in the `if` and the `else` part is fine); a field in no group; `group`, `opt_*`, `tab_order` or `trigger` referring to an item that doesn't exist; `button` and `pushbutton` in the same form; an item on no tab (only once the form has an `opt_*` list of that kind; hidden items and bottom-bar buttons are skipped).
  - Lines Vertex BD rejects: index 0 (`field(0)`, `image(0)`, `opt_text(0)`, ...), missing numbers or labels, a checkbox or radio button with no variable or a one-letter one.
  - Items Vertex leaves out in the form's window style: fields of type 0, without a valid ignore value or (with `revision= 2`) followed by braces or a comment; in `VXUI`, items on row 0 or outside `port_size`; tabs with nothing on them; pictures that don't exist. Items put far away on purpose, such as at `1000 1000`, `99 999` or `0 0`, are not reported.
  - Field types and values that don't do what they say: a flag that is in the type twice, right plus center, required plus locked, values on a locked field, no frame or several lines where the style ignores them, an empty dropdown, a `path:` list that doesn't exist.
  - `opt_text` without `revision= 2`: Vertex counts text lines instead of reading their indexes, so a tab gets other texts than the list says when texts are not numbered in file order. "FRM: Renumber texts" puts that right.
  - A form without any field, which Vertex doesn't open.
  - A `trigger=` above its field's own line, which Vertex rejects.
  - Statements the window style ignores, such as `page_listview`, images, background colours, negative button widths or `#[rows,cols]*` boxes without `VXUI`, and what no style does any more: `lock()` and colour codes such as `\R` in texts.
  - `charset= latin1` in a file saved as UTF-8, which garbles å, ä and ö (needs VS Code 1.100 or later).
- Commands "FRM: Renumber fields", "FRM: Renumber texts" and "FRM: Renumber buttons" number the items in file order and update `group`, `opt_*`, `tab_order`, `trigger` and `listboxbutton_of_field` references. List order is kept. With a selection, only the selected lines are numbered, from their lowest index, skipping indexes in use. `connection_of_field` and other `*_of_field` lines are not changed; a warning lists them.
- "FRM: Convert all pushbuttons to buttons" (also a quick fix and a preview banner) for forms that mix both. A pushbutton whose index a button also uses gets the next free one; tab lists follow.

## Preview

- Command: "Open FRM Preview" (appears in editor title bar for FRM files)
- Command: "FRM: Sort sections" (command palette / editor right-click) reorders the file into section order: `charset`, header block, `text`, `field`, `group`, `button`, `image`, `preview`, `opt_*`, `tab_order`, `trigger`. Lines added from the preview are always inserted in their section.
- Indexes required: the preview only works with `text(n)=`, `button(n)=` and `pushbutton(n)=` lines. If a form has any of these without an index, opening the preview shows a prompt instead of the form: **Auto-add indexes** numbers them (next free index in file order; `button`/`pushbutton` share one sequence; existing indexes are never changed; one Ctrl+Z undoes it), **Cancel** closes the preview. An unindexed line typed while the preview is open is shown locked, with a banner offering the same auto-add.
- The form is drawn as Vertex BD shows it for its window style (without `vxdbase_winstyle` it is drawn as `only`, but with OK and Cancel under the menu and without its `port_size`):
  - `vxdbase_winstyle= only`: the fonts of `text_font` and `field_font` (Courier New without them), a File/Edit/Links/Show menu (none with `has_pulldowns= 0`), OK and Cancel. Boxes (`#[rows,cols]*`) are printed as text, and required, multi-line and frameless fields look like any other, because Vertex does the same.
  - `vxdbase_winstyle= VXUI`: a framed form with status bar and the OK, Cancel, Save and Help buttons it switches on. An unlocked field is a dropdown when it has values or anything else after its ignore value (`7 0`, even a comment); required fields are pink. Multi-line is ignored.
  - `VXUI` with `revision= 2`: as `VXUI`, with plain edit fields and with multi-line fields. A field with a comment or braces after its ignore value isn't drawn.
  - List views (`page_listview`) are drawn with headings, filter buttons and the current row, without data. `only` forms have none: their fields are drawn as ordinary ones.
  - Option buttons (`option_button=`) are above the form. Pictures keep their proportions, are never enlarged, and lie behind everything else. Previews show what Vertex shows before a program has drawn in them.
  - In `VXUI`, pages with `opt_*` lists but no `page_header` are tabs named `Page <n>`.
  - A locked field is never a dropdown, nor is a field whose only value is a `path:<name>` file that doesn't exist.
  - Boxes with 0 rows (`#[0,n]*`) are horizontal lines, with 0 columns (`#[n,0]*`) vertical ones. A label without quotes is a single word, such as `@NAME@`.
  - A button Vertex doesn't draw (without a label in `VXUI`, on row 100 in `only`, a checkbox or radio button whose variable is missing or has a one-letter name) is faint, so it can still be selected.
  - Relative positions (`d1 d0`) are supported for texts, fields, buttons and images. Edits keep them relative and adjust the distances, so only what you moved moves.
  - Brace texts show the form's `set KEY "text"` lines, Vertex's catalogues (`TIP~` keys too), a default (`{KEY "text"}`) and sums (`{KEY+": "}`).
  - Buttons on row 100 sit at their column in the bottom bar and can cover each other, as in Vertex; hover one to bring it to the front.
  - An element in no `opt_*` list is on every tab. A tab with nothing assigned is greyed out: Vertex doesn't show it.
- Drag the form's right edge, bottom edge or bottom-right corner to set `port_size= rows cols` (snaps to whole cells). Right-click a handle to set width, height or both back to auto (0).
- Toolbox: click a tool and then a cell, or drag the tool onto the form, to add a text, field, button, checkbox, radio button, preview or image. Drag on the form instead of clicking to set the size of a field, preview or image. Double-click a tool to add several; Esc or right-click stops. Move the toolbox by its header, flip it, or hide it to an icon; its place is remembered for all forms. Right-click > Add and the keys T, F, B, C, R, P and I do the same without the toolbox. A new element is written straight away with defaults (field `FIELD<n>` of length 10 in `group(1)`, button `Button`, preview 5 × 20 and image 10 × 20 without a file) and selected, and the Properties panel takes the cursor. A text is typed where it goes.
- Properties panel: while elements are selected, a panel over the side lists shows their properties and writes every change to the file as you type (when you pause; checkboxes at once). Only the changed value is rewritten, so spacing, comments, quotes and braces stay, and one input's typing undoes as one step. A value shown red is not valid and is not written; Esc goes back to the file's value, Enter back to the form. F2, Enter, double-click and right-click > Edit put the cursor in the panel (double-clicking a text edits it in place). It covers texts, fields (name, type flags, length, ignore value, dropdown values, group), buttons (label, kind, action; Custom writes the text after the label as typed, and a text that is neither a program call nor `NAME=value` shows as Custom), images, previews, list view tables and their columns (click a heading), backgrounds, and the tabs of each. With several elements selected it shows what they have in common: values that differ show as "mixed", and a change applies to all of them. The panel steps aside while you drag, so fields can still be dropped on Hidden Fields.
- A file name in the panel (image or background picture) lists the files in `custom/forms/images` and `system/forms/images` while it has the cursor; other names and `$DIR` paths can be typed, and a file that isn't there is reported. A new image that wasn't drawn takes the size of the picture chosen for it.
- `bgimage` backgrounds (pictures and `RGB(...)` colours) are drawn behind the form and listed in the Backgrounds panel: add (a white background, to change in the Properties panel), edit, duplicate, copy, cut, paste and delete them there. Default backgrounds (`def_bg_*.vxf`) and TIF files are not drawn.
- `$DIR_NAME/file` paths of images and backgrounds are looked up in `<custom>/name` and then `<system>/name`. Full paths (`C:/...`) work too; network shares (`\\server`) are not read.
- Stretch elements instead of typing sizes: drag a field's right edge to change `len`, or its left edge to move `col` and change `len` together. Images and previews stretch from all edges and corners (`rows`/`cols`, left/top also move the start). Shift+Arrow stretches the selected element by one cell. Snaps to whole cells; one Ctrl+Z undoes it.
- Drag a field onto the Hidden Fields panel to hide it (sets its position to `1000 1000`); drag it from the panel onto the form to show it again. One Ctrl+Z undoes it. Fields Vertex doesn't draw are listed there too, with the reason: type `0` (in `VXUI`), or no valid ignore value.
- Updates as you type
- Click in the code to select in the preview: the element defined at the cursor is selected, and a text selection or several cursors select several. Hidden fields and bottom-bar buttons are only highlighted. The form tab switches and the preview scrolls when needed; focus stays in the editor.
- Put the text cursor on a `trigger=` line, or hover a trigger in the preview's list, to highlight the field it fires from and the buttons that set that field (`0` highlights all fields and their buttons, `$...` outlines the form). Only a highlight: the selection is not changed by hovering.
- Right-click a trigger in the preview's list to open its program. The name is used without its arguments (`updaterok.prg(1)` opens `updaterok.prg`) and as written: no `.prg` is added, so `DOOR_MODIFY` finds the macro file `DOOR_MODIFY`. Case doesn't matter, and a subpath such as `triggers/x.prg` or `dbdemo\x.prg` is followed. The search covers `macros/triggers/`, `macros/` and `sysprogs/` of the form's own custom folder, then of system. A custom copy wins over a system one. When nothing is found, the warning lists the folders searched and offers Create, which writes a stub in `<custom>/macros/triggers/` (keeping a subpath). `$` names like `$DUMMY` open nothing. The trigger dialogs list the `.prg` programs from those folders; any other name can be typed in.
- Select several elements: Ctrl+click or Shift+click adds or removes one, dragging on empty space selects everything completely inside the box (with Ctrl or Shift: adds), Ctrl+A selects all on the current tab. Arrows, dragging, Ctrl+D, Delete and the right-click menu act on the whole selection, each as one undo step. A group stops at the form's edge as a whole. Selected elements on other form tabs are left alone. Drag selected fields onto the Hidden Fields panel to hide them all.
- Copy, cut and paste within a form and between forms with Ctrl+C, Ctrl+X and Ctrl+V. The clipboard holds plain FRM lines, so it also works to and from the text editor.
  - Click a row in the Triggers or Hidden Fields list to select it, Ctrl+click or Shift+click to add it to the selection; double-click shows it in the source. Delete works on these too. Bottom-bar buttons can't be copied.
  - The top-left corner goes to the cell under the pointer; with the pointer away from the form, the original place is used, or the first free row below. What is pasted moves as a whole to stay inside the form, and goes on the active tab.
  - Pasted lines get the next free index. The first paste of a cut in the same form keeps the indexes. Tab order is not copied.
  - A pasted trigger follows its field when that is pasted with it. Otherwise it keeps its field number; in a form without that field it is skipped, as is a trigger the form already has.
- Keyboard shortcuts (press `?` or the ⌨ button in the preview for the full list; ⌘ instead of Ctrl on Mac):
  - Selected elements: arrows move, Ctrl+D duplicates one row below (a group: below itself), Ctrl+C/Ctrl+X/Ctrl+V copy, cut and paste, Del/Backspace deletes, Esc deselects, F2/Enter goes to the Properties panel. One element: Shift+Arrow stretches
  - Properties panel: canvas keys are off while it has the cursor. Enter writes and goes back to the form (dropdown values: Ctrl+Enter), Esc goes back to the file's value and then to the form, Tab moves between inputs; in a file name ↑/↓ walk the images list and Enter takes one
  - Zoom: Ctrl+scroll / Ctrl+= / Ctrl+- (5%; scroll keeps the point under the cursor), Ctrl+0 reset to 100%, Ctrl+1 fit the form to the panel. The Fit button in the titlebar does the same as Ctrl+1. Keys work even if the zoom slider is hidden.
  - Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z: undo/redo in the FRM file (same history as the text editor)
  - Trigger dialogs: Esc cancels, Ctrl+Enter confirms, Tab stays inside the dialog; clicking outside closes it (asks first if anything changed)
  - Context menus: ↑/↓ and Enter, Esc closes
  - Tab-order mode: click fields, field-setting buttons (RADIO/CHECKBOX/NAME=value) or Hidden Fields rows; Enter confirms, Esc cancels

Settings:
- `vertexFrmPreview.diagnostics` (default `true`): show problems found in FRM files.
- `vertexFrmPreview.autoOpen` (default `true`): automatically open a preview when an FRM file gets focus and has no preview yet. The new preview takes focus. Only files with a form setting (such as `port_size=` or `header=`) and at least one element (such as `text(1)=` or `text=`) open by themselves; for others, such as report templates or a form you have just started, use **Open FRM Preview**.
- `vertexFrmPreview.autoReveal` (default `true`): bring an FRM file's existing preview to the front when you switch back to that file. Focus stays in the editor. When off, the preview stays where it is (it still updates live).
- `vertexFrmPreview.followCursor` (default `true`): select the elements at the text cursor in the preview. Never opens or reveals a preview.
- `vertexFrmPreview.showZoomControls` (default `true`): show zoom buttons and slider in the preview titlebar.

The "Open FRM Preview" command always opens/reveals and focuses the preview, regardless of these settings.

Notes:
- Parser is minimal and based on sample; it looks for lines like `field(1)= CODE ... "opt1" "opt2"` and `header={TITLE}`.
- Extend `parseFrm` in `src/extension.ts` to cover more constructs.

## Develop / Run

1. Run `npm install` to fetch dev dependencies.
2. Build: `npm run compile` (or `npm run watch`).
3. Press F5 to launch an Extension Development Host. Open a FRM file and click "Open FRM Preview" in the editor title.

Run the tests with `npm test`.

Release with `npm run release -- patch` (or `minor`, `major`, `x.y.z`) from a clean `main`. It tests and packages on your machine, then tags, pushes and publishes a GitHub release with the `.vsix`. Needs a signed-in GitHub CLI (`gh`). `--dry-run` publishes nothing.

Where things are:
- `src/extension.ts`: the extension. Parses the FRM file (`parseFrm`), renders the form's markup and data (`renderPreview`), and applies edits from the preview to the file.
- `src/elementProps.ts`: the Properties panel's view of each element (`readElementProps`, the panel's property list `PROP_DEFS`) and single-property changes that rewrite only their own token (`setElementProp`, `setElementFlag`). No VS Code dependency; tested in `test/elementProps.test.js`.
- `src/windowStyle.ts`: what each window style shows (dropdowns, field sizes, menu, status bar, buttons). The matching looks are in the "Window styles" section of `media/preview.css`. `test/native/` holds the forms they were measured with; `make-forms.js` there writes them.
- `src/languageFeatures.ts`: completion, hover, problems and renumber commands. The logic is in `keywords.ts` (help text), `keywordContext.ts`, `diagnostics.ts`, `renumber.ts` and `frmStatements.ts`, which don't depend on VS Code and are tested in `test/`.
- `media/preview.css` and `media/preview.js`: the preview page's styles and script, plain files that need no build step. The page loads them once; each refresh sends a `frmUpdate` message with the new markup and data. `preview.js` patches the page to match the new markup, keeping elements that are still there, and runs the page logic (`window.__frmMain(data)`) again. The logic may add listeners freely: all of them are removed before it runs again.

#### TODO:
- adding numbers to grid so user knowns which field is where.
- adding field names to buttons so user knows which button belongs to which field.