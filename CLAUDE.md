# frm-preview (VS Code extension "Vertex FRM")

Live, editable webview preview plus language features for Vertex FRM form files (`.frm`, `.vxf`, `.form`, `.vf`). User-facing behaviour is described in `README.md`; read only the section you need.

## Commands

- Type-check / build: `npm run compile` (tsc -p ., output in `out/`)
- Tests: `npm test` (compiles, then `node --test test/*.test.js`). Summary only: `npm test 2>&1 | grep -E "^ℹ (pass|fail)"`
- Package: `npm run package` (vsce)
- Release: `npm run release -- patch` (or `minor`, `major`, `x.y.z`) from a clean `main` tests, packages, commits the version, tags, pushes and publishes a GitHub release with the `.vsix`, all on this machine (no GitHub Actions). Add `--dry-run` to publish nothing. It builds in its own worktree, `scratch/release`; only committed changes are included. Notes come from the `CHANGELOG_PREVIEW.md` entries added since the previous tag, so keep each entry on one line.
- Manual check: `test-form.frm`, `test-list-form.frm` at the repo root; `test/native/*.vxf` (one form per window style, written by `make-forms.js`) to compare with Vertex BD, see the next section.

## Testing forms in Vertex BD (`scripts/vertex/`)

Tools to check what Vertex really does with a form instead of guessing. Use and extend these; don't write new capture scripts. Read `scripts/vertex/README.md` (workflow, requirements, pitfalls) before the first use.

| Need | Tool |
|---|---|
| Small test forms in all three window styles | `probe.js` (library: `probe(name, lines)`) |
| How Vertex draws a form, its controls and its error boxes | `python scripts/vertex/native.py [NAME...]` (Vertex must be running) |
| How the preview draws it, without VS Code | `npm run compile`, then `node scripts/vertex/preview.js [NAME...]` |
| Difference in pixels / in element positions | `python scripts/vertex/compare.py [--save]` / `--geo [REGEX]`; `sheet.py` for one picture of many |
| Behaviour: saving, triggers, F3, right-click menus, list views | `dbform.py` (library, in-memory table; Vertex must be running; `--close` cleans up after an interrupted test) |
| False alarms from a Problems check on real forms | `node scripts/vertex/problems.js ["message part"]` |
| Which flags real forms use | `python scripts/vertex/survey.py FOLDER KEYWORD POSITION` |

- Forms go in `scratch/vertex/forms/`, results next to it, throwaway scripts in `scratch/vertex/` (not in git). This repo is public: never commit customer forms or pictures of them.
- Vertex is the user's own session: ask before starting it, and always close the forms you open.
- After changing how the preview draws, compare against `compare.py`'s saved percentages; after changing a check, run `problems.js`.

## Reading the big files

`src/extension.ts` (~3,300 lines) and `media/preview.js` (~4,900 lines) are the two files every task touches. Never read either whole or in 500+ line ranges. Find the function with `grep -n "function <name>"` (or a section marker below), then Read with offset/limit of at most ~150 lines. Re-grep rather than re-read when you need a spot again; line numbers shift after edits.

### src/extension.ts (extension host)

| Area | Functions (grep these) |
|---|---|
| Activation, commands | `activate`, `openPreview`, `isFrmFile` |
| Code → preview selection | section `---- Code to preview selection`, `onEditorSelection`, `queueCursorSync`, `flushCursorSync` |
| Index gate (unindexed lines) | `findUnindexed`, `autoAddIndexes`, `renderGateHtml` |
| Webview setup, message dispatch | `ensurePreview` |
| Edits from the preview | `queueEdit`, `replaceLines`, `handleSetProps`, `handleMoveElements`, `handleDeleteElements`, `handleCopyElements`, `handlePasteElements`, `handleDuplicateElements`, `handleAddElement`, `handleUpdateHeader`, `handleSetPortSize`, `handleResizeElement`, `handleSetTextBox` |
| Triggers, tab order | `handleEditTrigger`, `handleAddTrigger`, `handleDeleteTrigger`, `handleConfirmTabOrder`, `handleOpenTriggerProgram` |
| Refresh loop | `updateWebview`, `scheduleRefresh` |
| Section sort | `sortFrmSections`, `sortSectionUnits`, `sortSectionsCommand` |
| Parsing | `parseFrm`, `joinContinuedLines` |
| Images, toolbox | `findImage`, `resolveImageSrc`, `listImages`, section `The preview's toolbox`, `renderToolbox` |
| Field values files (`path:<name>`) | section `Field values`, `readFieldValues`, `expandDropdownValues` |
| Disk caches, watchers | section `Disk lookup caches`, `startAssetWatchers`, `scanTriggerPrograms` |
| HTML rendering | `renderListviews`, `renderPreview` (~570 lines), `renderPreviewPage` |

Logic that is already split out (read these instead when they cover the task): `elementProps.ts` (Properties panel model), `windowStyle.ts` (what `only` / `VXUI` / `VXUI` revision 2 show and ignore), `optionButtons.ts` (`option_button=` rows), `formText.ts` (brace texts, `set KEY`), `relativePositions.ts` (`d1 d0` positions; edits go through `editLines` / `replaceLines`), `elementEdits.ts`, `elementLookup.ts`, `formClipboard.ts`, `frmSections.ts`, `frmStatements.ts`, `backgrounds.ts`, `listview.ts`, `renumber.ts`, `diagnostics.ts` (Problems), `vertexChecks.ts` (Problems: what Vertex rejects, leaves out or ignores per window style), `keywords.ts` / `languageFeatures.ts` / `keywordContext.ts` (text-editor features). New logic goes in such a module with a test in `test/`, not in `extension.ts`.

### media/preview.js (webview script, one IIFE)

Section markers: `grep -n "// ---- " media/preview.js`.

| Area | Functions (grep these) |
|---|---|
| DOM patching on update | `patchNode`, `patchChildren`, `applyUpdate` |
| Zoom, grid, tabs | `applyZoom`, `zoomBy`, `applyGrid`, `applyTab`, `switchTab` |
| Context menus, modals | `showElementContextMenu`, `setupContextMenu`, `showModal`, `confirmModal`, `cancelModal` |
| Inline text/header edit | `openInlineInput`, `setupHeaderEdit`, `startTextEdit` |
| Triggers | `setupTriggerModal`, `setupTriggerHover`, `showTriggers` |
| Backgrounds, images | `layoutBackgrounds`, `setupBackgrounds`, `bgPicture` |
| Toolbox, adding elements | `setupToolbox`, `addElementAt`, `arm`, `disarm` |
| Drag and drop, moves | `setupDragAndDrop`, `groupMoves`, `commitMoves`, `sendMoves` |
| Selection, copy/paste | `setSelection`, `selectElement`, `copySelected`, `pasteElements`, `setupMarquee` |
| Code → preview selection | `applyCodeSelection`, `setupCodeSelection` |
| Keyboard | `setupKeyboardNavigation`, `onShortcutKeydown`, `setupShortcuts` |
| Tab order mode | `enterTabOrderMode`, `confirmTabOrder` |
| Resizing | `setupWindowResize`, `setupElementResize`, `setupBoxResize` |
| Properties panel | section `---- Properties panel`, `buildProps`, `fillProps`, `updatePropsPanel`, `onPropsInput`, `onPropsChange`, `flushProps` |

Styles: `media/preview.css`. The looks per window style are in its section `---- Window styles`, in native pixels (`var(--u)`, zoomed); a cell is 7 × 22.

## Conventions

- Every preview edit is written to the document as one undo step; keep that when adding edits (`queueEdit` / `replaceLines`).
- Only the changed value of a line is rewritten; spacing, comments, quotes and braces stay.
- Update `README.md` and `CHANGELOG_PREVIEW.md` for user-visible changes.
