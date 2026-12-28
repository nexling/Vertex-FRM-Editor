# Changelog

## 2026-12-28

### Added

- The Properties panel and the hover help name the field type flags that were unknown: 16 unique value, 32/64/96 limits of a search form, 128/256 F3, and 65536 left align, which was missing. For 512, 1024 and 2048 they say that tests in Vertex BD showed no effect.
- Hover help explains the group types 32, 64, 128 and 256, what a second group is for, the numbers of `text_font` and `field_font`, and that an image's +1 and +2 are about resizing the window, not about scaling the picture.
- Problems reports a `trigger=` above its field, which Vertex rejects, and more that does nothing: `lock()`, colour codes such as `\R` in texts, and in an `only` form images, background colours and negative button widths.
- Problems warns when a form has no fields, because Vertex doesn't open it, and when a `listboxbutton_of_field` button names a field that doesn't exist.
- Problems reports what Vertex BD rejects, leaves out or ignores, for the form's window style: index 0, incomplete lines, field types and ignore values that don't work, values on locked fields, checkboxes without a usable variable, items on row 0 or outside `port_size`, empty tabs, missing pictures and `path:` lists, statements that need `VXUI`, and `charset= latin1` in a UTF-8 file.
- Problems warns when `opt_text` picks other texts than it says: without `revision= 2`, Vertex counts text lines there and doesn't read their indexes.
- The preview draws a form the way Vertex BD shows it for its `vxdbase_winstyle`: `only`, `VXUI`, and `VXUI` with `revision= 2`. Fonts, cell size, window frame, menu, status bar, OK/Cancel/Save/Help, dropdowns, required and list-only fields follow the style, measured from Vertex screenshots.
- What a style ignores is ignored in the preview too: `only` prints `#[rows,cols]*` as text instead of drawing a box, only `VXUI` revision 2 has multi-line fields, and frameless fields need `VXUI`. In `VXUI` without `revision= 2` an unlocked field is a dropdown only when something follows its ignore value (values, `7 0`, even a comment).

- Option buttons (`option_button=`) are drawn above the form, in rows as `NEWROW` makes them.
- Relative positions (`text(2)= d1 d0 ...`) are drawn where they end up, and stay relative when you edit: moving, adding or deleting an element rewrites the distances after it, so nothing else moves.
- Brace texts show what Vertex prints: `{KEY "default"}`, sums like `{KEY+": "}`, the form's own `set KEY "text"` lines (for language 1) and tooltip texts `{TIP~KEY}`.
- Boxes with 0 rows or 0 columns (`#[0,48]*`) are drawn as lines, also from column 0, and labels without quotes (`text= 8 6 @NAME@`) are shown.
- In `VXUI`, pages that only have `opt_*` lists and no `page_header` are tabs named `Page 1`, `Page 2`, ..., as in Vertex.

### Changed

- Problems says what Vertex does with duplicate indexes, missing items and mixed `button`/`pushbutton`: which one it draws, or that it rejects the line. Mixed buttons are now an error.
- Labels, buttons, fields, boxes, tables and windows are drawn within a pixel or two of where Vertex draws them in most forms with `text_font= 5` or `VXUI`.
- As in Vertex, a locked field is never a dropdown, nor is a field whose `path:<name>` file doesn't exist. Checkboxes and radio buttons without a variable, or with a one-letter one, are faint because Vertex doesn't draw them.
- A form without `vxdbase_winstyle` is drawn like `only`, no longer like `VXUI`: Vertex puts OK and Cancel under the menu and ignores `port_size` there.
- `text_font` and `field_font` set the fonts of an `only` form. Microsoft Sans Serif is spaced as tightly as in Vertex, so labels end where they do there.
- List views look like Vertex's: white headings, filter buttons, 17-pixel rows and the current row with required columns in pink. An `only` form shows no table, because Vertex doesn't.
- Pictures keep their proportions, are only ever scaled down, and lie behind labels, fields and boxes. Previews show the cross, white area or 3D window Vertex shows before a program draws in them.
- Automatic sizes (`port_size= 0 0`) follow Vertex's own rules, and of several `port_size` lines the last one counts.
- Buttons on row 100 sit at their column in the bottom bar, as in Vertex. Buttons at columns such as 0, 1 and 2 therefore overlap; hover one to bring it to the front.
- On a form with tabs, texts, fields, buttons and images named in no `opt_*` list are shown on every tab, as in Vertex; they used to be hidden. The Properties panel shows them as on all tabs.
- A tab with nothing assigned to it is greyed out, because Vertex doesn't show it.
- Fields Vertex doesn't draw (type `0` in `VXUI`, or no valid ignore value) are listed under Hidden Fields with the reason, instead of drawn on the form.

### Fixed

- "FRM: Renumber fields" also updates the field number in `listboxbutton_of_field` button lines; those buttons used to end up on the wrong field.
- The same index in the `if` and the `else` part of a form is no longer reported as a duplicate.
- The preview draws fields with an ignore value such as `0x00ffffff`, checkboxes and radio buttons with variables such as `PRE~DIR`, `CONSTR.PE` or `@REF`, and field types with a flag in them twice, as Vertex does.
- The dashed outline for elements outside `port_size` no longer appears for boxes that fit, for elements on another tab, or for elements put at 1000.
- A field without an ignore value no longer makes the field on the next line disappear, and dropdown values on `\` continuation lines are read.

## 2026-12-26

### Changed

- The preview only opens by itself for files that hold a form: a form setting (`port_size=`, `header=`, ...) and at least one element, with or without an index (`text(1)=`, `text=`, ...). Report templates (`#SETUP#`, `#FORMAT#`), CSV definitions and background fragments no longer open one. The file is checked each time it gets focus, not while you type. **Open FRM Preview** still works on any file.
- The preview updates faster after an edit, mostly on large forms: only the elements that changed are rebuilt, and the trigger dialogs get their program list when they open.

## 2026-11-30

### Added

- Forms without a file extension (such as `forms/closet`) now open as Vertex FRM automatically. The extension checks the file's content: it needs a form setting (`port_size=`, `header=`, ...) and an element (`text(1)=`, `field(1)=`, ...). List and report templates (`#SETUP#`, `#FORMAT#`) are left alone. You can turn it off with `vertexFrmPreview.detectFormsWithoutExtension`.

### Changed

- Right-clicking a trigger finds its program in more places. It now also searches `macros/` and `sysprogs/`, not only `macros/triggers/`: in the form's own custom folder first, then in system. Arguments are dropped (`updaterok.prg(1)`), case is ignored, and subpaths like `triggers/x.prg` or `dbdemo/x.prg` are followed. Names without an extension (`DOOR_MODIFY`) open the macro file of that name. Example: the `closet` form's `closetfixer.prg` (in `sysprogs/`) now opens.
- A program that isn't found gets a warning listing the folders searched, with a Create button that makes a stub in `<custom>/macros/triggers/`.
- The trigger dialogs also list `.prg` programs from `macros/` and `sysprogs/`. Creating a program from a dialog keeps the name as typed (no `.prg` is added) and its subpath, and creates it in the form's own custom folder.

## 2026-11-27

### Added

- A Properties panel replaces the add and edit dialogs. While elements are selected it covers the side lists and shows their properties; every change is written to the file as you type (when you pause; checkboxes at once). Only the changed value is rewritten, so spacing, comments, quotes and braces stay, and one input's typing is one undo step. Invalid values are shown red and not written; Esc goes back to the file's value, Enter back to the form.
- The panel covers texts (content, box), fields (name with brackets and quotes, type flags, length, ignore value, dropdown values with what `path:` reads, group), buttons (label, kind, action), images, previews, backgrounds, list view tables, and a table column with its heading (click the heading). Tabs are ticked per element.
- Several selected elements are edited at once: the panel shows what they have in common, values that differ show as "mixed", and a flag or tab clicked there is set or cleared on each of them without touching the rest.
- A field's group can be changed: it moves to the end of that `group(n)`, which is made like `group(1)` if needed; a group left empty goes. A field in no group is pointed out.
- The images list (with thumbnails) opens under a file name while it has the cursor; a missing file is reported, and a new image that wasn't drawn takes its picture's size.

### Changed

- Adding writes the element straight away with defaults (field `FIELD<n>` of length 10, button `Button`, checkbox and radio button with `VAR`, preview 5 × 20 and image without a file) and puts the cursor in the panel. + Add in the Backgrounds panel adds a white background.
- F2, Enter, double-click and right-click > Edit put the cursor in the panel, also with several elements selected. Double-clicking a text still edits it in place, now showing an `{EXPRESSION}` as written.
- The panel steps aside while you drag, so fields can still be dropped on Hidden Fields.
- Locked fields (type +4) are selected, dragged, stretched and double-clicked like any other field; before, only right-click reached them.

### Removed

- The field, button, preview, image, background and Set Tab Visibility dialogs.

## 2026-11-25

### Added

- Backgrounds (`bgimage`): pictures and `RGB(...)` colours are drawn behind the form with their size, transparency, placement, alignment and tabs (`opt_bgimage`).
- A Backgrounds panel to add, edit, duplicate, copy, cut, paste and delete them. Double-click shows the line in the source.
- Completion, hover and problem checks for `bgimage`.
- `$DIR_...` and full paths are found, for images as well as backgrounds.

### Changed

- A `bgimage` in no `opt_bgimage` list is no longer reported: it is shown on every tab.

## 2026-11-24

### Added

- Copy, cut and paste with Ctrl+C, Ctrl+X and Ctrl+V, within a form and between forms. The clipboard holds plain FRM lines, so it also works to and from the text editor. Pasting puts the top-left corner at the cell under the pointer, each line in its section, under new indexes, on the active tab; fields join `group(1)`. Cutting and pasting in the same form keeps the indexes. One Ctrl+Z undoes it.
- Triggers and hidden fields can be selected in their lists, together with elements on the form, to copy, cut or delete them. Double-click shows them in the source (one click used to, for hidden fields). A pasted trigger follows its field when that is pasted with it.
- A floating toolbox with Text, Field, Button, Checkbox, Radio, Preview and Image. Click a tool and then a cell, or drag the tool onto the form; with a field, preview or image, drag to set its size. Double-click a tool to add several; Esc or right-click stops. The toolbox can be moved, flipped between vertical and horizontal, and hidden to a toolbox icon; this is remembered for all forms.
- T, F, B, C, R, P and I add an element at the cell under the pointer, also when the toolbox is hidden. Away from the form they select the tool.
- Images can be added, and edited with F2, Enter or the right-click menu. The dialog lists the files in `custom/forms/images` and `system/forms/images` with thumbnails and fills in the size from the chosen file. Editing rewrites only what changed.
- A new element is selected, and the "Added ..." message is gone.
- In tab-order mode, a field-setting button (RADIO, CHECKBOX or NAME=value) or a row in Hidden Fields adds that field, including when the field is hidden. Clicking any stand-in for the same field toggles the same slot. Delete × are hidden and dragging is off until you confirm or cancel.
- Several elements can be moved, duplicated, deleted or hidden at once, as one undo step. Shift+click works like Ctrl+click, dragging on empty space selects everything completely inside the box, and Ctrl+A selects all on the current tab. Arrow keys, dragging, Ctrl+D, Delete and the right-click menu then act on all selected elements of the current tab. A group keeps its layout and stops at the form's edge as a whole; its copies go below the group.
- Preview zoom shortcuts: Ctrl+scroll, Ctrl+= and Ctrl+- change zoom in 5% steps (scroll keeps the point under the cursor); Ctrl+0 resets to 100%; Ctrl+1 or the titlebar Fit button scales the form to the panel. ⌘ on Mac. The keys work while a dialog is open and when the zoom slider is hidden. Zoom is remembered up to 1000% (it used to forget anything above 300%).

### Fixed

- Adding or duplicating a field on a form without `revision= 2` no longer treats the second value of `group(1)` as a field number.
- A preview added on a form with tabs is put in the tab's `opt_preview` list, and previews in such lists are only shown on their tabs.
- Adding an element after cancelling an edit no longer overwrites the element whose edit was cancelled.
- A refresh no longer closes a text or header that is being typed.
- Tab-order mode: locked fields can be picked, and clicking a field or button only numbers it (dropdowns don't open, radios don't toggle). Fields without an index, and buttons whose field isn't on the form, can't be picked; a notice says why. Button and field names match exactly, including case and `$`.
- Buttons that set a variable to blank (`RADIO MOUNT=`) are read as such, and editing them keeps the value blank. An empty value for a radio or plain variable button now means blank. A `$` before a button's variable is kept.
- A button line with nothing after its position or label no longer takes in the line below it.
- Moves made in quick succession (holding an arrow key) are written one after the other, so none are lost.
- A field without an index can no longer be moved or deleted from the preview; that could change another field.

## 2026-11-23

### Added

- The Vertex-FRM extension is merged into this one: syntax colours, completion, hover help, problems and renumber commands, without a language server. The display name is now "Vertex FRM". A notice asks to uninstall the old extension if it is still installed.
- Problems for duplicate indexes and for `opt_*`, `tab_order` and `trigger` lines that refer to missing items. Setting `vertexFrmPreview.diagnostics` turns all problems off.
- Forms that mix `button` and `pushbutton` get a warning with a quick fix, a banner in the preview and a "Convert all pushbuttons to buttons" command.
- FRM colours apply under any theme. The `FRM-Theme-Dark` and `FRM-Theme-Dark-Vector` themes are gone.

### Changed

- The renumber commands are now `vertexFrmPreview.renumberFields`, `renumberTexts` and `renumberButtons`.
- Buttons added in the preview are written as `button`, unless the form only uses `pushbutton`. Editing a button keeps its spelling.
- Completion and hover only apply where a keyword can stand, not in labels or comments.

### Fixed

- The check for items on no tab stopped after the first statement.
- The group check needed every group to list every field, and read numbers in comments as fields.
- Renumbering fields now updates triggers, keeps the group's browse order and leaves the third fixed group value of `revision= 2` alone.
- Renumbering buttons includes `button` and `opt_button`. Renumbering a selection no longer creates duplicate indexes.
- The preview opens automatically for `.vxf`, `.form` and `.vf` files too.

## 2026-11-21

### Added

- Dropdown values written as `"path:<name>"` now show the choices from that values file instead of the raw text. The file is looked up by name (case-insensitive) in `custom*/forms/fieldvalues/`, `custom*/forms/`, `system/forms/fieldvalues/` and then `system/forms/`. `!` comment lines, `charset=` lines and blank lines are skipped; every other line, including `-----` separators, is a choice. `Text [value]*` shows `Text` with the real value as a tooltip (also for values written directly in the field). Database format files (`#SETUP#`/`#FORMAT#`) show a dimmed `‹database list: name›`, and a missing file shows the raw `path:name` dimmed with a "not found" tooltip. The `.frm` text is never changed. The field dialog shows what each `path:` entry resolves to, and the preview refreshes when a file under `forms/` changes.
- Fields can be stretched in the preview. Drag a field's right edge to change its length, or its left edge to move its start column and change the length together (the right edge stays put). The size snaps to whole columns, a label shows `len n` while dragging, and releasing writes the new `col`/`len` to the `field(n)=` line. For dropdowns the handle sits on the visible edge (length + 2). Length stops at 1 and the start column at 1. One Ctrl+Z undoes it.
- Images and previews can be stretched from all four edges and corners. Right/bottom change `cols`/`rows`; left/top also move the start so the opposite edge stays put. Minimum size is 1 × 1.
- A text's box can be stretched from all four edges and corners. The handles sit on the drawn box lines and show when you hover the box or its label, or select the text. Right/bottom change the size in `#[rows,cols]*`; left/top also move the text's `row`/`col` (the box corner) so the opposite edge stays put. The box stays at least 1 row tall, wide enough for its label, and inside the window. A label shows `rows × cols` while dragging, Escape cancels, and one Ctrl+Z undoes it.
- A text's right-click menu has Add Box / Remove Box. A new box is 5 × 20 (wider if the label needs it, smaller if the window is), and the text's column shifts by 2 so the label stays where it is on screen. Only the column and the `#[rows,cols]*` directive change; the rest of the line is left as written.
- Shift+Arrow stretches the selected field, image or preview: Shift+Right/Left makes it one column wider/narrower, Shift+Down/Up one row taller/shorter (images and previews only). Each press is one undo step.
- Stretching may go past the window or over other elements; anything outside the window is shown dimmed. Escape cancels a drag. Only the changed numbers are rewritten, the rest of the line keeps its formatting.
- Escape closes any dialog in the preview, the same as Cancel (changes are discarded, no prompt). Escape closes one thing per press: a resize drag, then a context menu, then the dialog, then tab-order mode, then the selection.
- Clicking outside a dialog closes it. If anything in it was changed, an inline "Discard changes?" bar asks first (Enter or Escape keeps editing). A text selection dragged out of the dialog doesn't count as a click outside.
- Ctrl+Enter (⌘+Enter on Mac) confirms the open dialog from any input, text areas included. Dialogs open with the cursor at the end of the first input, Tab stays inside the dialog, and closing it returns focus to the selected element so the arrow keys keep working.
- F2 or Enter edits the selected element (not images): texts in place, other elements in their dialog.
- Ctrl+D duplicates the selected element one row below (same row if that would leave the window). The copy keeps everything from the original line, including a field's name, gets the next free index, joins `group(1)` (fields) and the same tabs, and becomes selected. One Ctrl+Z undoes it.
- Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z in the preview undo and redo in the FRM file, using the same history as the text editor.
- In tab-order mode, Enter confirms the order and Escape cancels it.
- Context menus work with the keyboard: ↑/↓ move a highlight (wrapping around), Enter chooses, Escape closes.
- `?` or the ⌨ button in the titlebar shows a list of all keyboard shortcuts.
- The element right-click menu has Duplicate and Delete, and menu items show their shortcut.

### Changed

- The preview opens faster. Its styles and script are built into the page instead of loaded as two separate files, and the extension starts once VS Code is up (`onStartupFinished`) and reads the translations file and page files in the background, so the first preview no longer waits for them.
- The "Vertex FRM Preview" output channel logs how long each preview took to appear, split into building the page, the webview starting, the script starting, the page logic, and the first frame.
- The delete button on fields, images and previews sits slightly higher so it doesn't cover the stretch handles. On very narrow elements the stretch handles only appear once the element is selected.
- Arrow keys, Delete and Backspace no longer act on the selected element while a dialog is open. Before, Backspace in a dialog could delete the element behind it.
- Clicking inside a dialog or menu no longer deselects the element.
- The window header and texts are edited in place instead of in a dialog. Double-click the title in the titlebar, or double-click a text (or F2/Enter, or Edit in its right-click menu), and it turns into an input with the text selected. Enter or clicking away saves, Escape cancels, and an empty or unchanged value writes nothing. Add Text puts an empty input at the clicked cell; nothing is added unless you type something. The header and text dialogs are gone.
- The selection and hover box around a text is as wide as the text itself, at any zoom. Only the text is clickable and draggable, and the dashed drop outline is the same width. Empty text keeps a box one column wide.
- Checkboxes, radio buttons and buttons are sized to their content the same way: the selection and hover box is as wide as the control plus its label, and as tall as the text (buttons as tall as their border). The gap between a checkbox/radio and its label scales with zoom. Bottom-bar buttons are unchanged.
- Refreshing the preview no longer reads the disk each time. `path:` values files, image locations and the list of trigger programs are read once and remembered; a change to one of those files refreshes only the previews that show it. A newly created trigger program is listed right away.
- The preview now only watches `forms/`, `forms/fieldvalues/` and `forms/images/` (custom and system, without their subfolders) and the trigger program folders. Saving an `.frm` file or changing other files under `forms/` no longer re-renders open previews. All previews share one set of watchers, which stop when the last preview closes.
- Zooming and resizing the panel measure texts and buttons in one pass instead of once per element, and at most once per frame, so the zoom slider stays smooth on large forms.
- The preview page's styles and script are now separate files (`media/preview.css`, `media/preview.js`) that load once per page. A refresh sends only the form's markup and data, about a fifth of what it sent before for a typical form. The page then updates in place: elements that are still there are kept and only what changed is rewritten, so images don't reload. A refresh is about 30% faster in the page.
- The extension starts when an FRM file is opened instead of in every VS Code window at startup. It now registers the `vertexfrm` language for `.frm` files itself, so it no longer depends on the Vertex FRM language extension for this. If an FRM file already has focus when the extension starts (for example when VS Code reopens one), its preview opens like it does when you switch to the file.
- The packaged extension no longer contains the TypeScript source, source maps, the sample form or old `.vsix` files.

### Fixed

- Moving an image or preview with the arrow keys or by dragging no longer drops its height in the preview until the next refresh.
- Text longer than 32 characters no longer spills outside its selection box, and it can't be dropped partly outside the window anymore.

## 2026-11-20

### Added

- The form window in the preview can be resized by dragging its right edge (columns), bottom edge (rows) or bottom-right corner (both). The size snaps to whole grid cells, a label shows `rows × cols` while dragging, and releasing writes `port_size= rows cols` to the file (added next to the header settings if missing). Dragging one edge keeps the other number as it is, including 0 (auto). One Ctrl+Z undoes it.
- Right-click a resize handle to set the width, height or both back to auto (0). Items that are already auto are greyed out.
- The window can be made smaller than its contents. Elements outside it are shown dimmed and can still be selected and dragged back in. Bottom-bar buttons stay at the bottom of the window.
- While dragging an element (or a hidden field) over the preview, a dashed outline shows the cells it will land on.
- Command "FRM: Sort sections" (command palette and editor right-click menu) puts an FRM file in section order: `charset`, header block, `text`, `field`, `group`, `button`, `image`, `preview`, `opt_*`, `tab_order`, `trigger`. Indexed lines are sorted by index, comments directly above a line move with it, and sections are separated by one empty line. One Ctrl+Z undoes it.

### Changed

- Elements, `opt_*` lists, `tab_order` and triggers added from the preview go into their section of the file. The first element of a type no longer lands right below the header, and a new section is separated by an empty line.

### Fixed

- Dropping an element in the preview puts it in the row it was dropped on. It used to land further down the lower you dropped it, and more so when zoomed, because the drop used a fixed 28 px row height instead of the real one. The right-click "insert here" cell had the same problem. Drops now also stay inside the current window size, keeping the whole element inside it.
- When `port_size` is auto (0), hidden fields (row or column 1000) no longer count toward the window size. Forms with hidden fields used to open about 1000 columns wide.
- The preview no longer flashes when the FRM file is saved (including auto-save) or when edits are made. Saves and moves made in the preview no longer re-render it, and other changes are applied in place, keeping zoom, grid, active tab, scroll position and the selected element.
- Typing in the FRM file now updates the preview once typing pauses (150 ms) instead of on every keystroke.
- An update that arrives while you are dragging, have a dialog open, or are in tab-order mode waits until you are done.

## 2026-11-19

### Added

- Setting `vertexFrmPreview.autoOpen` (default on) controls whether a preview opens automatically when an FRM file gets focus and has no preview yet.
- Setting `vertexFrmPreview.autoReveal` (default on) controls whether an existing preview is brought to the front when switching back to its FRM file.

### Changed

- Automatically opened previews no longer take keyboard focus from the editor. The "Open FRM Preview" command still focuses the preview.

### Fixed

- Switching back to an FRM file no longer registers an extra document-change listener each time, which caused the preview to re-render multiple times per edit.

## 2026-09-04

### Added

- Window header in the FRM preview can be edited by double-clicking the titlebar caption. The form is updated as `header = "..."`.
- Setting `vertexFrmPreview.showZoomControls` (default on) shows or hides the preview zoom buttons and slider. Grid and Tab Order stay in the titlebar.

### Fixed


## 2026-08-24

### Added



### Fixed


