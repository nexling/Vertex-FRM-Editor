import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import {
  ElementCopy, ElementMove, ElementRef, NewElement, addElement, duplicateElements,
  isCopy, isMove, keyOf, moveElements, validRefs
} from './elementEdits';
import { copyStatements, deleteStatements, pasteStatements, validTriggerRefs } from './formClipboard';
import { parseButtonAssignment } from './buttonAssignment';
import { elementsInSelections, findElement, findTriggerStatements } from './elementLookup';
import {
  Section, bannerLength, classifyStatement, collectContinuedStatement, insertIntoSection, isBlankLine,
  isCommentLine, isSeparatorLine, parseIndexList
} from './frmSections';
import { Background, BackgroundEdit, addBackground, findBackgrounds, imageCandidates, isTif, parseColor, validTabs } from './backgrounds';
import { convertButtons, registerLanguageFeatures, usesMixedButtons } from './languageFeatures';
import { EXO_FIELD, Listview, columnOrder, hasNoColumnHeaders, listviewTabs, parseFilterRow, parseListviews } from './listview';
import { automaticCols, automaticEnd, bareLabel, buttonNotDrawn, buttonWidth, fieldNotDrawn, fieldShape, FieldShape, FormFont, hasPages, labelWidth, lookHeader, PlacedEnd, PlacedWidth, portSize, windowChrome, WindowChrome, windowFonts, windowLook, WindowLook } from './windowStyle';
import { absolutePositions, keepRelativePositions } from './relativePositions';
import { braceText, formStrings } from './formText';
import { OptionButton, parseOptionButtons } from './optionButtons';
import { hasNoExtension, hasPreviewableForm, looksLikeVertexForm } from './formDetection';
import { ElementProps, PROP_DEFS, PropDef, readElementProps, setElementFlag, setElementProp } from './elementProps';
import {
  PROGRAM_SUBDIRS, cleanProgramName, customFolderOf, findProgram, listPrograms, newProgramPath, programRootsForForm,
  programSearchDirs
} from './triggerPrograms';

// The extension's install folder; the preview page's styles and script are in its media/ folder
let extensionUri: vscode.Uri | undefined;
let globalState: vscode.Memento | undefined;
function mediaRoot(): vscode.Uri {
  return vscode.Uri.joinPath(extensionUri!, 'media');
}

// "Vertex FRM" output channel; shows how long each preview took to appear
let log: vscode.LogOutputChannel | undefined;

export function activate(context: vscode.ExtensionContext) {
  extensionUri = context.extensionUri;
  globalState = context.globalState;
  log = vscode.window.createOutputChannel('Vertex FRM', { log: true });
  context.subscriptions.push(log);
  // The extension starts once VS Code is up (onStartupFinished), so read the files every first
  // preview needs now instead of while it opens. Deferred so activation itself stays quick.
  setTimeout(() => {
    const t0 = Date.now();
    loadCatalogue('userprompt1.xml');
    if (extensionUri) getPageAssets(mediaRoot());
    log?.info(`Warm-up: translations and page assets loaded in ${Date.now() - t0} ms`);
  }, 0);
  const openCmd = vscode.commands.registerCommand('vertexFrmPreview.open', () => openPreview(context));
  context.subscriptions.push(openCmd);
  context.subscriptions.push(vscode.commands.registerCommand('vertexFrmPreview.sortSections', sortSectionsCommand));
  const sendPreviewZoom = (action: 'in' | 'out' | 'reset' | 'fit') => {
    for (const panel of panelByDoc.values()) {
      if (panel.active) {
        panel.webview.postMessage({ command: 'frmZoom', action });
        return;
      }
    }
  };
  context.subscriptions.push(
    vscode.commands.registerCommand('vertexFrmPreview.zoomIn', () => sendPreviewZoom('in')),
    vscode.commands.registerCommand('vertexFrmPreview.zoomOut', () => sendPreviewZoom('out')),
    vscode.commands.registerCommand('vertexFrmPreview.zoomReset', () => sendPreviewZoom('reset')),
    vscode.commands.registerCommand('vertexFrmPreview.zoomFit', () => sendPreviewZoom('fit')),
  );
  // Without a Vertex folder around it, nothing is known about the form's images and values files
  registerLanguageFeatures(context, {
    imageExists: file => {
      const bases = imageBases();
      return bases.some(b => fs.existsSync(b)) ? !!findImage(file, bases) : undefined;
    },
    valuesExist: name => {
      const dirs = getFormsDirs();
      if (!dirs || !(fs.existsSync(dirs.custom) || fs.existsSync(dirs.system))) return undefined;
      // The cache is only kept up to date while a preview is open
      return (assetWatchers.length ? resolveFieldValues(name) : readFieldValues(name)).kind !== 'missing';
    },
  });
  setupFormDetection(context);

  // Auto-open / auto-reveal when a vertex-frm file is focused (each controlled by a setting)
  const onFocusEditor = (ed: vscode.TextEditor | undefined) => {
    if (!ed || !isFrmFile(ed.document)) {
      return;
    }
    const config = vscode.workspace.getConfiguration('vertexFrmPreview');
    const hasPanel = panelByDoc.has(ed.document.uri.toString());
    if (hasPanel ? config.get<boolean>('autoReveal', true) : config.get<boolean>('autoOpen', true)) {
      // Report templates, CSV definitions and the like have nothing to preview
      if (!hasPanel && !hasPreviewableForm(ed.document.getText())) {
        log?.info(`Preview not opened automatically, no form setting and element found: ${ed.document.fileName}`);
        return;
      }
      // A newly auto-opened panel takes focus; revealing an existing one leaves focus in the editor.
      ensurePreview(context, ed.document, { preserveFocus: hasPanel });
    }
  };
  context.subscriptions.push(vscode.window.onDidChangeActiveTextEditor(onFocusEditor));
  // The extension activates when an FRM file opens, which can be after its editor got focus
  onFocusEditor(vscode.window.activeTextEditor);

  // Cursor and selection in the FRM text select the matching elements in its preview
  context.subscriptions.push(vscode.window.onDidChangeTextEditorSelection(onEditorSelection));

  // Cached lookups and watched folders depend on which folders are open
  context.subscriptions.push(vscode.workspace.onDidChangeWorkspaceFolders(() => {
    clearAssetCaches();
    if (assetWatchers.length) restartAssetWatchers();
  }));
  context.subscriptions.push({ dispose: stopAssetWatchers });

  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((e) => {
    if (!e.affectsConfiguration('vertexFrmPreview.showZoomControls')) {
      return;
    }
    for (const [key, panel] of panelByDoc) {
      const doc = vscode.workspace.textDocuments.find(d => d.uri.toString() === key);
      if (doc) {
        updateWebview(panel, doc);
      }
    }
  }));
}

export function deactivate() {}

/**
 * Switches extensionless plain-text files that look like forms (e.g. forms/closet) to vertexfrm.
 * Each file is switched once per session, so choosing Plain Text again by hand sticks.
 */
function setupFormDetection(context: vscode.ExtensionContext) {
  const switched = new Set<string>();
  const check = (doc: vscode.TextDocument) => {
    if (doc.languageId !== 'plaintext' || doc.uri.scheme !== 'file' || !hasNoExtension(doc.fileName)) return;
    const key = doc.uri.toString();
    if (switched.has(key)) return;
    if (!vscode.workspace.getConfiguration('vertexFrmPreview', doc).get<boolean>('detectFormsWithoutExtension', true)) return;
    if (!looksLikeVertexForm(doc.getText())) return;
    switched.add(key);
    log?.info(`Detected a Vertex form without extension: ${doc.fileName}`);
    vscode.languages.setTextDocumentLanguage(doc, 'vertexfrm').then(undefined, err =>
      log?.warn(`Could not switch ${doc.fileName} to Vertex FRM: ${err}`));
  };
  context.subscriptions.push(vscode.workspace.onDidOpenTextDocument(check));
  // Files already open when the extension started (it activates on startup finished)
  vscode.workspace.textDocuments.forEach(check);
}

function isFrmFile(doc: vscode.TextDocument) {
  const ext = doc.uri.fsPath.split('.').pop()?.toLowerCase();
  return doc.languageId === 'vertexfrm' || ext === 'frm';
}

function openPreview(context: vscode.ExtensionContext) {
  const doc = vscode.window.activeTextEditor?.document;
  if (!doc) {
    vscode.window.showWarningMessage('Open a FRM file to preview.');
    return;
  }
  ensurePreview(context, doc);
}

function isHiddenFieldPosition(row: number, col: number) {
  return Number(row) === 1000 || Number(col) === 1000;
}

/** Listed in the Hidden Fields panel instead of drawn on the form. */
function isHiddenField(f: FrmField) {
  return isHiddenFieldPosition(f.row, f.col) || f.notDrawn !== undefined;
}

const panelByDoc = new Map<string, vscode.WebviewPanel>();
// Persist zoom per document so it survives re-rendering
const zoomByDoc = new Map<string, number>();
// Persist active tab per document so it survives re-rendering
const activeTabByDoc = new Map<string, number>();
// Persist gridlines visibility per document
const gridOnByDoc = new Map<string, boolean>();
// Document text the preview currently displays; changes that leave the text equal to this
// (saves, preview-drawn moves) never trigger a re-render
const shownTextByDoc = new Map<string, string>();
// Pending debounced refresh per document
const refreshTimerByDoc = new Map<string, ReturnType<typeof setTimeout>>();
// Preview-drawn edits still being applied; refreshes wait until these settle
const pendingPreviewEdits = new Map<string, number>();
// Panels whose page has loaded and accepts in-place updates
const readyPanels = new WeakSet<vscode.WebviewPanel>();
// Documents whose preview shows the "introduce indexes" gate instead of the form
const gatedDocs = new Set<string>();
// Documents whose button/pushbutton banner was closed; shown again when the preview is reopened
const mixedButtonsDismissed = new Set<string>();
const REFRESH_DELAY_MS = 150;

// ---- Code to preview selection ------------------------------------------------------------------
const CURSOR_DELAY_MS = 50;
// How long after an edit from the preview the editor's cursor may still move because of it
const PREVIEW_EDIT_SETTLE_MS = 250;
// Documents whose cursor moved and whose preview hasn't been told yet
const cursorSyncPending = new Set<string>();
const cursorTimerByDoc = new Map<string, ReturnType<typeof setTimeout>>();
// Until this time, cursor moves the user did not make with mouse or keyboard are the preview's own doing
const ignoreCursorUntil = new Map<string, number>();
// Undo/redo started from the preview and still running
const previewHistoryRuns = new Map<string, number>();
// Messages from the preview that don't edit the file
const NON_EDITING_COMMANDS = new Set([
  'gateCancel', 'frmReady', 'frmTiming', 'frmSoftUpdateFailed', 'setZoom', 'setActiveTab', 'setGridOn',
  'resolveFieldValues', 'listImages', 'resolveImage', 'setToolbox', 'showInSource', 'showColumnInSource', 'copyElements', 'undo', 'redo', 'cancelTabOrder', 'dismissMixedButtons'
]);

function followsCursor(): boolean {
  return vscode.workspace.getConfiguration('vertexFrmPreview').get<boolean>('followCursor', true);
}

function ignoreCursorMoves(key: string) {
  ignoreCursorUntil.set(key, Date.now() + PREVIEW_EDIT_SETTLE_MS);
}

function onEditorSelection(e: vscode.TextEditorSelectionChangeEvent) {
  const doc = e.textEditor.document;
  const key = doc.uri.toString();
  const panel = panelByDoc.get(key);
  if (!panel || !isFrmFile(doc) || e.textEditor !== vscode.window.activeTextEditor) return;
  const byUser = e.kind === vscode.TextEditorSelectionChangeKind.Mouse || e.kind === vscode.TextEditorSelectionChangeKind.Keyboard;
  if (previewHistoryRuns.has(key)) return;
  if (!byUser && (panel.active || Date.now() < (ignoreCursorUntil.get(key) ?? 0))) return;
  queueCursorSync(panel, doc);
}

/** Tell the preview about the cursor shortly, once it has stopped moving. */
function queueCursorSync(panel: vscode.WebviewPanel, doc: vscode.TextDocument) {
  if (!followsCursor()) return;
  const key = doc.uri.toString();
  cursorSyncPending.add(key);
  const existing = cursorTimerByDoc.get(key);
  if (existing) clearTimeout(existing);
  cursorTimerByDoc.set(key, setTimeout(() => {
    cursorTimerByDoc.delete(key);
    flushCursorSync(panel, doc);
  }, CURSOR_DELAY_MS));
}

/** Send a pending cursor position, if the preview shows the current text; otherwise the next refresh sends it. */
function flushCursorSync(panel: vscode.WebviewPanel, doc: vscode.TextDocument) {
  const key = doc.uri.toString();
  if (!cursorSyncPending.has(key) || cursorTimerByDoc.has(key)) return;
  if (!readyPanels.has(panel) || gatedDocs.has(key) || doc.getText() !== shownTextByDoc.get(key)) return;
  cursorSyncPending.delete(key);
  if (!followsCursor()) return;
  const isOurs = (ed: vscode.TextEditor | undefined) => ed?.document.uri.toString() === key;
  const active = vscode.window.activeTextEditor;
  const editor = isOurs(active) ? active : vscode.window.visibleTextEditors.find(isOurs);
  if (!editor) return;
  const selected = elementsInSelections(doc.getText().split(/\r?\n/), editor.selections.map(s => ({
    startLine: s.start.line, endLine: s.end.line, endCharacter: s.end.character, activeLine: s.active.line
  })));
  panel.webview.postMessage({ command: 'frmSelectFromCode', ...selected });
}
// Full page loads not yet reported by the page: when the load began (Date.now()), whether it
// created the panel, and how long the extension spent building the page
const pageLoadByPanel = new WeakMap<vscode.WebviewPanel, { start: number; created: boolean; renderMs: number; file: string }>();

// Messages sent by the preview page (media/preview.js)

interface TimingMessage {
  timeOrigin?: number;
  placeholderLoaded?: number | null;
  htmlStart?: number;
  scriptStart?: number;
  mainDone?: number;
  drawn?: number;
}

/** `line` instead of an index for triggers. */
interface ElementRefMessage { elementType: string; elementIndex: number; line?: number; }

interface ElementsMessage { elements: ElementRef[]; triggers?: unknown; }

interface PasteElementsMessage { cell?: { row: number; col: number } | null; rows: number; cols: number; tabId?: number | null; }

interface MoveElementsMessage { moves: ElementMove[]; alreadyDrawn?: boolean; }

interface DuplicateElementsMessage { elements: ElementCopy[]; primary?: ElementRef; }

/** What the preview sends for a bgimage; tabIds is 'all' or the tabs it is on. */
interface BackgroundMessage { background?: BackgroundEdit; tabIds?: unknown; }

/** One change from the Properties panel: a value, or one bit of a flags property. */
interface PropEdit { type: string; index: number; key: string; value?: string; bit?: number; on?: boolean; }

/** Changes from the Properties panel. session: one input's focus session, which undoes as one step. */
interface SetPropsMessage { session?: unknown; edits?: unknown; }

interface HeaderMessage { title?: string; }

interface PortSizeMessage { rows?: number; cols?: number; }

interface ResizeElementMessage { type: string; index: number; col: number; row?: number; rows?: number; cols?: number; len?: number; }

interface TextBoxMessage { index: number; col: number; boxRows?: number | null; boxCols?: number | null; }

interface TriggerMessage { target: string; program: string; flag: string; }

interface EditTriggerMessage extends TriggerMessage { line: number; createFile?: boolean; openFile?: boolean; }

interface AddTriggerMessage { fieldIndex: number | string; program: string; createFile?: boolean; openFile?: boolean; }

/** Log how long a full page load took, from the page's 'frmTiming' report. */
function logPageTiming(panel: vscode.WebviewPanel, msg: TimingMessage) {
  const load = pageLoadByPanel.get(panel);
  if (!load || typeof msg?.timeOrigin !== 'number') return;
  pageLoadByPanel.delete(panel);
  // timeOrigin is when the page started loading, on the same clock as Date.now()
  const pageStart = Math.round(msg.timeOrigin - load.start);
  const at = (ms: unknown) => Math.round(pageStart + Number(ms));
  log?.info(`${load.file}: ${load.created ? 'opened' : 'reloaded'} → drawn in ${at(msg.drawn)} ms ` +
    `(build page ${load.renderMs} ms, page starts +${pageStart} ms, ` +
    (typeof msg.placeholderLoaded === 'number' && msg.placeholderLoaded > 0 ? `VS Code placeholder loaded +${at(msg.placeholderLoaded)} ms, ` : '') +
    (typeof msg.htmlStart === 'number' ? `our HTML starts +${at(msg.htmlStart)} ms, ` : '') +
    `script starts +${at(msg.scriptStart)} ms, ` +
    `page logic done +${at(msg.mainDone)} ms, first frame +${at(msg.drawn)} ms)`);
}

// Statement lines the preview can only work with when they carry an index: text= / button= / pushbutton=
const UNINDEXED_LINE = /^(\s*)(text|button|pushbutton)(?=\s*=)/i;
const INDEXED_TEXT_LINE = /^\s*text\s*\(\s*(\d+)\s*\)\s*=/i;
const INDEXED_BUTTON_LINE = /^\s*(?:button|pushbutton)\s*\(\s*(\d+)\s*\)\s*=/i;

interface UnindexedLine { line: number; insertAt: number; kind: 'text' | 'button'; }

function findUnindexed(text: string): UnindexedLine[] {
  const found: UnindexedLine[] = [];
  text.split(/\r?\n/).forEach((l, i) => {
    const m = l.match(UNINDEXED_LINE);
    if (m) {
      found.push({ line: i, insertAt: m[1].length + m[2].length, kind: m[2].toLowerCase() === 'text' ? 'text' : 'button' });
    }
  });
  return found;
}

function unindexedCounts(found: UnindexedLine[]) {
  const texts = found.filter(u => u.kind === 'text').length;
  return { texts, buttons: found.length - texts };
}

/** Gives every text= / button= / pushbutton= line the next free index, as one undoable edit. */
function autoAddIndexes(doc: vscode.TextDocument) {
  const lines = doc.getText().split(/\r?\n/);
  let nextText = 1;
  let nextButton = 1;
  for (const l of lines) {
    const t = l.match(INDEXED_TEXT_LINE);
    if (t) nextText = Math.max(nextText, Number(t[1]) + 1);
    const b = l.match(INDEXED_BUTTON_LINE);
    if (b) nextButton = Math.max(nextButton, Number(b[1]) + 1);
  }
  const found = findUnindexed(lines.join('\n'));
  if (!found.length) return;
  const edit = new vscode.WorkspaceEdit();
  for (const u of found) {
    const n = u.kind === 'text' ? nextText++ : nextButton++;
    edit.insert(doc.uri, new vscode.Position(u.line, u.insertAt), `(${n})`);
  }
  vscode.workspace.applyEdit(edit).then(ok => {
    if (!ok) vscode.window.showErrorMessage('Failed to add indexes');
  });
}

function unindexedMessage(c: { texts: number; buttons: number }) {
  const parts: string[] = [];
  if (c.texts) parts.push(`${c.texts} text`);
  if (c.buttons) parts.push(`${c.buttons} button`);
  return { title: 'Introduce indexes for text and button commands to use preview', detail: `(${parts.join(', ')} without index)` };
}

function renderGateHtml(webview: vscode.Webview, c: { texts: number; buttons: number }) {
  const msg = unindexedMessage(c);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' ${webview.cspSource}; script-src 'unsafe-inline';" />
  <style>
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); }
    .gate { max-width: 420px; padding: 20px 24px; border: 1px solid var(--vscode-editorWidget-border); border-radius: 6px; background: var(--vscode-editorWidget-background); }
    .gate h3 { margin: 0 0 6px; font-size: 14px; }
    .gate p { margin: 0 0 16px; opacity: .8; }
    .actions { display: flex; gap: 8px; justify-content: flex-end; }
    button { padding: 4px 12px; border: 1px solid transparent; border-radius: 2px; cursor: pointer; font: inherit; }
    .primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
    .primary:hover { background: var(--vscode-button-hoverBackground); }
    .secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
    .secondary:hover { background: var(--vscode-button-secondaryHoverBackground); }
  </style>
</head>
<body>
  <div class="gate">
    <h3>${escapeHtml(msg.title)}</h3>
    <p>${escapeHtml(msg.detail)}</p>
    <div class="actions">
      <button class="secondary" id="cancel">Cancel</button>
      <button class="primary" id="add">Auto-add indexes</button>
    </div>
  </div>
  <script>
    const api = acquireVsCodeApi();
    document.getElementById('cancel').addEventListener('click', () => api.postMessage({ command: 'gateCancel' }));
    document.getElementById('add').addEventListener('click', () => api.postMessage({ command: 'autoIndex' }));
  </script>
</body>
</html>`;
}


let customRoot: vscode.WorkspaceFolder | undefined;
let customImg: vscode.Uri | undefined;
let systemImg: vscode.Uri | undefined;

function ensurePreview(context: vscode.ExtensionContext, doc: vscode.TextDocument, options: { preserveFocus?: boolean } = {}) {
  const preserveFocus = options.preserveFocus ?? false;
  const key = doc.uri.toString();
  // Opening or revealing the preview always asks for indexes first when any are missing
  const mustGate = findUnindexed(doc.getText()).length > 0;
  if (mustGate) gatedDocs.add(key);
  let panel = panelByDoc.get(key);
  if (panel) {
    panel.reveal(panel.viewColumn ?? vscode.ViewColumn.Beside, preserveFocus);
  }
  if (!panel) {
    // Allow webview to load local images from specific folders at the repo root
    const roots: vscode.Uri[] = [mediaRoot()];
    const repoRoot = getRepoRootFolder();
    if (repoRoot) {
      //check through root folders for any that start with custom, use that one for customImg path
      customRoot = vscode.workspace.workspaceFolders?.find(wf => wf.name.toLowerCase().startsWith('custom'));
      customImg = customRoot ? vscode.Uri.file(path.join(customRoot.uri.fsPath, 'forms', 'images')) : vscode.Uri.file(path.join(repoRoot.uri.fsPath, 'custom', 'forms', 'images'));
      systemImg = vscode.Uri.file(path.join(repoRoot.uri.fsPath, 'system', 'forms', 'images'));
      // $DIR paths reach other folders than forms/images
      roots.push(...imageBases().map(b => vscode.Uri.file(b)));
    }
    const openStart = Date.now();
    panel = vscode.window.createWebviewPanel(
      'vertexFrmPreview',
      `FRM Preview — ${vscode.workspace.asRelativePath(doc.uri)}`,
      { viewColumn: vscode.ViewColumn.Beside, preserveFocus },
      { enableScripts: true, retainContextWhenHidden: true, localResourceRoots: roots }
    );
    const createdPanel = panel;
    panelByDoc.set(key, panel);
    // Start on the element at the cursor, unless the cursor is still where a freshly opened file puts it
    const openEditor = vscode.window.visibleTextEditors.find(ed => ed.document.uri.toString() === key);
    if (openEditor && followsCursor() && !openEditor.selection.isEqual(new vscode.Selection(0, 0, 0, 0))) {
      cursorSyncPending.add(key);
    }
    pageLoadByPanel.set(panel, { start: openStart, created: true, renderMs: 0, file: vscode.workspace.asRelativePath(doc.uri) });

    // Update on document changes (registered once per panel)
    const sub = vscode.workspace.onDidChangeTextDocument((e: vscode.TextDocumentChangeEvent) => {
      if (e.document.uri.toString() === key) {
        scheduleRefresh(createdPanel, e.document);
      }
    });
    panel.onDidDispose(() => sub.dispose());

    // Values files, images and trigger programs are watched once for all previews (see startAssetWatchers)
    startAssetWatchers();

  panel.onDidDispose(() => {
    panelByDoc.delete(key);
    usedAssetsByDoc.delete(key);
    if (panelByDoc.size === 0) {
      stopAssetWatchers();
      // Nothing watches the folders any more, so cached lookups could go stale
      clearAssetCaches();
    }
    zoomByDoc.delete(key);
    activeTabByDoc.delete(key);
    gridOnByDoc.delete(key);
    gatedDocs.delete(key);
    mixedButtonsDismissed.delete(key);
    shownTextByDoc.delete(key);
    pendingPreviewEdits.delete(key);
    cursorSyncPending.delete(key);
    ignoreCursorUntil.delete(key);
    const cursorTimer = cursorTimerByDoc.get(key);
    if (cursorTimer) {
      clearTimeout(cursorTimer);
      cursorTimerByDoc.delete(key);
    }
    const timer = refreshTimerByDoc.get(key);
    if (timer) {
      clearTimeout(timer);
      refreshTimerByDoc.delete(key);
    }
  });

    // Receive messages (future: editing from preview)
  panel.webview.onDidReceiveMessage(msg => {
      if (!NON_EDITING_COMMANDS.has(msg?.command) && msg?.type !== 'openTriggerProgram') ignoreCursorMoves(key);
      if (msg?.command === 'gateCancel') {
        createdPanel.dispose();
      } else if (msg?.command === 'autoIndex') {
        autoAddIndexes(doc);
      } else if (msg?.command === 'convertButtons') {
        convertButtons(doc);
      } else if (msg?.command === 'dismissMixedButtons') {
        mixedButtonsDismissed.add(key);
        updateWebview(createdPanel, doc);
      } else if (msg?.command === 'frmReady') {
        readyPanels.add(createdPanel);
        flushCursorSync(createdPanel, doc);
      } else if (msg?.command === 'frmTiming') {
        logPageTiming(createdPanel, msg);
      } else if (msg?.command === 'frmSoftUpdateFailed') {
        console.warn('FRM preview: in-place update failed, reloading the page.', msg.error ?? '');
        // Fall back to a full reload so the preview never stays stale
        readyPanels.delete(createdPanel);
        updateWebview(createdPanel, doc);
      } else if (msg?.command === 'applyChange' && typeof msg?.text === 'string') {
        const edit = new vscode.WorkspaceEdit();
        const full = new vscode.Range(0, 0, doc.lineCount, 0);
        edit.replace(doc.uri, full, msg.text);
        vscode.workspace.applyEdit(edit);
      } else if (msg?.command === 'setZoom' && typeof msg?.zoom === 'number') {
        const clamped = Math.max(0.5, Math.min(10, Number(msg.zoom)));
        zoomByDoc.set(key, clamped);
      } else if (msg?.command === 'setActiveTab' && typeof msg?.id === 'number') {
        activeTabByDoc.set(key, Number(msg.id));
      } else if (msg?.command === 'setGridOn') {
        const on = Boolean(msg?.on);
        gridOnByDoc.set(key, on);
      } else if (msg?.command === 'moveElements') {
        handleMoveElements(doc, createdPanel, msg);
      } else if (msg?.command === 'addElement') {
        handleAddElement(doc, createdPanel, msg);
      } else if (msg?.command === 'deleteElements') {
        handleDeleteElements(doc, msg);
      } else if (msg?.command === 'setProps') {
        handleSetProps(doc, createdPanel, msg);
      } else if (msg?.command === 'updateHeader') {
        handleUpdateHeader(doc, msg);
      } else if (msg?.command === 'resolveFieldValues' && Array.isArray(msg?.names)) {
        const names = msg.names.filter((n: unknown): n is string => typeof n === 'string');
        createdPanel.webview.postMessage({ command: 'fieldValuesResolved', requestId: msg.requestId, lines: describeFieldValues(names) });
      } else if (msg?.command === 'listImages') {
        createdPanel.webview.postMessage({ command: 'imagesListed', requestId: msg.requestId, images: listImages(createdPanel.webview) });
      } else if (msg?.command === 'resolveImage' && typeof msg?.name === 'string') {
        createdPanel.webview.postMessage({ command: 'imageResolved', requestId: msg.requestId, src: resolveImageSrc(createdPanel.webview, msg.name) ?? null });
      } else if (msg?.command === 'setToolbox') {
        const state = toolboxState(msg.state);
        if (state) globalState?.update(TOOLBOX_KEY, state);
      } else if (msg?.command === 'setPortSize') {
        handleSetPortSize(doc, msg);
      } else if (msg?.command === 'resizeElement') {
        queueEdit(doc, () => handleResizeElement(doc, msg));
      } else if (msg?.command === 'setTextBox') {
        handleSetTextBox(doc, msg);
      } else if (msg?.command === 'duplicateElements') {
        handleDuplicateElements(doc, createdPanel, msg);
      } else if (msg?.command === 'copyElements' || msg?.command === 'cutElements') {
        handleCopyElements(doc, createdPanel, msg, msg.command === 'cutElements');
      } else if (msg?.command === 'pasteElements') {
        handlePasteElements(doc, createdPanel, msg);
      } else if (msg?.command === 'undo' || msg?.command === 'redo') {
        queueEdit(doc, () => runDocumentHistory(doc, createdPanel, msg.command));
      } else if (msg?.command === 'showInSource') {
        handleShowInSource(doc, createdPanel, msg);
      } else if (msg?.command === 'showColumnInSource') {
        handleShowColumnInSource(doc, msg);
      } else if (msg?.command === 'addTrigger') {
        handleAddTrigger(doc, msg);
      } else if (msg?.type === 'editTrigger') {
        handleEditTrigger(doc, msg);
      } else if (msg?.type === 'deleteTrigger') {
        handleDeleteTrigger(doc, msg);
      } else if (msg?.type === 'openTriggerProgram') {
        handleOpenTriggerProgram(doc, msg);
      } else if (msg?.command === 'confirmTabOrder') {
        handleConfirmTabOrder(doc, msg);
      }
    });
    updateWebview(panel, doc);
  } else if (mustGate || doc.getText() !== shownTextByDoc.get(key)) {
    updateWebview(panel, doc);
  }
}

// Edits from the preview that are still running, per document
const editQueueByDoc = new Map<string, Promise<void>>();

/** Run an edit once the previous ones are done, so quick key presses each start from the latest text. */
function queueEdit(doc: vscode.TextDocument, run: () => void | Thenable<unknown>): void {
  const key = doc.uri.toString();
  const queued: Promise<void> = (editQueueByDoc.get(key) ?? Promise.resolve())
    .then(async () => { await run(); })
    .catch(error => { vscode.window.showErrorMessage(`FRM preview: the edit failed: ${error}`); })
    .then(() => { if (editQueueByDoc.get(key) === queued) editQueueByDoc.delete(key); });
  editQueueByDoc.set(key, queued);
}

/** The document's lines for an edit, with relative positions (d1 d0) as plain numbers; replaceLines writes them back relative. */
function editLines(doc: vscode.TextDocument): string[] {
  return absolutePositions(doc.getText().split(/\r?\n/));
}

/** Replace the whole text in one undo step. */
function replaceLines(doc: vscode.TextDocument, lines: string[]): Thenable<boolean> {
  const edit = new vscode.WorkspaceEdit();
  const written = keepRelativePositions(doc.getText().split(/\r?\n/), lines);
  edit.replace(doc.uri, new vscode.Range(0, 0, doc.lineCount, 0), written.join('\n'));
  return vscode.workspace.applyEdit(edit);
}

/** Replace one line of editLines; other lines only change where they are placed relative to it. */
function replaceLine(doc: vscode.TextDocument, lines: string[], index: number, line: string): Thenable<boolean> {
  const source = doc.getText().split(/\r?\n/);
  const written = keepRelativePositions(source, lines.map((l, i) => i === index ? line : l));
  const edit = new vscode.WorkspaceEdit();
  written.forEach((l, i) => {
    if (l !== source[i]) edit.replace(doc.uri, new vscode.Range(i, 0, i, source[i].length), l);
  });
  return vscode.workspace.applyEdit(edit);
}

// The Properties panel's last write: later writes of the same input session join its undo step
let lastPropWrite: { uri: string; session: string; version: number } | undefined;

/**
 * Write new lines as one edit of only the part that changed, so the editor's cursor and scroll stay.
 * Writes of the same panel session undo as one step, as long as nothing else changed the file in between.
 */
async function writePropLines(doc: vscode.TextDocument, lines: string[], session: string): Promise<boolean> {
  const eol = doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
  const oldText = doc.getText();
  const newText = lines.join(eol);
  if (oldText === newText) return true;
  let start = 0;
  const shorter = Math.min(oldText.length, newText.length);
  while (start < shorter && oldText[start] === newText[start]) start++;
  let tail = 0;
  while (tail < shorter - start && oldText[oldText.length - 1 - tail] === newText[newText.length - 1 - tail]) tail++;
  const range = new vscode.Range(doc.positionAt(start), doc.positionAt(oldText.length - tail));
  const text = newText.slice(start, newText.length - tail);
  const uri = doc.uri.toString();
  const joins = !!session && lastPropWrite?.uri === uri && lastPropWrite.session === session && lastPropWrite.version === doc.version;
  const editor = vscode.window.visibleTextEditors.find(e => e.document.uri.toString() === uri);
  let done: boolean;
  if (editor) {
    done = await editor.edit(b => b.replace(range, text), { undoStopBefore: !joins, undoStopAfter: false });
  } else {
    const edit = new vscode.WorkspaceEdit();
    edit.replace(doc.uri, range, text);
    done = await vscode.workspace.applyEdit(edit);
  }
  lastPropWrite = done && session ? { uri, session, version: doc.version } : undefined;
  return done;
}

function validPropEdits(edits: unknown): Array<PropEdit & ElementRef> {
  if (!Array.isArray(edits)) return [];
  return edits.filter((e): e is PropEdit & ElementRef => !!e && typeof e.key === 'string' &&
    validRefs([{ type: e.type, index: e.index }], undefined, true).length === 1 &&
    (typeof e.value === 'string' || (typeof e.bit === 'number' && typeof e.on === 'boolean')));
}

/** Changes from the Properties panel, applied one after the other and written as one edit. */
function handleSetProps(doc: vscode.TextDocument, panel: vscode.WebviewPanel, msg: SetPropsMessage) {
  const edits = validPropEdits(msg.edits);
  if (!edits.length) return;
  const session = typeof msg.session === 'string' ? msg.session : '';
  queueEdit(doc, async () => {
    let lines = editLines(doc);
    const failed: string[] = [];
    for (const e of edits) {
      const ref = { type: e.type, index: e.index };
      const next = typeof e.bit === 'number' ? setElementFlag(lines, ref, e.key, e.bit, !!e.on) : setElementProp(lines, ref, e.key, e.value!);
      if (next) lines = next;
      else failed.push(`${e.type}(${e.index})`);
    }
    if (failed.length) showNotice(panel, `Could not change ${[...new Set(failed)].join(', ')}`);
    if (!await writePropLines(doc, keepRelativePositions(doc.getText().split(/\r?\n/), lines), session)) vscode.window.showErrorMessage('Failed to write the change');
  });
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;
const refNames = (refs: ElementRef[]) => refs.map(r => `${r.type}(${r.index})`).join(', ');

function handleMoveElements(doc: vscode.TextDocument, panel: vscode.WebviewPanel, msg: MoveElementsMessage) {
  const moves = validRefs(msg.moves, isMove, true);
  if (!moves.length) return;
  const key = doc.uri.toString();
  // Refreshes wait until the file has caught up with what the preview shows
  pendingPreviewEdits.set(key, (pendingPreviewEdits.get(key) ?? 0) + 1);
  queueEdit(doc, async () => {
    let moved = false;
    try {
      const text = doc.getText();
      const { lines, failed } = moveElements(editLines(doc), moves);
      if (failed.length) vscode.window.showErrorMessage(`Could not move ${refNames(failed)}`);
      // The preview already drew the move itself (unless it came from the hidden-field list),
      // so mark the resulting text as shown and let the debounced refresh skip it.
      const shown = msg.alreadyDrawn !== false && !failed.length && shownTextByDoc.get(key) === text;
      moved = await replaceLines(doc, lines) && !failed.length;
      if (moved && shown) shownTextByDoc.set(key, doc.getText());
    } finally {
      const left = (pendingPreviewEdits.get(key) ?? 1) - 1;
      if (panelByDoc.get(key) === panel) {
        pendingPreviewEdits.set(key, Math.max(0, left));
        // The preview shows a move that isn't in the file
        if (!moved) updateWebview(panel, doc);
      }
    }
  });
}

function handleDeleteElements(doc: vscode.TextDocument, msg: ElementsMessage) {
  const refs = validRefs<ElementRef>(msg.elements, undefined, true);
  const triggers = validTriggerRefs(msg.triggers);
  if (!refs.length && !triggers.length) return;
  queueEdit(doc, async () => {
    const { lines, deleted, deletedTriggers } = deleteStatements(editLines(doc), refs, triggers);
    if (!deleted.length && !deletedTriggers) {
      vscode.window.showErrorMessage(`Could not find ${[refNames(refs), triggers.length ? count(triggers.length, 'trigger') : ''].filter(Boolean).join(', ')}`);
      return;
    }
    const names = [
      deleted.length === 1 ? refNames(deleted) : deleted.length ? `${deleted.length} elements` : '',
      deletedTriggers ? count(deletedTriggers, 'trigger') : ''
    ].filter(Boolean).join(' and ');
    if (await replaceLines(doc, lines)) vscode.window.showInformationMessage(`Deleted ${names}`);
    else vscode.window.showErrorMessage(`Failed to delete ${names}`);
  });
}

// What was last copied or cut in a preview, to recognise it when it is pasted
let lastCopy: { uri: string; text: string; cut: boolean } | undefined;

const showNotice = (panel: vscode.WebviewPanel, text: string) => panel.webview.postMessage({ command: 'frmNotice', text });

/** Put the lines of elements and triggers on the clipboard; cut also removes them. */
function handleCopyElements(doc: vscode.TextDocument, panel: vscode.WebviewPanel, msg: ElementsMessage, cut: boolean) {
  const refs = validRefs<ElementRef>(msg.elements);
  const triggers = validTriggerRefs(msg.triggers);
  queueEdit(doc, async () => {
    const source = editLines(doc);
    const copied = copyStatements(source, refs, triggers);
    if (!copied.count) {
      showNotice(panel, `Nothing found to ${cut ? 'cut' : 'copy'}`);
      return;
    }
    await vscode.env.clipboard.writeText(copied.text);
    if (cut && !await replaceLines(doc, deleteStatements(source, refs, triggers).lines)) {
      vscode.window.showErrorMessage('Failed to cut');
      cut = false;
    }
    lastCopy = { uri: doc.uri.toString(), text: copied.text, cut };
  });
}

/** Cells an element covers, as if it were alone on a form of automatic size. */
function statementSize(statement: string[], look: WindowLook): { rows: number; cols: number } {
  const text = [...lookHeader(look), ...statement].join('\n');
  const model = parseFrm(text);
  const at = [...model.texts, ...model.fields, ...model.pushbuttons, ...model.images, ...model.previews][0];
  return at ? { rows: Math.max(1, model.rows - at.row + 1), cols: Math.max(1, Math.ceil(model.contentCols) - at.col + 1) } : { rows: 1, cols: 1 };
}

/** Add the elements and triggers on the clipboard. The preview is told up front to select them once it re-renders. */
function handlePasteElements(doc: vscode.TextDocument, panel: vscode.WebviewPanel, msg: PasteElementsMessage) {
  const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 1;
  if (!int(msg.rows) || !int(msg.cols)) return;
  queueEdit(doc, async () => {
    const text = await vscode.env.clipboard.readText();
    const own = lastCopy && lastCopy.uri === doc.uri.toString() && lastCopy.text === text.replace(/\r\n/g, '\n') ? lastCopy : undefined;
    const look = parseFrm(doc.getText()).look;
    const pasted = pasteStatements(editLines(doc), text, {
      cell: msg.cell && int(msg.cell.row) && int(msg.cell.col) ? msg.cell : null,
      rows: msg.rows, cols: msg.cols,
      tabId: typeof msg.tabId === 'number' && Number.isInteger(msg.tabId) ? msg.tabId : null,
      sameForm: !!own, restoreIndexes: !!own?.cut, sizeOf: s => statementSize(s, look)
    });
    if (!pasted) {
      showNotice(panel, 'No form elements on the clipboard');
      return;
    }
    const { keys, hiddenFields, triggerLines } = pasted;
    const done = keys.length + hiddenFields.length + triggerLines.length;
    const targets = (list: string[]) => [...new Set(list)].join(', ');
    const notes = [
      pasted.skipped ? `${count(pasted.skipped, 'other line')} skipped` : '',
      pasted.tooBig ? 'too big for the form' : '',
      pasted.duplicateTriggers ? `${count(pasted.duplicateTriggers, 'trigger')} already there` : '',
      pasted.missingTargets.length ? `${count(pasted.missingTargets.length, 'trigger')} skipped: no field ${targets(pasted.missingTargets)}` : '',
      pasted.keptTargets.length ? `check trigger for field ${targets(pasted.keptTargets)}: it was copied from another form` : ''
    ].filter(Boolean);
    if (notes.length) showNotice(panel, [`${done} pasted`, ...notes].join(', '));
    if (!done) return;
    // Sent before the edit so it arrives ahead of the refresh the edit triggers
    panel.webview.postMessage({
      command: 'frmSelectAfterRefresh', keys, primary: keys[keys.length - 1] ?? null, hiddenFields, triggerLines
    });
    if (!await replaceLines(doc, pasted.lines)) vscode.window.showErrorMessage('Failed to paste');
  });
}

/** Copy elements to the given rows. The preview is told up front to select the copies once it re-renders. */
function handleDuplicateElements(doc: vscode.TextDocument, panel: vscode.WebviewPanel, msg: DuplicateElementsMessage) {
  const items = validRefs(msg.elements, isCopy);
  if (!items.length) return;
  queueEdit(doc, async () => {
    const { lines, copies, failed } = duplicateElements(editLines(doc), items);
    if (failed.length) vscode.window.showWarningMessage(`Could not duplicate ${refNames(failed)}`);
    if (!copies.size) return;
    const keys = [...copies.values()];
    const primary = (msg.primary && validRefs([msg.primary]).length ? copies.get(keyOf(msg.primary)) : undefined) ?? keys[keys.length - 1];
    // Sent before the edit so it arrives ahead of the refresh the edit triggers
    panel.webview.postMessage({ command: 'frmSelectAfterRefresh', keys, primary });
    if (!await replaceLines(doc, lines)) vscode.window.showErrorMessage('Failed to duplicate');
  });
}

/** Add an element. The preview is told up front to select it once it re-renders. */
function handleAddElement(doc: vscode.TextDocument, panel: vscode.WebviewPanel, msg: NewElement & BackgroundMessage) {
  queueEdit(doc, async () => {
    const text = doc.getText();
    const added = msg.elementType === 'bgimage'
      ? addBackground(editLines(doc), msg.background ?? {}, validTabs(msg.tabIds))
      : addElement(editLines(doc), msg, parseFrm(text).winstyle);
    if (!added) {
      vscode.window.showErrorMessage(`Failed to add ${msg.elementType}`);
      return;
    }
    panel.webview.postMessage({ command: 'frmSelectAfterRefresh', keys: [added.key], primary: added.key });
    if (!await replaceLines(doc, added.lines)) vscode.window.showErrorMessage(`Failed to add ${msg.elementType}`);
  });
}

function handleUpdateHeader(doc: vscode.TextDocument, msg: HeaderMessage) {
  try {
    const title = typeof msg?.title === 'string' ? msg.title : '';
    const escaped = title.replace(/"/g, '\\"');
    const newHeaderLine = `header = "${escaped}"`;

    const text = doc.getText();
    const lines = text.split(/\r?\n/);
    const headerRegex = /^\s*header\s*=/i;

    let headerLineIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (headerRegex.test(lines[i])) {
        headerLineIndex = i;
        break;
      }
    }

    if (headerLineIndex !== -1) {
      const commentMatch = lines[headerLineIndex].match(/(?:\s+)(!.*)$/);
      const comment = commentMatch ? ' ' + commentMatch[1] : '';
      lines[headerLineIndex] = newHeaderLine + comment;
    } else {
      let insertIndex = -1;
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*(?:header|port_size|charset|vxdbase_winstyle|has_pulldowns|text_font|field_font|revision|status_bar)\s*=/i.test(lines[i])) {
          insertIndex = i + 1;
        } else if (/^\s*$/.test(lines[i]) && insertIndex > 0) {
          break;
        }
      }

      if (insertIndex === -1) {
        for (let i = 0; i < lines.length; i++) {
          if (!/^\s*!/.test(lines[i]) && !/^\s*$/.test(lines[i])) {
            insertIndex = i;
            break;
          }
        }
      }

      if (insertIndex === -1) {
        insertIndex = lines.length;
      }

      lines.splice(insertIndex, 0, newHeaderLine);
    }

    const newText = lines.join('\n');
    const edit = new vscode.WorkspaceEdit();
    edit.replace(doc.uri, new vscode.Range(0, 0, doc.lineCount, 0), newText);

    vscode.workspace.applyEdit(edit).then(success => {
      if (success) {
        vscode.window.showInformationMessage('Updated window header');
      } else {
        vscode.window.showErrorMessage('Failed to update window header');
      }
    });
  } catch (error) {
    vscode.window.showErrorMessage(`Error updating header: ${error}`);
  }
}

// Writes port_size= rows cols. A missing rows/cols in the message keeps the file's current value.
function handleSetPortSize(doc: vscode.TextDocument, msg: PortSizeMessage) {
  try {
    const valid = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
    const text = doc.getText();
    const lines = text.split(/\r?\n/);
    const portRegex = /^(\s*port_size\s*=\s*)(\d+)(\s+)(\d+)/i;
    let lineIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*port_size\s*=/i.test(lines[i])) lineIndex = i; // the last one counts
    }
    const current = lineIndex !== -1 ? lines[lineIndex].match(portRegex) : null;
    const curRows = current ? Number(current[2]) : 0;
    const curCols = current ? Number(current[4]) : 0;
    const rows = valid(msg?.rows) ? msg.rows : curRows;
    const cols = valid(msg?.cols) ? msg.cols : curCols;
    if (current && rows === curRows && cols === curCols) return;

    const edit = new vscode.WorkspaceEdit();
    if (lineIndex !== -1) {
      const line = lines[lineIndex];
      let newLine: string;
      if (current) {
        newLine = current[1] + rows + current[3] + cols + line.slice(current[0].length);
      } else {
        const commentMatch = line.match(/\s+(!.*)$/);
        newLine = `port_size= ${rows} ${cols}` + (commentMatch ? ' ' + commentMatch[1] : '');
      }
      edit.replace(doc.uri, new vscode.Range(lineIndex, 0, lineIndex, line.length), newLine);
    } else {
      // Insert next to the other header settings
      let insertIndex = -1;
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*(?:header|charset|vxdbase_winstyle|has_pulldowns|text_font|field_font|revision|status_bar)\s*=/i.test(lines[i])) {
          insertIndex = i + 1;
        } else if (/^\s*$/.test(lines[i]) && insertIndex > 0) {
          break;
        }
      }
      if (insertIndex === -1) {
        insertIndex = lines.findIndex(l => !/^\s*!/.test(l) && !/^\s*$/.test(l));
      }
      const eol = doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
      const newLine = `port_size= ${rows} ${cols}`;
      if (insertIndex === -1 || insertIndex >= doc.lineCount) {
        const last = doc.lineAt(doc.lineCount - 1);
        edit.insert(doc.uri, last.range.end, (last.text.length ? eol : '') + newLine + eol);
      } else {
        edit.insert(doc.uri, new vscode.Position(insertIndex, 0), newLine + eol);
      }
    }
    vscode.workspace.applyEdit(edit).then(success => {
      if (!success) vscode.window.showErrorMessage('Failed to update port_size');
    });
  } catch (error) {
    vscode.window.showErrorMessage(`Error updating port_size: ${error}`);
  }
}

// Stretching from the preview. Fields: msg.col + msg.len. Images/previews: msg.row, msg.col, msg.rows, msg.cols.
// Only those numbers are rewritten; the rest of the line keeps its formatting.
function handleResizeElement(doc: vscode.TextDocument, msg: ResizeElementMessage): Thenable<void> | undefined {
  try {
    const int = (v: unknown, min: number) => typeof v === 'number' && Number.isInteger(v) && v >= min;
    const type = msg?.type;
    if (!int(msg?.index, 0) || !int(msg?.col, 1)) return;
    let lineRegex: RegExp;
    let rewrite: (m: RegExpMatchArray) => string;
    if (type === 'field') {
      if (!int(msg.len, 1)) return;
      // prefix (keyword, name, type) | col | ws | len
      lineRegex = /^(\s*field\s*\(\s*(\d+)\s*\)\s*=\s*"?\s*<?[$\w]+>?\s*"?\s+[\d+]+\s+\d+\s+)(\d+)(\s+)(\d+)/i;
      rewrite = m => m[1] + msg.col + m[4] + msg.len;
    } else if (type === 'image' || type === 'preview' || type === 'listview') {
      if (!int(msg.row, 1) || !int(msg.rows, 1) || !int(msg.cols, 1)) return;
      // prefix | row | ws | col | ws | rows | ws | cols
      const keyword = type === 'listview' ? 'page_listview' : type;
      lineRegex = new RegExp(`^(\\s*${keyword}\\s*\\(\\s*(\\d+)\\s*\\)\\s*=\\s*)(\\d+)(\\s+)(\\d+)(\\s+)(\\d+)(\\s+)(\\d+)`, 'i');
      rewrite = m => m[1] + msg.row + m[4] + msg.col + m[6] + msg.rows + m[8] + msg.cols;
    } else if (type === 'text') {
      // A boxed text: row/col is the box's top-left corner, #[rows,cols]* in the content is its size
      if (!int(msg.row, 1) || !int(msg.rows, 1) || !int(msg.cols, 1)) return;
      lineRegex = /^(\s*text\s*\(\s*(\d+)\s*\)\s*=\s*)(\d+)(\s+)(\d+)/i;
      rewrite = m => m[1] + msg.row + m[4] + msg.col;
    } else {
      return;
    }
    const lines = editLines(doc);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const m = line.match(lineRegex);
      if (!m || Number(m[2]) !== msg.index) continue;
      let rest = line.slice(m[0].length);
      if (type === 'text') {
        const boxRe = /#\s*\[\s*\d+\s*,\s*\d+\s*\]\s*\*/;
        if (!boxRe.test(rest)) return;
        rest = rest.replace(boxRe, `#[${msg.rows},${msg.cols}]*`);
      }
      const newLine = rewrite(m) + rest;
      if (newLine === line) return;
      return replaceLine(doc, lines, i, newLine).then(success => {
        if (!success) vscode.window.showErrorMessage(`Failed to resize ${type}(${msg.index})`);
      });
    }
  } catch (error) {
    vscode.window.showErrorMessage(`Error resizing element: ${error}`);
  }
}

// Add or remove the #[rows,cols]* box directive on a text line, and set its column so the label stays put.
// Only the column and the directive change; the rest of the content is left as written.
function handleSetTextBox(doc: vscode.TextDocument, msg: TextBoxMessage) {
  try {
    const int = (v: unknown, min: number) => typeof v === 'number' && Number.isInteger(v) && v >= min;
    if (!int(msg?.index, 0) || !int(msg?.col, 1)) return;
    const adding = msg.boxRows != null;
    if (adding && (!int(msg.boxRows, 1) || !int(msg.boxCols, 1))) return;
    const lineRegex = /^(\s*text\s*\(\s*(\d+)\s*\)\s*=\s*\d+\s+)(\d+)(\s+)(.*)$/i;
    const lines = editLines(doc);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const m = line.match(lineRegex);
      if (!m || Number(m[2]) !== msg.index) continue;
      let value = m[5];
      if (adding) {
        if (/#\s*\[\s*\d+\s*,\s*\d+\s*\]\s*\*/.test(value)) return; // already boxed
        const directive = `+" #[${msg.boxRows},${msg.boxCols}]*"`;
        if (value.startsWith('{')) {
          // The } that closes the opening brace (skipping quoted text), not one in a trailing comment
          let close = -1, depth = 0, quoted = false;
          for (let k = 0; k < value.length && close < 0; k++) {
            const c = value[k];
            if (c === '"') quoted = !quoted;
            else if (!quoted && c === '{') depth++;
            else if (!quoted && c === '}' && --depth === 0) close = k;
          }
          if (close < 0) break;
          value = value.slice(0, close) + directive + value.slice(close);
        } else if (value.startsWith('"')) {
          const close = value.indexOf('"', 1);
          if (close < 0) break;
          value = '{' + value.slice(0, close + 1) + directive + '}' + value.slice(close + 1);
        } else {
          break;
        }
      } else {
        // `+" #[r,c]*"` as its own piece, or the directive inside a string
        const before = value;
        value = value.replace(/\s*\+\s*"\s*#\s*\[\s*\d+\s*,\s*\d+\s*\]\s*\*\s*"/, '');
        if (value === before) value = value.replace(/\s*#\s*\[\s*\d+\s*,\s*\d+\s*\]\s*\*/, '');
        if (value === before) return;
      }
      const newLine = m[1] + msg.col + m[4] + value;
      if (newLine === line) return;
      replaceLine(doc, lines, i, newLine).then(success => {
        if (!success) vscode.window.showErrorMessage(`Failed to update the box on text(${msg.index})`);
      });
      return;
    }
    vscode.window.showErrorMessage(`Could not ${adding ? 'add a box to' : 'remove the box from'} text(${msg.index})`);
  } catch (error) {
    vscode.window.showErrorMessage(`Error updating text box: ${error}`);
  }
}

/**
 * Undo/redo from the preview: run VS Code's own undo/redo on the .frm document, so the preview
 * and the text editor share one history, then hand focus back to the preview.
 */
async function runDocumentHistory(doc: vscode.TextDocument, panel: vscode.WebviewPanel, command: 'undo' | 'redo') {
  const key = doc.uri.toString();
  previewHistoryRuns.set(key, (previewHistoryRuns.get(key) ?? 0) + 1);
  try {
    const visible = vscode.window.visibleTextEditors.find(e => e.document.uri.toString() === doc.uri.toString());
    await vscode.window.showTextDocument(doc, { viewColumn: visible?.viewColumn ?? vscode.ViewColumn.One, preserveFocus: false });
    await vscode.commands.executeCommand(command);
  } catch (error) {
    vscode.window.showErrorMessage(`Failed to ${command}: ${error}`);
  } finally {
    panel.reveal(panel.viewColumn, false);
    ignoreCursorMoves(key);
    const left = (previewHistoryRuns.get(key) ?? 1) - 1;
    if (left > 0) previewHistoryRuns.set(key, left); else previewHistoryRuns.delete(key);
  }
}

function handleShowInSource(doc: vscode.TextDocument, panel: vscode.WebviewPanel, msg: ElementRefMessage) {
  try {
    const text = doc.getText();
    const lines = text.split(/\r?\n/);
    const elementType = msg.elementType;
    const elementIndex = msg.elementIndex;

    // Find the line that contains this element
    const elementLineIndex = elementType === 'trigger'
      ? findTriggerStatements(lines).find(t => t.line === msg.line)?.line ?? -1
      : findElement(lines, elementType, elementIndex)?.startLine ?? -1;

    if (elementLineIndex === -1) {
      vscode.window.showWarningMessage(`Could not find ${elementType === 'trigger' ? 'the trigger' : `${elementType}(${elementIndex})`} in source`);
      return;
    }

    // Reveal and select the line in the editor
    const editor = vscode.window.visibleTextEditors.find(e => e.document.uri.toString() === doc.uri.toString());
    if (editor) {
      const line = elementLineIndex;
      const range = new vscode.Range(line, 0, line, lines[line].length);
      editor.selection = new vscode.Selection(range.start, range.end);
      editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
      // Focus the text editor
      vscode.window.showTextDocument(doc, { viewColumn: editor.viewColumn, preserveFocus: false });
      queueCursorSync(panel, doc);
    } else {
      // If editor is not visible, open it
      vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One }).then(editor => {
        const line = elementLineIndex;
        const range = new vscode.Range(line, 0, line, lines[line].length);
        editor.selection = new vscode.Selection(range.start, range.end);
        editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
        queueCursorSync(panel, doc);
      });
    }
  } catch (error) {
    vscode.window.showErrorMessage(`Error showing element in source: ${error}`);
  }
}

/**
 * A list view column header was clicked: select its field(n) line, and the heading's text(n) line,
 * in the text editor. The preview keeps the focus; the editor's cursor ends on the field.
 */
async function handleShowColumnInSource(doc: vscode.TextDocument, msg: { fieldIndex?: unknown }) {
  const index = msg.fieldIndex;
  if (typeof index !== 'number' || !Number.isInteger(index) || index < 0) return;
  const lines = doc.getText().split(/\r?\n/);
  const field = findElement(lines, 'field', index);
  if (!field) return;
  const heading = findElement(lines, 'text', index);
  const whole = (s: { startLine: number; endLine: number }) =>
    new vscode.Selection(s.startLine, 0, s.endLine, lines[s.endLine].length);
  const shown = vscode.window.visibleTextEditors.find(e => e.document.uri.toString() === doc.uri.toString());
  const editor = shown ?? await vscode.window.showTextDocument(doc, { viewColumn: vscode.ViewColumn.One, preserveFocus: true });
  editor.selections = [whole(field), ...(heading ? [whole(heading)] : [])];
  editor.revealRange(editor.selections[0], vscode.TextEditorRevealType.InCenterIfOutsideViewport);
}

function handleEditTrigger(doc: vscode.TextDocument, msg: EditTriggerMessage) {
  try {
    const { line, target, program, flag, createFile, openFile } = msg;
    const text = doc.getText();
    const lines = text.split(/\r?\n/);
    
    if (line < 0 || line >= lines.length) {
      vscode.window.showErrorMessage('Invalid trigger line');
      return;
    }

    // Create the trigger program file if requested
    if (createFile) {
      createTriggerProgramFile(doc, program, openFile || false);
    }
    
    // Replace the trigger line
    const newTriggerLine = `trigger= ${target} ${program} ${flag}`;
    lines[line] = newTriggerLine;
    
    const edit = new vscode.WorkspaceEdit();
    edit.replace(doc.uri, new vscode.Range(0, 0, doc.lineCount, 0), lines.join('\n'));
    vscode.workspace.applyEdit(edit);
  } catch (error) {
    console.error('Error editing trigger:', error);
    vscode.window.showErrorMessage('Failed to edit trigger');
  }
}

function handleDeleteTrigger(doc: vscode.TextDocument, msg: TriggerMessage) {
  try {
    const { target, program, flag } = msg;
    const text = doc.getText();
    const lines = text.split(/\r?\n/);
    
    // Build the expected trigger line pattern (handle variations in whitespace)
    const expectedPattern = new RegExp(
      `^\\s*trigger\\s*=\\s*${target.replace(/\$/g, '\\$')}\\s+${program.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+${flag}\\s*$`,
      'i'
    );
    
    // Find the line that matches this trigger
    let triggerLineIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (expectedPattern.test(lines[i])) {
        triggerLineIndex = i;
        break;
      }
    }
    
    if (triggerLineIndex === -1) {
      vscode.window.showErrorMessage('Could not find trigger line to delete');
      return;
    }
    
    // Remove only the trigger line
    lines.splice(triggerLineIndex, 1);
    
    const edit = new vscode.WorkspaceEdit();
    edit.replace(doc.uri, new vscode.Range(0, 0, doc.lineCount, 0), lines.join('\n'));
    vscode.workspace.applyEdit(edit);
  } catch (error) {
    console.error('Error deleting trigger:', error);
    vscode.window.showErrorMessage('Failed to delete trigger');
  }
}

function handleAddTrigger(doc: vscode.TextDocument, msg: AddTriggerMessage) {
  try {
    const text = doc.getText();
    const fieldIndex = msg.fieldIndex;
    const program = msg.program;
    const createFile = msg.createFile || false;
    const openFile = msg.openFile || false;

    // Create the trigger program file if requested
    if (createFile) {
      createTriggerProgramFile(doc, program, openFile);
    }

    // Format: trigger= <field_index> <program.prg> p
    const triggerLine = `trigger= ${fieldIndex} ${program} p`;

    // Insert after the last trigger, or as a new trigger section at the end
    const newLines = text.split(/\r?\n/);
    insertIntoSection(newLines, Section.Trigger, [triggerLine]);
    const newText = newLines.join('\n');

    // Apply the edit
    const edit = new vscode.WorkspaceEdit();
    const full = new vscode.Range(0, 0, doc.lineCount, 0);
    edit.replace(doc.uri, full, newText);
    vscode.workspace.applyEdit(edit).then(() => {
      vscode.window.showInformationMessage(`Trigger added for field ${fieldIndex}`);
    });
  } catch (error) {
    vscode.window.showErrorMessage(`Error adding trigger: ${error}`);
  }
}

function handleConfirmTabOrder(doc: vscode.TextDocument, msg: { fieldOrder?: number[] }) {
  try {
    const text = doc.getText();
    const fieldOrder: number[] = msg.fieldOrder || [];
    
    if (fieldOrder.length === 0) {
      vscode.window.showWarningMessage('No fields selected for tab order');
      return;
    }
    
    // Find or create tab_order line
    const lines = text.split(/\r?\n/);
    let tabOrderLineIndex = -1;
    for (let i = 0; i < lines.length; i++) {
      if (/^\s*tab_order\s*=/i.test(lines[i])) {
        tabOrderLineIndex = i;
      }
    }
    
    const tabOrderLine = `tab_order= ${fieldOrder.join(' ')}`;
    
    if (tabOrderLineIndex >= 0) {
      // Update existing tab_order line
      lines[tabOrderLineIndex] = tabOrderLine;
    } else {
      insertIntoSection(lines, Section.TabOrder, [tabOrderLine]);
    }
    
    const newText = lines.join('\n');
    const edit = new vscode.WorkspaceEdit();
    const full = new vscode.Range(0, 0, doc.lineCount, 0);
    edit.replace(doc.uri, full, newText);
    vscode.workspace.applyEdit(edit).then(() => {
      vscode.window.showInformationMessage(`Tab order set for ${fieldOrder.length} fields`);
    });
  } catch (error) {
    vscode.window.showErrorMessage(`Error setting tab order: ${error}`);
  }
}

/** Open the file of a trigger's program: the form's custom folder first, then system (see triggerPrograms.ts). */
async function handleOpenTriggerProgram(doc: vscode.TextDocument, msg: { program?: string }) {
  try {
    const name = cleanProgramName(msg.program);
    if (!name) return; // $DUMMY and other $ names have no file
    const roots = programRootsFor(doc);
    const found = findProgram(name, roots);
    if (found) {
      await vscode.window.showTextDocument(await vscode.workspace.openTextDocument(found));
      return;
    }
    const searched = programSearchDirs(roots).map(displayPath).join(', ');
    const choice = await vscode.window.showWarningMessage(
      `Trigger program not found: ${name}. Searched: ${searched || 'no custom or system folder found'}`, 'Create');
    if (choice === 'Create') await createTriggerProgramFile(doc, name, true);
  } catch (error) {
    vscode.window.showErrorMessage(`Error opening trigger program: ${error}`);
  }
}

function updateWebview(panel: vscode.WebviewPanel, doc: vscode.TextDocument) {
  const renderStart = Date.now();
  const text = doc.getText();
  const key = doc.uri.toString();
  const unindexed = unindexedCounts(findUnindexed(text));
  if (gatedDocs.has(key)) {
    if (unindexed.texts + unindexed.buttons > 0) {
      // The gate is its own page; leaving it later needs a full load of the form
      readyPanels.delete(panel);
      // The gate page reports no timing; the form's load is timed when it comes
      pageLoadByPanel.delete(panel);
      panel.webview.html = renderGateHtml(panel.webview, unindexed);
      shownTextByDoc.set(key, text);
      return;
    }
    // Every line has an index now (auto-added or typed): show the form
    gatedDocs.delete(key);
  }
  const model = parseFrm(text);
  recordUsedAssets(key, model);
  // Resolve image URIs against allowed folders
  if (model.images && model.images.length) {
    for (const img of model.images) {
      img.resolvedSrc = resolveImageSrc(panel.webview, img.file);
    }
  }
  for (const bg of model.backgrounds) {
    if (bg.file && !parseColor(bg.file) && !isTif(bg.file)) bg.resolvedSrc = resolveImageSrc(panel.webview, bg.file);
  }
  const initialZoom = zoomByDoc.get(doc.uri.toString()) ?? 1;
  const initialTab = activeTabByDoc.get(doc.uri.toString());
  const initialGridOn = gridOnByDoc.get(doc.uri.toString());
  const availableTriggerPrograms = getAvailableTriggerPrograms();
  const showZoomControls = vscode.workspace.getConfiguration('vertexFrmPreview').get<boolean>('showZoomControls', true);
  const mixedButtons = !mixedButtonsDismissed.has(key) && usesMixedButtons(text);
  const props = readElementProps(editLines(doc));
  const parts = renderPreview(model, { initialZoom, initialActiveTab: initialTab, initialGridOn, availableTriggerPrograms, showZoomControls, unindexed, mixedButtons, props });
  shownTextByDoc.set(doc.uri.toString(), text);
  if (readyPanels.has(panel)) {
    // Patch the loaded page in place: no reload (which flashes), and the styles and script aren't sent again
    panel.webview.postMessage({ command: 'frmUpdate', body: parts.body, items: parts.items, data: parts.data });
  } else {
    // Full load; the new page reports 'frmReady' once it can take in-place updates
    readyPanels.delete(panel);
    const html = renderPreviewPage(panel.webview, mediaRoot(), parts);
    // A panel created just now keeps its creation time as the start; other loads start here
    const pending = pageLoadByPanel.get(panel);
    pageLoadByPanel.set(panel, {
      start: pending?.start ?? renderStart,
      created: pending?.created ?? false,
      renderMs: Date.now() - renderStart,
      file: vscode.workspace.asRelativePath(doc.uri)
    });
    panel.webview.html = html;
  }
}

/** Re-render after typing pauses, skipping changes that leave the displayed text unchanged. */
function scheduleRefresh(panel: vscode.WebviewPanel, doc: vscode.TextDocument) {
  const key = doc.uri.toString();
  const existing = refreshTimerByDoc.get(key);
  if (existing) {
    clearTimeout(existing);
  }
  refreshTimerByDoc.set(key, setTimeout(() => {
    refreshTimerByDoc.delete(key);
    if ((pendingPreviewEdits.get(key) ?? 0) > 0) {
      scheduleRefresh(panel, doc);
      return;
    }
    if (doc.getText() !== shownTextByDoc.get(key)) {
      updateWebview(panel, doc);
    }
    flushCursorSync(panel, doc);
  }, REFRESH_DELAY_MS));
}

// Parser and view-model structures
interface FrmText {
  index?: number; // optional index from text(n)=
  row: number;
  col: number;
  content: string; // optional label in { }
}

interface FrmBox {
  row: number; // start row (top-left)
  col: number; // start col (top-left)
  rows: number; // height in grid rows
  cols: number; // width in grid columns
  // Optional gap on the top horizontal line where the label (text) sits
  // Values are relative to the left edge of the box, measured in grid columns
  gapStart?: number; // starting column offset for the gap (e.g., 2 when text is shifted by 2)
  gapSpan?: number;  // number of columns to skip (approx. label length)
}

interface FrmField {
  index?: number; // optional index from field(n)=
  name: string;
  nameFormat?: { angle?: boolean; quoted?: boolean }; // how the name was formatted: <NAME>, "NAME", <"NAME">, or plain
  type: number; // 1 normal, 4 locked
  typeExpr: string; // raw type expression (e.g., "2048+4+1")
  locked: boolean; // derived from type
  rightAlign: boolean; // 16384 flag
  centerAlign: boolean; // 32768 flag
  shape: FieldShape; // how the window style draws it
  notDrawn?: string; // why Vertex doesn't draw it, if so
  exo: boolean; // 4096 flag: outside the database; a control (not a column) in a list view
  row: number;
  col: number;
  len: number; // column length; whole columns only (10.2 counts as 10, 30|3 as 30)
  values: string[]; // dropdown choices if any
}

type PushKind = 'radio' | 'select' | 'checkbox';
interface FrmPushButton {
  index?: number; // optional index from pushbutton(n)= (also doubles as tab id association)
  row: number;
  col: number;
  label: string;
  kind: PushKind;
  name?: string; // variable name for radio/checkbox
  value?: string; // value spec (e.g., 1 or 1;0)
  action?: 'program' | 'variable';
  program?: string;
  notDrawn?: string; // why Vertex doesn't draw it, if so
  isBottomBar?: boolean; // true if this is a bottom bar button (row = 100)
  bottomBarRow?: number; // position in bottom bar (extracted from second number after 100)
}

interface FrmImage {
  index?: number; // optional index from image(n)=
  row: number; // top-left row
  col: number; // top-left col
  rows: number; // height in grid rows
  cols: number; // width in grid columns
  mode: number; // parsed numeric mode (bitwise OR of flags)
  modeExpr?: string; // raw expression (e.g., "1+2") for future use
  file: string; // file name
  resolvedSrc?: string; // webview-safe URI string if resolved
}

interface FrmPreview {
  index?: number; // optional index from preview(n)=
  row: number; // top-left row
  col: number; // top-left col
  rows: number; // height in grid rows
  cols: number; // width in grid columns
  mode: number; // parsed numeric mode (bitwise OR of flags)
  modeExpr?: string; // raw expression (e.g., "1+2") for future use
  path: string; // file path (e.g., "$DIR_PICTS/wind_zones.vxp")
  field: string; // field name (can be empty)
  portType: string; // PORT_2D, PORT_3D, or PORT_BMP
  portStyle?: string; // optional style (e.g., SIMPLE, WIREFRAME, HIDDEN_LINE, etc.)
}

interface FrmTrigger {
  target: string; // field index number or special like $ONSTART2, $ONEXIT1
  program: string; // program name (e.g., sylomer_edit.prg)
  flag: string; // typically 'p' for program
  line: number; // line number in source for editing
}

interface FrmModel {
  title: string;
  rows: number;
  cols: number;
  portRows?: number; // port_size rows as written in the file (0 = auto)
  portCols?: number; // port_size cols as written in the file (0 = auto)
  winstyle?: string; // vxdbase_winstyle value (e.g., 'VXUI' or 'only')
  revision?: number; // revision value (1 or 2) affects group format
  look: WindowLook; // how the two above make Vertex draw the form
  fonts: { text: FormFont; field: FormFont };
  endRoom: number; // native pixels below the last row, without port_size rows
  optionButtons: OptionButton[][]; // rows of buttons above the form
  strings: Record<string, string>; // the form's own set KEY "text" values
  contentCols: number; // last column with something on it
  chrome: WindowChrome; // menu, status bar and the window's own buttons
  texts: FrmText[];
  fields: FrmField[];
  pushbuttons: FrmPushButton[];
  boxes: FrmBox[];
  images: FrmImage[];
  backgrounds: Array<Background & { resolvedSrc?: string }>; // lowest index first
  previews: FrmPreview[];
  /** page_listview statements; any of them makes this a list view form. */
  listviews: Listview[];
  filterRow?: number; // filter_row= value
  noColumnHeaders: boolean; // group(1) type +1024
  triggers: FrmTrigger[];
  tabOrder?: number[]; // field indexes in tab order sequence
  // Optional tab model
  tabs?: { id: number; label: string }[];
  tabTexts?: Record<number, number[]>; // tab id -> text indexes
  tabFields?: Record<number, number[]>; // tab id -> field indexes
  tabPushButtons?: Record<number, number[]>; // tab id -> pushbutton indexes
  tabImages?: Record<number, number[]>; // tab id -> image indexes
  tabBackgrounds?: Record<number, number[]>; // tab id -> bgimage indexes
  tabPreviews?: Record<number, number[]>; // tab id -> preview indexes
}

function extractProgramFromTail(tail: string): string | undefined {
  const trimmed = tail.trim();
  if (!trimmed) {
    return undefined;
  }
  const match = trimmed.match(/(@[^\s(]+)(\s*\([^)]*\))?/i);
  if (!match) {
    return undefined;
  }
  const head = match[1];
  const args = match[2] ? match[2].replace(/\s+\(/, '(') : '';
  return `${head}${args}`.trim();
}

/** Flatten `\`-continued lines in source for regex-based parsing. */
function joinContinuedLines(src: string): string {
  return src.replace(/\\\s*\r?\n[ \t]*/g, ' ');
}

interface SectionUnit {
  section: Section;
  index?: number;
  kind?: number;
  /** Blank lines, separators and floating comments between the previous unit and this one. */
  gap: string[];
  /** Comment lines directly above the statement, the statement itself, and any unrecognised statements attached below. */
  body: string[];
}

/** Reorder a whole FRM file into section order. Returns the new lines. */
function sortFrmSections(lines: string[]): string[] {
  const src = [...lines];
  const endsWithNewline = src.length > 0 && src[src.length - 1] === '';
  if (endsWithNewline) {
    src.pop();
  }

  const banner = src.slice(0, bannerLength(src));
  const units: SectionUnit[] = [];
  let pending: string[] = []; // blanks/comments since the previous statement

  for (let i = banner.length; i < src.length; i++) {
    const line = src[i];
    if (isBlankLine(line) || isCommentLine(line)) {
      pending.push(line);
      continue;
    }

    // Split pending into gap + comments directly above (no blank or lone `!` in between).
    let split = pending.length;
    while (split > 0 && isCommentLine(pending[split - 1]) && !isSeparatorLine(pending[split - 1])) {
      split--;
    }
    const gap = pending.slice(0, split);
    const leading = pending.slice(split);
    pending = [];

    const end = collectContinuedStatement(src, i).endIndex;
    const statement = src.slice(i, end + 1);
    i = end;

    const cls = classifyStatement(line);
    if (!cls && units.length > 0) {
      // Unrecognised statement: stays attached to the statement above it.
      units[units.length - 1].body.push(...gap, ...leading, ...statement);
      continue;
    }
    units.push({
      section: cls ? cls.section : Section.Header,
      index: cls?.index,
      kind: cls?.kind,
      gap,
      body: [...leading, ...statement],
    });
  }
  const trailing = pending;

  const out: string[] = [...banner];
  const trimSeparators = (block: string[]) => {
    let s = 0;
    while (s < block.length && isSeparatorLine(block[s])) s++;
    let e = block.length;
    while (e > s && isSeparatorLine(block[e - 1])) e--;
    return block.slice(s, e);
  };

  let firstSection = true;
  for (let section = Section.Charset; section <= Section.Trigger; section++) {
    const inSection = units.filter(u => u.section === section);
    if (inSection.length === 0) {
      continue;
    }
    sortSectionUnits(section, inSection);
    if (!firstSection) {
      out.push('');
    }
    firstSection = false;
    inSection.forEach((unit, n) => {
      if (n === 0) {
        // Section boundary: drop separators, keep floating comments.
        const kept = trimSeparators(unit.gap);
        out.push(...kept);
        if (kept.length > 0) out.push('');
      } else {
        out.push(...unit.gap);
      }
      out.push(...unit.body);
    });
  }

  const trailingKept = trimSeparators(trailing);
  if (trailingKept.length > 0) {
    out.push('', ...trailingKept);
  }
  if (endsWithNewline) {
    out.push('');
  }
  return out;
}

/** Sort units inside one section: indexed units by (kind, index); unindexed units keep their slots. */
function sortSectionUnits(section: Section, units: SectionUnit[]): void {
  if (section === Section.Charset || section === Section.Header || section === Section.TabOrder || section === Section.Trigger) {
    return;
  }
  const slots: number[] = [];
  const indexed: SectionUnit[] = [];
  units.forEach((u, n) => {
    if (u.index !== undefined) {
      slots.push(n);
      indexed.push(u);
    }
  });
  const sorted = indexed
    .map((u, order) => ({ u, order }))
    .sort((a, b) => ((a.u.kind ?? 0) - (b.u.kind ?? 0)) || (a.u.index! - b.u.index!) || (a.order - b.order))
    .map(x => x.u);
  slots.forEach((slot, n) => {
    units[slot] = sorted[n];
  });
}

/** Sort without moving elements placed relative to the one before them. */
function sortKeepingPlaces(lines: string[]): string[] {
  return keepRelativePositions(lines, sortFrmSections(absolutePositions(lines)));
}

function sortSectionsCommand() {
  const editor = vscode.window.activeTextEditor;
  if (!editor || !isFrmFile(editor.document)) {
    vscode.window.showWarningMessage('Open a FRM file to sort its sections.');
    return;
  }
  const doc = editor.document;
  const text = doc.getText();
  const eol = doc.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n';
  const newText = sortKeepingPlaces(text.split(/\r?\n/)).join(eol);
  if (newText === text) {
    vscode.window.showInformationMessage('FRM sections are already in order.');
    return;
  }
  const edit = new vscode.WorkspaceEdit();
  edit.replace(doc.uri, new vscode.Range(0, 0, doc.lineCount, 0), newText);
  vscode.workspace.applyEdit(edit);
}

function parseFrm(src: string): FrmModel {
  const text = absolutePositions(src.replace(/\r\n?/g, '\n').split('\n')).join('\n');
  const strings = formStrings(text);
  const normalizeBraceText = (expr: string) => formBraceText(expr, strings);
  const continued = joinContinuedLines(text);
  // header="literal" or header={TITLE or expression}; resolve brace form through translation-aware normalizer
  const headerMatch = text.match(/header\s*=\s*(?:"([^"]*)"|\{([^}]*)\})/i);
  const title = headerMatch
    ? (headerMatch[1] != null ? headerMatch[1] : normalizeBraceText(headerMatch[2].trim()))
    : 'FRM Preview';
  // port_size= rows cols (0 means auto in that direction)
  const portMatch = portSize(text);
  // vxdbase_winstyle= VXUI or only
  const winstyleMatch = text.match(/^\s*vxdbase_winstyle\s*=\s*(\S+)/im);
  const winstyle = winstyleMatch ? winstyleMatch[1].trim() : undefined;
  // revision= 1 or 2 (affects group format and other features)
  const revisionMatch = text.match(/^\s*revision\s*=\s*(\d+)/im);
  const revision = revisionMatch ? Number(revisionMatch[1]) : undefined;
  const look = windowLook(winstyle, revision);
  const fonts = windowFonts(text, look);
  const chrome = windowChrome(text, look, hasPages(text, look));
  const requestedRows = portMatch && chrome.sized ? portMatch.rows : 0;
  const requestedCols = portMatch && chrome.sized ? portMatch.cols : 0;

  const texts: FrmText[] = [];
  const fields: FrmField[] = [];
  const pushbuttons: FrmPushButton[] = [];
  const boxes: FrmBox[] = [];
  const images: FrmImage[] = [];
  const previews: FrmPreview[] = [];
  const triggers: FrmTrigger[] = [];
  const tabs: { id: number; label: string }[] = [];
  const tabTexts: Record<number, number[]> = {};
  const tabFields: Record<number, number[]> = {};
  const tabPushButtons: Record<number, number[]> = {};
  const tabImages: Record<number, number[]> = {};
  const tabPreviews: Record<number, number[]> = {};

  // text= row col {label} OR text= row col "label" OR text(n)= row col ...
  // or a single word: text= row col @NAME@
  const textRegex = /^\s*text\s*(?:\(\s*(\d+)\s*\))?\s*=\s*(\d+)\s+(\d+)(?:[ \t]*(?:"([^"]*)"|\{([^}]*)\})|[ \t]+([^\n]+))?/gim;
  let tm: RegExpExecArray | null;
  while ((tm = textRegex.exec(text))) {
    const idx = tm[1] != null ? Number(tm[1]) : undefined;
    const row = Number(tm[2]);
    const col = Number(tm[3]);
    const raw = tm[4] ?? tm[5]?.trim() ?? bareLabel(tm[6] ?? '') ?? '';
    // If came from braces (tm[4]), support concatenation like {LABEL2+":"} by resolving tokens and concatenating
    let content = (tm[5] != null)
      ? normalizeBraceText(raw)
      : raw; // tm[3] is already the unquoted content
    // Extract any box directives from content and collect boxes
    // An 'only' window has no boxes: it shows the directive as text
    const ex = look === 'only' ? null : extractBoxesFromContent(content, row, col);
    if (ex) {
      content = ex.cleaned;
      if (ex.boxes.length) boxes.push(...ex.boxes);
      // Note: Column adjustment for box text is handled in the box positioning logic,
      // not here to avoid repeated shifts during serialization
    }
    texts.push({ index: idx, row, col, content: content.trimEnd() });
  }

  // pushbutton(n)= ... OR button(n)= ... (treat 'button' as synonym for 'pushbutton')
  // Now handles both regular buttons (row col {label}) and bottom bar buttons (100 rowpos 0 {label})
  const pbRegex = /^\s*(?:pushbutton|button)\s*(?:\(\s*(\d+)\s*\))?\s*=\s*(\d+)[ \t]+(\d+)(?:[ \t]+(\d+))?[ \t]*(?:"([^"]*)"|\{([^}]*)\}|([^\s!"{][^\s]*))?[ \t]*([^\n]*)/gim;
  let pbm: RegExpExecArray | null;
  while ((pbm = pbRegex.exec(text))) {
    const idx = pbm[1] != null ? Number(pbm[1]) : undefined;
    const firstNum = Number(pbm[2]);
    const secondNum = Number(pbm[3]);
    const thirdNum = pbm[4] != null ? Number(pbm[4]) : undefined;
    
    // Detect bottom bar button: if first number is 100 and we have 3 numbers
    let isBottomBar = false;
    let bottomBarRow: number | undefined;
    let row: number;
    let col: number;
    
    if (firstNum === 100 && thirdNum !== undefined) {
      // Bottom bar button: 100 rowpos 0 {label}
      isBottomBar = true;
      bottomBarRow = secondNum;
      row = firstNum; // Store 100 as row for compatibility
      col = thirdNum;
    } else {
      // Regular button: row col {label}
      row = firstNum;
      col = secondNum;
    }
    
    const label = (pbm[6] != null ? normalizeBraceText(pbm[6].trim()) : pbm[5] ?? pbm[7] ?? '').trimEnd();
    const tail = (pbm[8] || '').trim();

    let kind: PushKind = 'select';
    let name: string | undefined;
    let value: string | undefined;
    let action: 'program' | 'variable' | undefined;
    let program: string | undefined;
    const cleanedTail = tail.trim();
    const assignment = parseButtonAssignment(cleanedTail);
    if (assignment) {
      ({ kind, name, value } = assignment);
      action = 'variable';
    } else {
      program = extractProgramFromTail(cleanedTail);
      if (program) action = 'program';
    }
    const notDrawn = buttonNotDrawn(look, { kind, label, name });
    pushbuttons.push({ index: idx, row, col, label, kind, name, value, action, program, notDrawn, isBottomBar, bottomBarRow });
  }

  // field= NAME type row col len ignore ["choices"...] OR field(n)= ...
  // NAME can be: plain (A-Z0-9_$), quoted ("$NAME"), angle-bracketed (<NAME>), or both ("<NAME>")
  // The width may carry decimals (10.2) or a line count (30|3)
  const fieldRegex = /^\s*field\s*(?:\(\s*(\d+)\s*\))?\s*=\s*"?\s*<?([$\w]+)>?\s*"?\s+([\d+]+)\s+(\d+)\s+(\d+)\s+(\d+)(?:\.\d+|\|(\d+))?(?!\S)([^\n]*)/gim;
  // Without a folder to look in, nothing says that a list is missing
  const listFound = (name: string) => {
    if (resolveFieldValues(name).kind !== 'missing') return true;
    const dirs = getFormsDirs();
    return !dirs || !(fs.existsSync(dirs.custom) || fs.existsSync(dirs.system));
  };
  let fm: RegExpExecArray | null;
  while ((fm = fieldRegex.exec(text))) {
    const idx = fm[1] != null ? Number(fm[1]) : undefined;
    const name = (fm[2] || '').trim();
    // Check the original matched text to determine format
    const matchedText = fm[0];
    const afterEquals = matchedText.substring(matchedText.indexOf('=') + 1).trim();
    const hasQuoted = afterEquals.startsWith('"');
    const hasAngle = /<[$\w]+>/.test(afterEquals);
    const nameFormat = (hasAngle || hasQuoted) ? { angle: hasAngle, quoted: hasQuoted } : undefined;
    const typeExprRaw = (fm[3] || '').toString();
    const typeExpr = typeExprRaw.trim();
    const normalizedTypeExpr = typeExpr || '1';
    const typeFlags = normalizedTypeExpr
      .split('+')
      .map(s => Number((s || '').trim()))
      .filter(n => Number.isFinite(n));
    // Vertex adds them up, so 1+2+3 is 6
    const type = typeFlags.reduce((a, b) => a + b, 0);
    const locked = (type & 4) !== 0;
    const rightAlign = typeFlags.includes(16384);
    const centerAlign = typeFlags.includes(32768);
    const row = Number(fm[4]);
    const col = Number(fm[5]);
    const len = Number(fm[6]);
    // From the ignore value on, with the optional choices; a \ at the end goes on with the next line
    let tail = fm[8] ?? '';
    for (let at = fieldRegex.lastIndex; /\\\s*$/.test(tail) && at < text.length;) {
      const end = text.indexOf('\n', at + 1);
      const next = text.slice(at + 1, end < 0 ? text.length : end);
      tail = tail.replace(/\\\s*$/, ' ') + next.trimStart();
      at = end < 0 ? text.length : end;
    }
    const values = Array.from(tail.matchAll(/"([^"]+)"/g)).map(x => x[1]);
    const exo = (type & EXO_FIELD) !== 0;
    const shape = fieldShape(look, { type, values, lines: fm[7] != null ? Number(fm[7]) : undefined, tail }, listFound);
    const notDrawn = fieldNotDrawn(look, type, tail);
    fields.push({ index: idx, name, nameFormat, type, typeExpr: normalizedTypeExpr, locked, rightAlign, centerAlign, shape, notDrawn, exo, row, col, len, values });
  }

  // image(n)= row col rows cols mode "filename"
  const imageRegex = /^\s*image\s*(?:\(\s*(\d+)\s*\))?\s*=\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([^\s\n]+)\s*(?:"([^"]+)"|\{([^}]+)\})?/gim;
  let im: RegExpExecArray | null;
  while ((im = imageRegex.exec(text))) {
    const idx = im[1] != null ? Number(im[1]) : undefined;
    const row = Number(im[2]);
    const col = Number(im[3]);
    const rows = Number(im[4]);
    const cols = Number(im[5]);
    const modeExpr = (im[6] || '').toString().trim();
    const mode = modeExpr
      .split('+')
      .map(s => Number((s || '').trim()))
      .filter(n => Number.isFinite(n))
      .reduce((a, b) => (a | b), 0);
    const raw = ((im[7] ?? im[8] ?? '') as string).trim();
    const file = im[8] != null && /^[$\w]+$/.test(raw) ? strings[raw] ?? raw : raw;
    images.push({ index: idx, row, col, rows, cols, mode, modeExpr, file });
  }

  // preview(n)= row col rows cols mode "path" "field" port_type port_style
  // port_type and port_style can be either quoted or unquoted
  const previewRegex = /^\s*preview\s*(?:\(\s*(\d+)\s*\))?\s*=\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([^\s\n]+)\s*"([^"]*)"\s*"([^"]*)"\s+(?:"([^"]*)"|(\S+))(?:[ \t]+(?:"([^"]*)"|(\S+)))?(?:\s|$)/gim;
  let pm: RegExpExecArray | null;
  while ((pm = previewRegex.exec(text))) {
    const idx = pm[1] != null ? Number(pm[1]) : undefined;
    const row = Number(pm[2]);
    const col = Number(pm[3]);
    const rows = Number(pm[4]);
    const cols = Number(pm[5]);
    const modeExpr = (pm[6] || '').toString().trim();
    const mode = modeExpr
      .split('+')
      .map(s => Number((s || '').trim()))
      .filter(n => Number.isFinite(n))
      .reduce((a, b) => (a | b), 0);
    const path = pm[7].trim();
    const field = pm[8].trim();
    // portType can be quoted (group 9) or unquoted (group 10)
    const portType = (pm[9] ?? pm[10] ?? '').trim();
    // portStyle can be quoted (group 11) or unquoted (group 12)
    const portStyleRaw = (pm[11] ?? pm[12])?.trim();
    const portStyle = portStyleRaw === '""' ? '' : portStyleRaw;
    previews.push({ index: idx, row, col, rows, cols, mode, modeExpr, path, field, portType, portStyle });
  }

  // trigger= target program flag (e.g., trigger= 1 sylomer_edit.prg p)
  // Stays on one line, so a missing flag doesn't take the next line's first word
  const triggerRegex = /^[ \t]*trigger[ \t]*=[ \t]*(\$?[\w]+)[ \t]+([^\s]+)(?:[ \t]+([^\s]*))?/gim;
  let trm: RegExpExecArray | null;
  while ((trm = triggerRegex.exec(text))) {
    const target = trm[1].trim();
    const program = trm[2].trim();
    const flag = (trm[3] ?? '').trim();
    const lineIndex = text.slice(0, trm.index).split('\n').length - 1;
    triggers.push({ target, program, flag, line: lineIndex });
  }

  // tab_order= field1 field2 field3...
  const tabOrderMatch = text.match(/^\s*tab_order\s*=\s*([^\n]*)/im);
  let tabOrder: number[] | undefined;
  if (tabOrderMatch) {
    const fieldIndexes = (tabOrderMatch[1] || '').replace(/[,;]+/g, ' ').trim().split(/\s+/).filter(Boolean).map(Number);
    if (fieldIndexes.length > 0) {
      tabOrder = fieldIndexes;
    }
  }

  // Tabs: page_header(n)= {LABEL} or "LABEL"
  const pageHeaderRegex = /^\s*page_header\s*\(\s*(\d+)\s*\)\s*=\s*(?:"([^"]*)"|\{([^}]*)\})/gim;
  let ph: RegExpExecArray | null;
  while ((ph = pageHeaderRegex.exec(text))) {
    const id = Number(ph[1]);
  const raw = ((ph[2] ?? ph[3] ?? '') as string).trim();
  const label = (ph[3] != null) ? normalizeBraceText(raw) : raw;
    tabs.push({ id, label });
  }

  // opt_text(n)= list of text indexes
  const optTextRegex = /^\s*opt_text\s*\(\s*(\d+)\s*\)\s*=\s*([^\n]*)/gim;
  let ot: RegExpExecArray | null;
  while ((ot = optTextRegex.exec(continued))) {
    const id = Number(ot[1]);
    const list = parseIndexList(ot[2] || '');
    if (!tabTexts[id]) tabTexts[id] = [];
    tabTexts[id].push(...list);
  }

  // opt_field(n)= list of field indexes
  const optFieldRegex = /^\s*opt_field\s*\(\s*(\d+)\s*\)\s*=\s*([^\n]*)/gim;
  let of: RegExpExecArray | null;
  while ((of = optFieldRegex.exec(continued))) {
    const id = Number(of[1]);
    const list = parseIndexList(of[2] || '');
    if (!tabFields[id]) tabFields[id] = [];
    tabFields[id].push(...list);
  }
  // opt_pushbutton(n)= ... OR opt_button(n)= ... (treat 'opt_button' as synonym for 'opt_pushbutton')
  const optPushRegex = /^\s*opt_(?:pushbutton|button)\s*\(\s*(\d+)\s*\)\s*=\s*([^\n]*)/gim;
  let op: RegExpExecArray | null;
  while ((op = optPushRegex.exec(continued))) {
    const id = Number(op[1]);
    const list = parseIndexList(op[2] || '');
    if (!tabPushButtons[id]) tabPushButtons[id] = [];
    tabPushButtons[id].push(...list);
  }

  // opt_image(n)= list of image indexes
  const optImageRegex = /^\s*opt_image\s*\(\s*(\d+)\s*\)\s*=\s*([^\n]*)/gim;
  let oi: RegExpExecArray | null;
  while ((oi = optImageRegex.exec(continued))) {
    const id = Number(oi[1]);
    const list = parseIndexList(oi[2] || '');
    if (!tabImages[id]) tabImages[id] = [];
    tabImages[id].push(...list);
  }

  // opt_bgimage(n)= list of bgimage indexes
  const tabBackgrounds: Record<number, number[]> = {};
  for (const ob of continued.matchAll(/^\s*opt_bgimage\s*\(\s*(\d+)\s*\)\s*=\s*([^\n]*)/gim)) {
    (tabBackgrounds[Number(ob[1])] ??= []).push(...parseIndexList(ob[2]));
  }
  const backgrounds = findBackgrounds(text.split(/\r?\n/)).sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

  // opt_preview(n)= list of preview indexes
  const optPreviewRegex = /^\s*opt_preview\s*\(\s*(\d+)\s*\)\s*=\s*([^\n]*)/gim;
  let opr: RegExpExecArray | null;
  while ((opr = optPreviewRegex.exec(continued))) {
    const id = Number(opr[1]);
    const list = parseIndexList(opr[2] || '');
    if (!tabPreviews[id]) tabPreviews[id] = [];
    tabPreviews[id].push(...list);
  }

  // List view: any page_listview. Non-exo fields are then table columns, and the texts sharing their
  // indexes are column headings; neither is placed on the grid.
  const listviews = look === 'only' ? [] : parseListviews(text);
  const listMode = listviews.length > 0;
  const columnIndexes = new Set(listMode ? fields.filter(f => !f.exo && f.index != null).map(f => f.index!) : []);

  // Determine grid extents (no padding; exact fit). Use 1 as absolute minimum only if empty.
  // Exclude bottom bar buttons (isBottomBar=true) and hidden fields (shown in the side panel)
  const gridFields = fields.filter(f => !isHiddenField(f) && (!listMode || f.exo));
  const gridTexts = texts.filter(t => t.index == null || !columnIndexes.has(t.index));
  const ends: PlacedEnd[] = [
    ...listviews.map(l => ({ row: l.row + Math.max(1, l.rows) - 1, kind: 'table' as const })),
    ...gridTexts.filter(t => t.content || look === 'only').map(t => ({ row: t.row, kind: 'text' as const })),
    ...gridFields.map(f => ({ row: f.row + f.shape.rows - 1, kind: f.shape.dropdown ? 'dropdown' as const : 'field' as const })),
    ...pushbuttons.filter(p => !p.isBottomBar).map(p => ({ row: p.row, kind: p.kind === 'select' ? 'button' as const : 'check' as const })),
    ...boxes.map(b => ({ row: b.row + b.rows, kind: 'box' as const })), // the bottom line is halfway the row after it
    ...[...images, ...previews].map(p => ({ row: p.row + Math.max(1, p.rows) - 1, kind: 'picture' as const }))
  ];
  const contentMaxRow = ends.reduce((max, e) => Math.max(max, e.row), 0);
  // Widths in columns; labels are estimated, as only the page can measure them
  const control = look === 'only' ? { button: 12, check: 18 } : { button: 14, check: 17 };
  const widths: PlacedWidth[] = [
    ...listviews.map(l => ({ col: l.col, cols: Math.max(1, l.cols), kind: 'other' as const })),
    ...gridTexts.map(t => ({ col: t.col, cols: labelWidth(t.content, fonts.text) / 7, kind: 'text' as const })),
    ...gridFields.map(f => ({ col: f.col, cols: Math.max(1, f.len + f.shape.extraCols), kind: f.shape.dropdown ? 'dropdown' as const : 'field' as const })),
    ...pushbuttons.filter(p => !p.isBottomBar).map(p => {
      const kind = p.kind === 'select' ? 'button' as const : 'check' as const;
      return { col: p.col, cols: (labelWidth(p.label, fonts.field) + control[kind]) / 7, kind };
    }),
    ...[...boxes, ...images, ...previews].map(b => ({ col: b.col, cols: Math.max(1, b.cols), kind: 'other' as const }))
  ];
  const contentMaxCol = widths.reduce((max, w) => Math.max(max, w.col + w.cols - 1), 0);
  const maxRow = contentMaxRow > 0 ? contentMaxRow : 1;
  const maxCol = automaticCols(look, widths);

  const rows = requestedRows && requestedRows > 0 ? requestedRows : maxRow;
  const cols = requestedCols && requestedCols > 0 ? requestedCols : maxCol;

  // VXUI: a page that only has opt_ lists is a tab too, named after its place among the tabs
  if (look !== 'only') {
    const named = new Set(tabs.map(t => t.id));
    const listed = [tabTexts, tabFields, tabPushButtons, tabImages, tabPreviews].flatMap(lists => Object.keys(lists).map(Number));
    const unnamed = [...new Set(listed)].filter(id => !named.has(id));
    const order = [...named, ...unnamed].sort((a, b) => a - b);
    for (const id of unnamed) tabs.push({ id, label: `Page ${order.indexOf(id) + 1}` });
  }

  // Normalize: sort tabs by id and de-dup lists
  const uniqueNums = (arr: number[]) => Array.from(new Set(arr.filter(n => Number.isFinite(n))));
  const sortedTabs = tabs.length ? tabs.sort((a, b) => a.id - b.id) : undefined;
  if (sortedTabs) {
    Object.keys(tabTexts).forEach(k => { tabTexts[Number(k)] = uniqueNums(tabTexts[Number(k)]); });
    Object.keys(tabFields).forEach(k => { tabFields[Number(k)] = uniqueNums(tabFields[Number(k)]); });
    Object.keys(tabPushButtons).forEach(k => { tabPushButtons[Number(k)] = uniqueNums(tabPushButtons[Number(k)]); });
    Object.keys(tabImages).forEach(k => { tabImages[Number(k)] = uniqueNums(tabImages[Number(k)]); });
    Object.keys(tabPreviews).forEach(k => { tabPreviews[Number(k)] = uniqueNums(tabPreviews[Number(k)]); });
  }

  return { title, rows, cols, portRows: requestedRows, portCols: requestedCols, winstyle, revision, look, fonts, endRoom: automaticEnd(ends), chrome, strings, contentCols: contentMaxCol, optionButtons: parseOptionButtons(text, look), texts, fields, pushbuttons, boxes, images, backgrounds, previews,
    listviews, filterRow: parseFilterRow(text), noColumnHeaders: hasNoColumnHeaders(text), triggers, tabOrder, tabs: sortedTabs, tabBackgrounds: sortedTabs ? tabBackgrounds : undefined, tabTexts: sortedTabs ? tabTexts : undefined, tabFields: sortedTabs ? tabFields : undefined, tabPushButtons: sortedTabs ? tabPushButtons : undefined, tabImages: sortedTabs ? tabImages : undefined, tabPreviews: sortedTabs ? tabPreviews : undefined };
}

// Vertex's text catalogues in system/programs64, by file name: the values of their VXID keys
const catalogues = new Map<string, Record<string, string>>();
function loadCatalogue(name: string): Record<string, string> {
  let found = catalogues.get(name);
  if (!found) {
    found = {};
    try {
      const wf = getRepoRootFolder();
      if (wf) found = parseUserpromptXml(fs.readFileSync(path.join(wf.uri.fsPath, 'system', 'programs64', name), 'utf8'));
    } catch { /* no such catalogue: the keys are shown */ }
    catalogues.set(name, found);
  }
  return found;
}

// Determine the repo root (parent folder of this extension workspace folder),
// matching the logic used by translations and image lookup.
function getRepoRootFolder(): vscode.WorkspaceFolder | undefined {
  const wf0 = vscode.workspace.workspaceFolders?.[0];
  if (!wf0) return undefined;
  const parts = wf0.uri.fsPath.split(path.sep);
  if (parts.length > 1) parts.pop();
  return { uri: vscode.Uri.file(parts.join(path.sep)), name: wf0.name, index: wf0.index } as vscode.WorkspaceFolder;
}

/** The custom and system folders, which hold forms/images and the folders of $DIR paths. */
function imageBases(): string[] {
  const dirs = getFormsDirs();
  return dirs ? [path.dirname(dirs.custom), path.dirname(dirs.system)] : [];
}

function findImage(fileName: string, bases: string[]): string | undefined {
  return imageCandidates(fileName, bases).find(p => {
    try { return fs.statSync(p).isFile(); } catch { return false; }
  });
}

// Resolve an image file name to a webview-safe URI string: a file in custom/forms/images or
// system/forms/images, a $DIR path in the custom or system folder, or a full path
function resolveImageSrc(webview: vscode.Webview, fileName: string): string | undefined {
  try {
    if (!customImg || !systemImg) return undefined;
    const cacheKey = fileName.toLowerCase();
    let found: string | undefined;
    if (imagePathCache.has(cacheKey)) {
      found = imagePathCache.get(cacheKey);
    } else {
      found = findImage(fileName, imageBases());
      // Only the folders of plain names are watched, so only those can be remembered
      if (!/[\\/]/.test(fileName)) imagePathCache.set(cacheKey, found);
    }
    if (!found) return undefined;
    const file = path.resolve(found).toLowerCase();
    if (!imageBases().some(b => file.startsWith(path.resolve(b).toLowerCase() + path.sep))) return imageDataUri(found);
    const uri = webview.asWebviewUri(vscode.Uri.file(found));
    return uri.toString();
  } catch {
    return undefined;
  }
}

/** A file outside the folders the page may read, as a data URI. */
function imageDataUri(file: string): string | undefined {
  const type = path.extname(file).slice(1).toLowerCase();
  if (!IMAGE_FILE.test(file) || fs.statSync(file).size > 10 * 1024 * 1024) return undefined;
  return `data:image/${type === 'jpg' ? 'jpeg' : type};base64,${fs.readFileSync(file).toString('base64')}`;
}

const IMAGE_FILE = /\.(bmp|jpe?g|tiff?|gif|png)$/i;

/** The image files forms can use, by name. A file in both folders is listed once, as custom: that is the one used. */
function listImages(webview: vscode.Webview): { name: string; custom: boolean; src: string }[] {
  const found = new Map<string, { name: string; custom: boolean; src: string }>();
  for (const [dir, custom] of [[customImg, true], [systemImg, false]] as const) {
    if (!dir) continue;
    try {
      for (const entry of fs.readdirSync(dir.fsPath, { withFileTypes: true })) {
        const id = entry.name.toLowerCase();
        if (entry.isDirectory() || !IMAGE_FILE.test(entry.name) || found.has(id)) continue;
        found.set(id, { name: entry.name, custom, src: webview.asWebviewUri(vscode.Uri.joinPath(dir, entry.name)).toString() });
      }
    } catch { /* the folder doesn't exist */ }
  }
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

// ---------------------------------------------------------------------------
// The preview's toolbox
// ---------------------------------------------------------------------------

const TOOLBOX_KEY = 'vertexFrmPreview.toolbox';

/** How the toolbox is shown, in every preview. x and y are the distances from the panel edges named by fromRight and fromBottom. */
interface ToolboxState {
  hidden: boolean;
  horizontal: boolean;
  fromRight: boolean;
  fromBottom: boolean;
  x: number;
  y: number;
  /** When it was last changed, so a page can tell whether it knows better. */
  at: number;
}

function toolboxState(value: unknown): ToolboxState | undefined {
  const v = value as Partial<ToolboxState> | undefined;
  if (!v || ![v.x, v.y, v.at].every(n => typeof n === 'number' && Number.isFinite(n))) return undefined;
  return {
    hidden: !!v.hidden, horizontal: !!v.horizontal, fromRight: !!v.fromRight, fromBottom: !!v.fromBottom,
    x: Number(v.x), y: Number(v.y), at: Number(v.at)
  };
}

function savedToolbox(): ToolboxState {
  return toolboxState(globalState?.get(TOOLBOX_KEY)) ??
    { hidden: false, horizontal: false, fromRight: true, fromBottom: false, x: 24, y: 56, at: 0 };
}

const TOOLS: { tool: string; label: string; key: string; hint: string; icon: string }[] = [
  { tool: 'text', label: 'Text', key: 'T', hint: 'click a cell', icon: '<path d="M3 4V3h10v1M8 3v10M6 13h4"/>' },
  { tool: 'field', label: 'Field', key: 'F', hint: 'click a cell or drag its width', icon: '<rect x="1.5" y="4.5" width="13" height="7"/><path d="M4 6.5v3"/>' },
  { tool: 'button', label: 'Button', key: 'B', hint: 'click a cell', icon: '<rect x="1.5" y="4" width="13" height="8" rx="2.5"/><path d="M5 8h6"/>' },
  { tool: 'checkbox', label: 'Checkbox', key: 'C', hint: 'click a cell', icon: '<rect x="2.5" y="2.5" width="11" height="11" rx="1"/><path d="M5 8l2.2 2.4L11 5.6"/>' },
  { tool: 'radio', label: 'Radio button', key: 'R', hint: 'click a cell', icon: '<circle cx="8" cy="8" r="5.5"/><circle cx="8" cy="8" r="2" fill="currentColor"/>' },
  { tool: 'preview', label: 'Preview', key: 'P', hint: 'click a cell or drag its size', icon: '<rect x="1.5" y="2.5" width="13" height="11"/><path d="M1.5 5.5h13M8 7.5l3 1.5v2L8 12.2 5 11V9zM5 9l3 1.3L11 9M8 10.3v1.9"/>' },
  { tool: 'image', label: 'Image', key: 'I', hint: 'click a cell or drag its size', icon: '<rect x="1.5" y="2.5" width="13" height="11"/><circle cx="5.2" cy="6" r="1.2"/><path d="M2 12l3.8-3.6 2.4 2.2L11 7.4l3.2 3.6"/>' },
];

function toolboxIcon(content: string): string {
  return `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${content}</svg>`;
}

function renderToolbox(): string {
  const tools = TOOLS.map(t => {
    const title = `${t.label} (${t.key}): drag onto the form, or click and then ${t.hint}. Double-click to add several.`;
    return `<button type="button" class="toolbox-tool" id="tool-${t.tool}" data-tool="${t.tool}" title="${title}" aria-label="${title}" aria-pressed="false">${toolboxIcon(t.icon)}<span class="toolbox-key" aria-hidden="true">${t.key}</span></button>`;
  }).join('');
  return `
    <div id="toolbox" class="toolbox hidden" role="toolbar" aria-label="Toolbox">
      <div class="toolbox-header" title="Drag to move the toolbox">
        <span class="toolbox-grip" aria-hidden="true"></span>
        <button type="button" class="toolbox-ctrl" id="toolboxFlip" title="Flip between vertical and horizontal" aria-label="Flip between vertical and horizontal">${toolboxIcon('<path d="M2.5 9.5v-5a2 2 0 0 1 2-2h5M7.5.8L9.5 2.5 7.5 4.2M13.5 6.5v5a2 2 0 0 1-2 2h-5M8.5 15.2l-2-1.7 2-1.7"/>')}</button>
        <button type="button" class="toolbox-ctrl" id="toolboxHide" title="Hide toolbox" aria-label="Hide toolbox">${toolboxIcon('<path d="M3.5 8h9"/>')}</button>
      </div>
      <div class="toolbox-tools">${tools}</div>
    </div>
    <button type="button" id="toolboxShow" class="toolbox-show hidden" title="Show toolbox" aria-label="Show toolbox">${toolboxIcon('<path d="M1.5 5.5h13v8h-13zM5.5 5.5V4a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 10.5 4v1.5M1.5 9h4.2M10.3 9h4.2M5.7 8h1.6v2H5.7zM8.7 8h1.6v2H8.7zM7.3 9h1.4"/>')}</button>`;
}

// ---------------------------------------------------------------------------
// Field values: dropdown entries written as "path:<name>" refer to a values
// file. The preview expands them; the .frm text is never changed.
// ---------------------------------------------------------------------------

const FIELD_VALUES_PREFIX = 'path:';

/** One dropdown option as shown in the preview. */
interface DropdownOption {
  label: string; // text shown in the dropdown
  title?: string; // tooltip (real value, or why the option is a placeholder)
  kind?: 'missing' | 'database'; // set for placeholder options
}

type FieldValuesResolution =
  | { kind: 'values'; name: string; file: string; options: DropdownOption[] }
  | { kind: 'database'; name: string; file: string }
  | { kind: 'missing'; name: string };

/** The custom and system forms folders: <custom>/forms, then <root>/system/forms. */
function getFormsDirs(): { custom: string; system: string } | undefined {
  const repoRoot = getRepoRootFolder();
  if (!repoRoot) return undefined;
  const custom = vscode.workspace.workspaceFolders?.find(wf => wf.name.toLowerCase().startsWith('custom'));
  return {
    custom: custom ? path.join(custom.uri.fsPath, 'forms') : path.join(repoRoot.uri.fsPath, 'custom', 'forms'),
    system: path.join(repoRoot.uri.fsPath, 'system', 'forms')
  };
}

/** Find a file in dir whose name matches name ignoring case. */
function findFileIgnoreCase(dir: string, name: string): string | undefined {
  try {
    const wanted = name.toLowerCase();
    const hit = fs.readdirSync(dir, { withFileTypes: true }).find(e => e.isFile() && e.name.toLowerCase() === wanted);
    return hit ? path.join(dir, hit.name) : undefined;
  } catch {
    return undefined;
  }
}

/** Split "Description [realvalue]*" into its shown text and real value. */
function parseDropdownValue(raw: string): DropdownOption {
  const m = raw.match(/^(.*?)\s*\[([^\]]*)\]\*\s*$/);
  return m ? { label: m[1], title: m[2] } : { label: raw };
}

/** The values file for name, read from disk only the first time (until a watcher clears it). */
function resolveFieldValues(name: string): FieldValuesResolution {
  const cacheKey = name.toLowerCase();
  let r = fieldValuesCache.get(cacheKey);
  if (!r) {
    r = readFieldValues(name);
    fieldValuesCache.set(cacheKey, r);
  }
  return r;
}

/** Look up and read the values file for name: custom before system, fieldvalues/ before forms/. */
function readFieldValues(name: string): FieldValuesResolution {
  const dirs = getFormsDirs();
  if (!dirs) return { kind: 'missing', name };
  const searchDirs = [
    path.join(dirs.custom, 'fieldvalues'),
    dirs.custom,
    path.join(dirs.system, 'fieldvalues'),
    dirs.system
  ];
  for (const dir of searchDirs) {
    const file = findFileIgnoreCase(dir, name);
    if (!file) continue;
    let text: string;
    try {
      text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
    } catch {
      continue;
    }
    const lines = text.split(/\r?\n/);
    // Format files (#SETUP# / #FORMAT#) describe a list Vertex builds from a database at runtime
    if (lines.some(l => /^#(SETUP|FORMAT|HEADERFORMAT)#/i.test(l.trim()))) {
      return { kind: 'database', name, file };
    }
    const options = lines
      .map(l => l.trimEnd())
      .filter(l => l.trim() !== '' && !l.trimStart().startsWith('!') && !/^\s*charset\s*=/i.test(l))
      .map(parseDropdownValue);
    return { kind: 'values', name, file, options };
  }
  return { kind: 'missing', name };
}

/** The name in a "path:<name>" value, or undefined for a literal value. */
function fieldValuesName(value: string): string | undefined {
  const v = value.trim();
  return v.toLowerCase().startsWith(FIELD_VALUES_PREFIX) ? v.slice(FIELD_VALUES_PREFIX.length).trim() : undefined;
}

/** A path relative to the repo root, with forward slashes, for display. */
function displayPath(file: string): string {
  const repoRoot = getRepoRootFolder();
  const rel = repoRoot ? path.relative(repoRoot.uri.fsPath, file) : file;
  return rel.split(path.sep).join('/');
}

/** Turn a field's raw values into dropdown options, expanding each "path:<name>" where it sits. */
function expandDropdownValues(values: string[]): DropdownOption[] {
  const out: DropdownOption[] = [];
  for (const v of values) {
    const name = fieldValuesName(v);
    if (name === undefined) {
      out.push(parseDropdownValue(v));
      continue;
    }
    const r = resolveFieldValues(name);
    if (r.kind === 'values') {
      out.push(...r.options);
    } else if (r.kind === 'database') {
      out.push({ label: `‹database list: ${name}›`, title: `Values are built from the database at runtime (${displayPath(r.file)})`, kind: 'database' });
    } else {
      out.push({ label: v, title: 'fieldvalues file not found', kind: 'missing' });
    }
  }
  return out;
}

/** Short description of each "path:<name>" for the field dialog's hint. */
function describeFieldValues(names: string[]): string[] {
  return names.map(name => {
    const r = resolveFieldValues(name);
    const ref = `${FIELD_VALUES_PREFIX}${name}`;
    if (r.kind === 'values') return `${ref} → ${r.options.length} value${r.options.length === 1 ? '' : 's'} from ${displayPath(r.file)}`;
    if (r.kind === 'database') return `${ref} → database list (${displayPath(r.file)})`;
    return `${ref} → fieldvalues file not found`;
  });
}

/** Trigger program names, scanned from disk only the first time (until a watcher clears it). */
function getAvailableTriggerPrograms(): string[] {
  if (!triggerProgramsCache) triggerProgramsCache = scanTriggerPrograms();
  return triggerProgramsCache;
}

/** The workspace folders whose name starts with "custom". */
function workspaceCustomDirs(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).filter(f => f.name.toLowerCase().startsWith('custom')).map(f => f.uri.fsPath);
}

/** The workspace folders named "system". */
function workspaceSystemDirs(): string[] {
  return (vscode.workspace.workspaceFolders ?? []).filter(f => f.name.toLowerCase() === 'system').map(f => f.uri.fsPath);
}

/** The roots a form's trigger programs are looked up in: its own custom folder, then system. */
function programRootsFor(doc: vscode.TextDocument): string[] {
  return programRootsForForm(doc.uri.fsPath, workspaceCustomDirs(), workspaceSystemDirs());
}

/** The folders the trigger dialog lists programs from: macros/triggers, macros and sysprogs of every custom* and system workspace folder. */
function getTriggerDirs(): string[] {
  return programSearchDirs([...workspaceCustomDirs(), ...workspaceSystemDirs()]);
}

// ---------------------------------------------------------------------------
// Disk lookup caches. Rendering reads values files, image paths and the trigger
// list from these instead of the disk. Shared, non-recursive watchers on the
// folders they come from clear the affected entries and refresh only the
// previews that use them, so saving an .frm file or other changes under
// forms/ no longer re-render every preview.
// ---------------------------------------------------------------------------

/** "path:<name>" resolutions by lower-case name. */
const fieldValuesCache = new Map<string, FieldValuesResolution>();
/** Found image path (undefined when missing) by lower-case file name. */
const imagePathCache = new Map<string, string | undefined>();
/** Trigger program names; undefined until scanned. */
let triggerProgramsCache: string[] | undefined;
/** Lower-case values file names and image names each preview's last render used, by document. */
const usedAssetsByDoc = new Map<string, { fieldValues: Set<string>; images: Set<string> }>();
let assetWatchers: vscode.Disposable[] = [];
const assetRefreshKeys = new Set<string>();
let assetRefreshTimer: ReturnType<typeof setTimeout> | undefined;

function clearAssetCaches(): void {
  fieldValuesCache.clear();
  imagePathCache.clear();
  triggerProgramsCache = undefined;
}

/** Remember which values files and images a preview shows, so only changes to those refresh it. */
function recordUsedAssets(key: string, model: FrmModel): void {
  const fieldValues = new Set<string>();
  for (const f of model.fields) {
    for (const v of f.values) {
      const name = fieldValuesName(v);
      if (name !== undefined) fieldValues.add(name.toLowerCase());
    }
  }
  const images = new Set([...model.images, ...model.backgrounds].map(img => (img.file ?? '').toLowerCase()));
  usedAssetsByDoc.set(key, { fieldValues, images });
}

/** Re-render the previews matching pick once file events settle. */
function queueAssetRefresh(pick: (used: { fieldValues: Set<string>; images: Set<string> }) => boolean): void {
  for (const [key, used] of usedAssetsByDoc) {
    if (pick(used)) assetRefreshKeys.add(key);
  }
  if (!assetRefreshKeys.size) return;
  if (assetRefreshTimer) clearTimeout(assetRefreshTimer);
  assetRefreshTimer = setTimeout(() => {
    assetRefreshTimer = undefined;
    const keys = [...assetRefreshKeys];
    assetRefreshKeys.clear();
    for (const key of keys) {
      const panel = panelByDoc.get(key);
      const doc = vscode.workspace.textDocuments.find(d => d.uri.toString() === key);
      if (panel && doc) updateWebview(panel, doc);
    }
  }, REFRESH_DELAY_MS);
}

/** Watch the files previews read, once for all previews. Each watcher covers one folder, not its subfolders. */
function startAssetWatchers(): void {
  if (assetWatchers.length) return;
  const watch = (dir: string, onEvent: (uri: vscode.Uri) => void, contentChanges: boolean) => {
    const w = vscode.workspace.createFileSystemWatcher(
      new vscode.RelativePattern(vscode.Uri.file(dir), '*'), false, !contentChanges, false);
    w.onDidCreate(onEvent);
    w.onDidDelete(onEvent);
    if (contentChanges) w.onDidChange(onEvent);
    assetWatchers.push(w);
  };
  const baseName = (uri: vscode.Uri) => path.basename(uri.fsPath).toLowerCase();

  const formsDirs = getFormsDirs();
  if (formsDirs) {
    for (const forms of [formsDirs.custom, formsDirs.system]) {
      // Values files sit in forms/fieldvalues/ or forms/ itself
      const onValuesFile = (uri: vscode.Uri) => {
        const name = baseName(uri);
        if (name === 'fieldvalues' || name === 'images') {
          // A whole folder appeared or went away: forget everything it could hold and watch it anew
          clearAssetCaches();
          queueAssetRefresh(() => true);
          setTimeout(restartAssetWatchers, 0);
          return;
        }
        if (!fieldValuesCache.delete(name)) return;
        queueAssetRefresh(used => used.fieldValues.has(name));
      };
      watch(forms, onValuesFile, true);
      watch(path.join(forms, 'fieldvalues'), onValuesFile, true);
      // Only whether an image exists is cached; its URL stays the same when its content changes
      watch(path.join(forms, 'images'), uri => {
        const name = baseName(uri);
        imagePathCache.delete(name);
        queueAssetRefresh(used => used.images.has(name));
      }, false);
    }
  }

  for (const dir of getTriggerDirs()) {
    watch(dir, uri => {
      if (!baseName(uri).endsWith('.prg')) return;
      triggerProgramsCache = undefined;
      queueAssetRefresh(() => true); // every page lists the trigger programs
    }, false);
  }
}

/** Stop watching (no previews left, or the extension is shutting down) and drop queued refreshes. */
function stopAssetWatchers(): void {
  assetWatchers.forEach(w => w.dispose());
  assetWatchers = [];
  if (assetRefreshTimer) clearTimeout(assetRefreshTimer);
  assetRefreshTimer = undefined;
  assetRefreshKeys.clear();
}

/** Watch the folders anew (one was created or removed, or the workspace folders changed); queued refreshes still run. */
function restartAssetWatchers(): void {
  assetWatchers.forEach(w => w.dispose());
  assetWatchers = [];
  if (panelByDoc.size > 0) startAssetWatchers();
}

/** The .prg programs the trigger dialog offers (other names can be typed in). */
function scanTriggerPrograms(): string[] {
  try {
    return listPrograms([...workspaceCustomDirs(), ...workspaceSystemDirs()]);
  } catch (error) {
    console.error('Error scanning trigger programs:', error);
    return [];
  }
}

/**
 * Create a stub program at <form's custom folder>/macros/triggers/<name>, keeping a subpath
 * and the name as given (no extension is added; arguments are dropped).
 */
async function createTriggerProgramFile(doc: vscode.TextDocument, programName: string, openAfterCreate: boolean = false): Promise<boolean> {
  try {
    const customRoot = customFolderOf(doc.uri.fsPath) ?? workspaceCustomDirs()[0];
    if (!customRoot) {
      vscode.window.showErrorMessage('No custom folder found to create the trigger program in');
      return false;
    }
    const filePath = newProgramPath(customRoot, programName);
    if (!filePath) {
      vscode.window.showErrorMessage(`Can't create a trigger program named ${programName}`);
      return false;
    }
    programName = path.basename(filePath);
    const triggersPath = path.join(customRoot, ...PROGRAM_SUBDIRS[0]);

    // Check if file already exists
    if (fs.existsSync(filePath)) {
      const choice = await vscode.window.showWarningMessage(
        `File ${programName} already exists. Do you want to open it?`,
        'Open', 'Cancel'
      );
      if (choice === 'Open' && openAfterCreate) {
        const doc = await vscode.workspace.openTextDocument(filePath);
        await vscode.window.showTextDocument(doc);
      }
      return true;
    }
    
    // Ensure the triggers directory (and a subpath's folders) exist
    const madeTriggersDir = !fs.existsSync(triggersPath);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    
    // Generate stub content with current date
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    
    const stubContent = `!***********************************************************************
! Stub autocreated by VxFormEditor - Emil TTM ${year}-${month}-${day}
!
!***********************************************************************
`;
    
    // Write the file
    fs.writeFileSync(filePath, stubContent, 'utf8');
    // List the new program right away instead of waiting for the folder watcher (which can't see a folder made just now)
    triggerProgramsCache = undefined;
    if (madeTriggersDir && assetWatchers.length) restartAssetWatchers();

    vscode.window.showInformationMessage(`Created trigger program: ${programName}`);
    
    // Open the file if requested
    if (openAfterCreate) {
      const doc = await vscode.workspace.openTextDocument(filePath);
      await vscode.window.showTextDocument(doc);
    }
    
    return true;
  } catch (error) {
    vscode.window.showErrorMessage(`Error creating trigger program: ${error}`);
    return false;
  }
}

function parseUserpromptXml(xml: string): Record<string, string> {
  const map: Record<string, string> = {};
  const re = /<VXID\b([^>]*)\/>/gim;
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const attrs = m[1] || '';
    const k = /\bkey\s*=\s*"([^"]*)"/i.exec(attrs)?.[1];
    const v = /\bvalue\s*=\s*"([^"]*)"/i.exec(attrs)?.[1];
    if (k && typeof v === 'string') {
      map[k.trim()] = v;
    }
  }
  return map;
}

/** What a {brace} text shows: the form's own strings, then Vertex's catalogues (TIP~ keys have their own). */
function formBraceText(expr: string, strings: Record<string, string>): string {
  return braceText(expr, key => {
    if (Object.prototype.hasOwnProperty.call(strings, key)) return strings[key];
    const tip = key.match(/^TIP~(.+)$/i);
    const catalogue = tip ? loadCatalogue('tip.gen1.xml') : loadCatalogue('userprompt1.xml');
    const names = tip ? [tip[1], tip[1].replace(/_(\d+)$/, ' $1')] : [key];
    const name = names.find(n => Object.prototype.hasOwnProperty.call(catalogue, n));
    return name === undefined ? undefined : catalogue[name];
  });
}

// Boxed text is drawn this many columns right of the box's corner. Preview only: the file keeps the
// original column, and the page subtracts it again when turning a drop position into a column.
const BOX_LABEL_OFFSET = 2;

/** A label's markup: Vertex keeps every space in it. */
function labelHtml(label: string): string {
  return escapeHtml(label).replace(/^ +| {2,}/g, spaces => '\u00a0'.repeat(spaces.length));
}

/** The label's native width, for the page to space its letters by (fitLabelSpacing). Only known exactly for 'sans'. */
function labelWidthAttr(label: string, font: FormFont): string {
  return label && font === 'sans' ? ` data-label-width="${labelWidth(label, font)}"` : '';
}

// Parse and remove any box directives from concatenated text content.
// Format: #[rows,columns]*. With 0 rows it is a horizontal line, with 0 columns a vertical one.
function extractBoxesFromContent(content: string, startRow: number, startCol: number): { cleaned: string; boxes: FrmBox[] } | null {
  const re = /#\s*\[\s*(\d+)\s*,\s*(\d+)\s*\]\s*\*/g;
  let m: RegExpExecArray | null;
  let any = false;
  const found: FrmBox[] = [];
  // Compute a cleaned version to measure visible label length
  const cleanedPreview = content.replace(re, '').trimEnd();
  const labelLen = (cleanedPreview.trim()).length; // approx. character span of label
  // Box positioning: text will be positioned normally, box draws around it
  while ((m = re.exec(content))) {
    const rows = Number(m[1]);
    const cols = Number(m[2]);
    if (rows > 0 || cols > 0) {
      // Create box at the same position as the text, with gap for the label
      // Label is drawn BOX_LABEL_OFFSET columns in from the corner; the gap gets 1 column of padding each side
      const gap = labelLen ? { gapStart: BOX_LABEL_OFFSET, gapSpan: labelLen + 2 } : {};
      found.push({ row: startRow, col: startCol, rows, cols, ...gap });
      any = true;
    }
  }
  if (!any) return null;
  // Remove the directives from the visible text
  const cleaned = cleanedPreview;
  return { cleaned, boxes: found };
}

/** Values the page script reads (media/preview.js); everything else it needs is in the markup. */
interface PreviewData {
  tabOrder: number[];
  initialZoom: number;
  initialGridOn: boolean;
  initialActiveTab: number | null;
  tabs: { id: number; label: string }[];
  tabTexts: Record<number, number[]>;
  tabFields: Record<number, number[]>;
  tabPushButtons: Record<number, number[]>;
  tabImages: Record<number, number[]>;
  tabBackgrounds: Record<number, number[]>;
  tabPreviews: Record<number, number[]>;
  rows: number;
  cols: number;
  portRows: number;
  portCols: number;
  boxOffset: number;
  toolbox: ToolboxState;
  /** Every element's properties for the Properties panel, by type:index. */
  props: Record<string, ElementProps>;
  propDefs: Record<string, PropDef[]>;
  fieldNames: string[];
  /** What the trigger dialogs offer; the page adds them when a dialog opens. */
  triggerPrograms: string[];
}

interface PreviewOptions {
  initialZoom: number;
  initialActiveTab?: number;
  initialGridOn?: boolean;
  availableTriggerPrograms: string[];
  showZoomControls: boolean;
  unindexed: { texts: number; buttons: number };
  /** Show the banner offering to convert pushbuttons to buttons. */
  mixedButtons: boolean;
  props: Record<string, ElementProps>;
}

/** Stands for the grid's items in PreviewParts.body; media/preview.js looks for the same element. */
const ITEMS_PLACEHOLDER = '<frm-items></frm-items>';

/** One render of the form: the page body's markup and the data its script runs with. */
interface PreviewParts {
  /** The page body, with ITEMS_PLACEHOLDER where the items go. */
  body: string;
  /** Everything placed on the grid, one root element each: an update builds only the ones that changed. */
  items: string[];
  data: PreviewData;
}

/**
 * The list view tables. A table holds every column any of its tabs shows; data-listview-order says
 * which columns each tab shows, in what order ('all' when the form has no tabs), and the page applies it.
 */
function renderListviews(model: FrmModel): string[] {
  const tabIds = (model.tabs ?? []).map(t => t.id);
  const showHeader = !model.noColumnHeaders;
  const showFilter = model.filterRow !== 0;
  const headingOf = (f: FrmField) => f.index != null ? model.texts.find(t => t.index === f.index) : undefined;
  return [...listviewTabs(model.listviews, tabIds)].map(([page, on]) => {
    const lv = model.listviews.find(l => l.page === page)!;
    const order: Record<string, number[]> = {};
    if (on === 'all') order.all = columnOrder(model.fields);
    else for (const id of on) order[id] = columnOrder(model.fields, model.tabFields, id);
    const positions = [...new Set(Object.values(order).flat())];
    const cells = (head: string, required = false) =>
      `<div class="lv-head${showHeader ? '' : ' lv-head-hidden'}">${head}</div>${showHeader && showFilter ? '<div class="lv-filter"></div>' : ''}<div class="lv-current${required ? ' lv-required' : ''}"></div>`;
    const columns = positions.map(pos => {
      const f = model.fields[pos];
      const heading = headingOf(f);
      const label = heading
        ? escapeHtml(heading.content || '')
        : `<span class="lv-noheading">${escapeHtml(f.name)}</span>`;
      // Width 0 is automatic: the heading's width, as there is no data to measure
      const width = f.len > 0 ? ` style="width: calc(${f.len} * (var(--col-w) + var(--col-gap)));"` : '';
      const tip = `${f.index != null ? `field(${f.index}) ` : ''}${f.name}${heading ? `, heading text(${heading.index})` : ', no heading text'}`;
      return `<div class="lv-col${f.len > 0 ? '' : ' lv-auto'}" data-col-pos="${pos}"${f.index != null ? ` data-col-field="${f.index}"` : ''} title="${escapeAttr(tip)}"${width}>${cells(label, (f.type & 8) !== 0)}</div>`;
    }).join('');
    const spanR = Math.max(1, lv.rows);
    const spanC = Math.max(1, lv.cols);
    const tabs = on === 'all' ? 'all' : on.join(' ');
    return `<div class="listview draggable" data-listview-idx="${page}" draggable="true" data-type="listview" data-row="${lv.row}" data-col="${lv.col}" data-listview-rows="${lv.rows}" data-listview-cols="${lv.cols}" data-listview-mode="${escapeAttr(lv.modeExpr)}" data-listview-tabs="${tabs}" data-listview-order="${escapeAttr(JSON.stringify(order))}" title="page_listview(${page})" style="grid-row:${lv.row} / span ${spanR}; grid-column:${lv.col} / span ${spanC};">
      <div class="insertion-point" title="Insertion Point"></div>
      <div class="delete-button" title="Delete">×</div>
      <div class="lv-table${!showHeader ? ' no-head' : showFilter ? '' : ' no-filter'}">
        <div class="lv-status">${cells('')}</div>
        <div class="lv-cols">${columns}</div>
      </div>
      <div class="lv-hscroll hidden"><div class="lv-thumb"></div></div>
      ${elementResizeHandles(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'])}
    </div>`;
  });
}

/**
 * Render the form. The styles and script are static files (media/preview.css, media/preview.js),
 * so a refresh only sends this body and data; the page patches its body to match.
 */
function renderPreview(model: FrmModel, opts: PreviewOptions): PreviewParts {
  const { initialZoom, initialActiveTab, initialGridOn, availableTriggerPrograms, showZoomControls, unindexed, mixedButtons } = opts;
  const unindexedMsg = unindexed.texts + unindexed.buttons > 0 ? unindexedMessage(unindexed) : null;

  // List view: non-exo fields are table columns and the texts sharing their indexes are the headings
  const listMode = model.listviews.length > 0;
  const isColumn = (f: FrmField) => listMode && !f.exo;
  const columnIndexes = new Set(model.fields.filter(f => isColumn(f) && f.index != null).map(f => f.index!));
  const isHeading = (t: FrmText) => t.index != null && columnIndexes.has(t.index);

  const texts = model.texts.filter(t => !isHeading(t)).map(t => {
    // Initial guess; the page measures the rendered text and tightens it (fitTextSpans)
    const span = Math.max(1, t.content?.length ?? 1);
    const dataIdx = t.index != null ? ` data-text-idx="${t.index}"` : ' data-unindexed="1"';
    // Find associated box for this text element to store box dimensions
    const associatedBox = model.boxes.find(b => b.row === t.row && b.col === t.col);
    const boxData = associatedBox ? ` data-box-rows="${associatedBox.rows}" data-box-cols="${associatedBox.cols}" data-col-offset="${BOX_LABEL_OFFSET}"` : '';
    const drawCol = Math.max(1, t.col + (associatedBox ? BOX_LABEL_OFFSET : 0));
    // Spaces in front move the label: a whole column each in an 'only' window, else their own width
    const label = model.look === 'only' ? t.content.trimStart() : t.content;
    const indent = t.content.length - label.length;
    return `<div class="text draggable"${dataIdx}${boxData}${labelWidthAttr(label, model.fonts.text)} draggable="true" data-type="text" data-row="${t.row}" data-col="${t.col}" style="grid-row:${t.row}; grid-column:${drawCol} / span ${span};${indent ? ` padding-left:calc(${indent} * var(--col-w));` : ''}">
      <div class="insertion-point" title="Insertion Point"></div>
      <div class="delete-button" title="Delete">×</div>
      ${labelHtml(label)}
    </div>`;
  });

  const boxes = (model.boxes || []).map(b => {
    const rspan = Math.max(1, b.rows + 1);
    const cspan = Math.max(1, b.cols);
    //check if b.gapstart exists and if so, make new variable that is b.gapstart - 1
    const gapStart = b.gapStart != null ? b.gapStart - 1 : undefined;
    const gs = Math.max(0, Math.min(cspan, (gapStart ?? 0)));
    const gw = Math.max(0, Math.min(cspan - gs, (b.gapSpan ?? 0)));
    const leftSegW = Math.max(0, gs);
    const rightSegL = Math.max(0, Math.min(cspan, gs + gw));
    const parts: string[] = [];

    if (b.cols > 0 && b.gapSpan == null) {
      parts.push('<div class="hrow top"></div>');
    }
    // Left segment on top line: allow width to apply (unset right)
    if (b.cols > 0 && leftSegW > 0) {
      parts.push(`<div class="hrow top gap-left" style="left:var(--box-l); right:auto; width: calc(${leftSegW} * var(--col-w));"></div>`);
    }
    // Right segment on top line: pin right inset, no width needed. Emitted even when the character
    // estimate fills the box, since the page re-places it from the measured label width (fitBoxGaps)
    if (b.cols > 0 && b.gapSpan != null) {
      parts.push(`<div class="hrow top gap-right" style="left: calc(${rightSegL} * var(--col-w)); right: var(--box-r);"></div>`);
    }
    // Without rows only the top line is left, without columns only the left one
    if (b.rows > 0 && b.cols > 0) parts.push('<div class="hrow bottom"></div>', '<div class="vline right"></div>');
    if (b.rows > 0) parts.push('<div class="vline left"></div>');

    // A box belonging to an indexed text gets stretch handles (its size lives in that text's #[rows,cols]*)
    const owner = model.texts.find(t => t.row === b.row && t.col === b.col && t.index != null);
    const stretch = owner ? ` data-text-idx="${owner.index}"` : '';
    const handles = owner && b.rows > 0 && b.cols > 0 ? boxResizeHandles() : '';
    // Column 0 is the margin left of the first column
    const outside = b.col < 1 ? ` margin-left:calc(${b.col - 1} * var(--col-w)); width:calc(${cspan} * var(--col-w));` : '';

    return `<div class="box${owner ? ' stretchable' : ''}"${stretch} data-row="${b.row}" data-col="${b.col}" style="grid-row:${b.row} / span ${rspan}; grid-column:${Math.max(1, b.col)} / span ${b.col < 1 ? Math.max(1, cspan + b.col - 1) : cspan};${outside}">${parts.join('')}${handles}</div>`;
  });

  const hiddenFields = model.fields.filter(f => isHiddenField(f) && !isColumn(f));

  const fields = model.fields.filter(f => !isHiddenField(f) && !isColumn(f)).map(f => {
    const { dropdown, extraCols, rows, noFrame, required, listOnly } = f.shape;
    const control = rows > 1
      ? `<textarea rows="1" ${f.locked ? 'disabled' : ''} placeholder="${escapeHtml(prettyName(f.name))}"></textarea>`
      : dropdown && f.values.length > 0
      ? `<select ${f.locked ? 'disabled' : ''}>
          <option value="" disabled selected>${escapeHtml(prettyName(f.name))}</option>
          ${expandDropdownValues(f.values).map(o => `<option${o.kind ? ` class="fv-${o.kind}"` : ''}${o.title ? ` title="${escapeAttr(o.title)}"` : ''}>${escapeHtml(o.label)}</option>`).join('')}
        </select>`
      : `<input type="text" ${f.locked ? 'disabled' : ''} placeholder="${escapeHtml(prettyName(f.name))}">`;
    const cls = `field draggable${f.locked ? ' locked' : ''}${dropdown ? ' dropdown' : ''}${f.rightAlign ? ' right-align' : ''}${f.centerAlign ? ' center-align' : ''}${noFrame ? ' no-frame' : ''}${required ? ' required' : ''}${listOnly ? ' list-only' : ''}${rows > 1 ? ' multi-line' : ''}`;
    const span = Math.max(1, f.len + extraCols);
    // Use field index if available, otherwise use position-based index (0-based)
    const fieldIdx = f.index != null ? f.index : model.fields.indexOf(f);
    const dataIdx = ` data-field-idx="${fieldIdx}"${f.index == null ? ' data-no-index="1"' : ''}`;
    const typeExpr = (f.typeExpr ?? '').trim() || String(f.type);
    const dataValues = f.values.length > 0 ? ` data-field-values="${escapeAttr(JSON.stringify(f.values))}"` : '';
    const dataNameFormat = f.nameFormat ? ` data-field-nameformat="${escapeAttr(JSON.stringify(f.nameFormat))}"` : '';
    return `<div class="${cls}"${dataIdx} draggable="true" data-type="field" data-row="${f.row}" data-col="${f.col}" data-field-name="${escapeAttr(f.name)}" data-field-type="${escapeAttr(typeExpr)}" data-field-len="${f.len}" data-field-extra="${extraCols}"${dataValues}${dataNameFormat} style="grid-row:${f.row}${rows > 1 ? ` / span ${rows}` : ''}; grid-column:${f.col} / span ${span};">
      <div class="insertion-point" title="Insertion Point"></div>
      <div class="delete-button" title="Delete">×</div>
      ${control}
      ${f.index != null ? elementResizeHandles(['w', 'e']) : ''}
    </div>`;
  });

  // Split pushbuttons into regular (in-grid) and bottom bar buttons
  const regularButtons = (model.pushbuttons || []).filter(pb => !pb.isBottomBar);
  const bottomBarButtons = (model.pushbuttons || []).filter(pb => pb.isBottomBar);
  
  // A button Vertex leaves out stays here, faint, so it can be selected
  const notDrawnClass = (pb: FrmPushButton) => pb.notDrawn ? ' not-drawn' : '';
  const notDrawnTitle = (pb: FrmPushButton) => pb.notDrawn ? ` title="${escapeAttr(`Not drawn by Vertex: ${pb.notDrawn}`)}"` : '';
  const push = regularButtons.map(pb => {
    const dataIdx = pb.index != null ? ` data-push-idx="${pb.index}" data-pb-idx="${pb.index}"` : ' data-unindexed="1"';
    const dataKind = ` data-pb-kind="${pb.kind}"`;
    const dataName = pb.name ? ` data-pb-name="${escapeAttr(pb.name)}"` : '';
    const dataValue = pb.value != null ? ` data-pb-value="${escapeAttr(pb.value)}"` : '';
    const dataProgram = pb.program ? ` data-pb-program="${escapeAttr(pb.program)}"` : '';
    const dataAction = pb.action ? ` data-pb-action="${pb.action}"` : '';
    const attrs = `${dataIdx}${dataKind}${dataName}${dataValue}${dataProgram}${dataAction}${labelWidthAttr(pb.label, model.fonts.field)}`;
    const btnWidth = model.fonts.field === 'sans' ? ` style="width:calc(${buttonWidth(model.look, pb.label)} * var(--u));"` : '';
    const span = (() => {
      const len = (pb.label?.length ?? 0);
      if (pb.kind === 'select') return Math.max(4, len + 4);
      return Math.max(3, len + 3);
    })();
    if (pb.kind === 'radio') {
      const nm = pb.name ? ` name="${escapeAttr(pb.name)}"` : '';
      const valueAttr = pb.value != null ? ` value="${escapeAttr(pb.value)}"` : '';
      return `<div class="push radio draggable${notDrawnClass(pb)}"${notDrawnTitle(pb)}${attrs} draggable="true" data-type="pushbutton" data-row="${pb.row}" data-col="${pb.col}" style="grid-row:${pb.row}; grid-column:${pb.col} / span ${span};">\n        <div class="insertion-point" title="Insertion Point"></div>\n        <div class="delete-button" title="Delete">×</div>\n        <input type="radio"${nm}${valueAttr} />\n        <span class="label">${labelHtml(pb.label)}</span>\n      </div>`;
    } else if (pb.kind === 'checkbox') {
      const nm = pb.name ? ` name="${escapeAttr(pb.name)}"` : '';
      const valueAttr = pb.value != null ? ` value="${escapeAttr(pb.value)}"` : '';
      return `<div class="push checkbox draggable${notDrawnClass(pb)}"${notDrawnTitle(pb)}${attrs} draggable="true" data-type="pushbutton" data-row="${pb.row}" data-col="${pb.col}" style="grid-row:${pb.row}; grid-column:${pb.col} / span ${span};">\n        <div class="insertion-point" title="Insertion Point"></div>\n        <div class="delete-button" title="Delete">×</div>\n        <input type="checkbox"${nm}${valueAttr} />\n        <span class="label">${labelHtml(pb.label)}</span>\n      </div>`;
    }
    // select button
    return `<div class="push select draggable${notDrawnClass(pb)}"${notDrawnTitle(pb)}${attrs} draggable="true" data-type="pushbutton" data-row="${pb.row}" data-col="${pb.col}" style="grid-row:${pb.row}; grid-column:${pb.col} / span ${span};">\n      <div class="insertion-point" title="Insertion Point"></div>\n      <div class="delete-button" title="Delete">×</div>\n      <button class="btn"${btnWidth}>${labelHtml(pb.label)}</button>\n    </div>`;
  });
  
  // Render bottom bar buttons
  const bottomBarHtml = bottomBarButtons.length > 0 ? bottomBarButtons.map(pb => {
    const dataIdx = pb.index != null ? ` data-push-idx="${pb.index}" data-pb-idx="${pb.index}"` : ' data-unindexed="1"';
    const dataKind = ` data-pb-kind="${pb.kind}"`;
    const dataName = pb.name ? ` data-pb-name="${escapeAttr(pb.name)}"` : '';
    const dataValue = pb.value != null ? ` data-pb-value="${escapeAttr(pb.value)}"` : '';
    const dataProgram = pb.program ? ` data-pb-program="${escapeAttr(pb.program)}"` : '';
    const dataAction = pb.action ? ` data-pb-action="${pb.action}"` : '';
    const attrs = `${dataIdx}${dataKind}${dataName}${dataValue}${dataProgram}${dataAction}`;
    // 100 column width: a width of 0 fits the label
    const width = pb.kind === 'select' && pb.col > 0 ? ` width:calc(${pb.col} * var(--col-w) - 2 * var(--u));` : '';
    const dataBottomBarRow = pb.bottomBarRow != null ? ` data-bottombar-row="${pb.bottomBarRow}" style="left:calc(${pb.bottomBarRow} * var(--col-w));${width}"` : '';
    
    if (pb.kind === 'radio') {
      const nm = pb.name ? ` name="${escapeAttr(pb.name)}"` : '';
      const valueAttr = pb.value != null ? ` value="${escapeAttr(pb.value)}"` : '';
      return `<div class="bottom-bar-button radio"${attrs}${dataBottomBarRow} data-type="pushbutton" data-row="${pb.row}" data-col="${pb.col}">
        <input type="radio"${nm}${valueAttr} />
        <span class="label">${labelHtml(pb.label)}</span>
      </div>`;
    } else if (pb.kind === 'checkbox') {
      const nm = pb.name ? ` name="${escapeAttr(pb.name)}"` : '';
      const valueAttr = pb.value != null ? ` value="${escapeAttr(pb.value)}"` : '';
      return `<div class="bottom-bar-button checkbox"${attrs}${dataBottomBarRow} data-type="pushbutton" data-row="${pb.row}" data-col="${pb.col}">
        <input type="checkbox"${nm}${valueAttr} />
        <span class="label">${labelHtml(pb.label)}</span>
      </div>`;
    }
    // select button
    return `<div class="bottom-bar-button select${pb.col > 0 ? ' sized' : ''}${model.look === 'only' ? ' not-drawn' : ''}"${attrs}${dataBottomBarRow} data-type="pushbutton" data-row="${pb.row}" data-col="${pb.col}">
      <button class="btn">${escapeHtml(pb.label)}</button>
    </div>`;
  }).join('\n') : '';

  const { chrome, look, fonts } = model;
  const quotedText = (label: string) => label.startsWith('{') ? formBraceText(label.slice(1, -1).trim(), model.strings) : label.replace(/^"|"$/g, '');
  const defaultLabels = { ok: 'OK', cancel: 'Cancel', save: 'Save', help: 'Help' };
  const windowButtons = (cls: string) => `<div class="${cls}">${chrome.buttons.map(b => {
    const label = b.label === undefined ? defaultLabels[b.name] : quotedText(b.label);
    return `<span class="window-btn ${b.name}" title="The window's own button: ${b.name}_button=, ${b.name}_label=">${escapeHtml(label)}</span>`;
  }).join('')}</div>`;
  // Buttons above the form: the option buttons, or else OK and Cancel where Vertex repeats them
  const optionButtons = model.optionButtons.length
    ? `<div class="${look === 'only' ? 'tab-toolbar' : 'option-bar'}" style="--rows:${model.optionButtons.length};">${model.optionButtons.map(row => `<div class="option-row">${row.map(b =>
      `<span class="window-btn option" title="option_button= ${escapeAttr(b.action)}"${b.cols ? ` style="width:calc(${b.cols} * var(--col-w) - 2 * var(--u));"` : ''}><span>${escapeHtml(quotedText(b.label))}</span></span>`).join('')}</div>`).join('')}</div>`
    : chrome.topButtons ? windowButtons('tab-toolbar') : '';
  const statusBar = '<div class="status-bar"><span>1/1</span><span></span></div>';
  // Room for the form's own buttons, so the window's buttons stay beside them
  const barCols = bottomBarButtons.reduce((a, pb) => Math.max(a, (pb.bottomBarRow ?? 0) + (pb.label?.length ?? 0) + 3), 0);
  // A list view table can be on any tab, so only forms without one have empty tabs
  const isEmptyTab = (id: number) => !listMode && ![model.tabTexts, model.tabFields, model.tabPushButtons, model.tabImages, model.tabPreviews, model.tabBackgrounds]
    .some(lists => (lists?.[id] ?? []).length > 0);

  const triggersHtml = (model.triggers || []).map((t, idx) => {
    // Show field name if target is a numeric field index
    let targetDisplay = escapeHtml(t.target);
    const targetNum = Number(t.target);
    if (Number.isFinite(targetNum) && !isNaN(targetNum)) {
      const field = model.fields.find(f => f.index === targetNum);
      if (field) {
        targetDisplay = `${escapeHtml(t.target)} - ${escapeHtml(field.name)}`;
      }
    }
    return `
    <div class="trigger-item" data-trigger-idx="${idx}" data-trigger-line="${t.line}" data-trigger-target="${escapeAttr(t.target)}" data-trigger-program="${escapeAttr(t.program)}" title="Double-click to show in source, right-click to open the program">
      <div class="trigger-target">→ ${targetDisplay}</div>
      <div class="trigger-program">${escapeHtml(t.program)} ${escapeHtml(t.flag)}</div>
      <div class="trigger-actions">
        <button class="trigger-action-btn edit" onclick="editTrigger(${idx}, ${t.line}, '${escapeAttr(t.target)}', '${escapeAttr(t.program)}', '${escapeAttr(t.flag)}')" title="Edit">✏️</button>
        <button class="trigger-action-btn delete" onclick="deleteTrigger(${idx}, ${t.line}, '${escapeAttr(t.target)}', '${escapeAttr(t.program)}', '${escapeAttr(t.flag)}')" title="Delete">×</button>
      </div>
    </div>
  `;
  }).join('');

  const hiddenFieldsHtml = hiddenFields.map(f => {
    const fieldIdx = f.index != null ? f.index : model.fields.indexOf(f);
    // const typeExpr = (f.typeExpr ?? '').trim() || String(f.type);
    // const valueSummary = f.values.length > 0 ? ` | values ${f.values.length}` : '';
    return `
    <div class="trigger-item hidden-field-item" draggable="${!f.notDrawn}" data-type="field" data-field-idx="${fieldIdx}"${f.index == null ? ' data-no-index="1"' : ''} data-field-name="${escapeAttr(f.name)}" data-row="${f.row}" data-col="${f.col}" data-span="${Math.max(1, f.len + f.shape.extraCols)}" title="${f.notDrawn ? 'Vertex does not draw this field' : 'Drag onto the preview to unhide'}; double-click to show in source">
      <div class="trigger-target">Field ${fieldIdx} - ${escapeHtml(f.name)}</div>
      ${f.notDrawn ? `<div class="trigger-program">Not drawn: ${escapeHtml(f.notDrawn)}</div>` : ''}
      <div class="trigger-actions">
        <button class="trigger-action-btn delete" onclick="deleteHiddenField(event, ${fieldIdx})" title="Delete">×</button>
      </div>
    </div>
  `;
  }).join('');

  const images = (model.images || []).map(img => {
    // 0 rows or columns: the picture's own size in that direction
    const spanR = Math.max(1, img.rows);
    const spanC = Math.max(1, img.cols);
    const fit = `${img.rows > 0 ? '' : ' auto-rows'}${img.cols > 0 ? '' : ' auto-cols'}`;
    const dataIdx = img.index != null ? ` data-image-idx="${img.index}"` : '';
    const srcAttr = img.resolvedSrc ? ` src="${img.resolvedSrc}"` : '';
    const alt = escapeHtml(img.file || 'image');
    return `<div class="image draggable${fit}"${dataIdx} draggable="true" data-type="image" data-row="${img.row}" data-col="${img.col}" data-image-rows="${img.rows}" data-image-cols="${img.cols}" data-image-mode="${escapeAttr(img.modeExpr ?? "0")}" data-image-file="${escapeAttr(img.file)}" style="grid-row:${img.row} / span ${spanR}; grid-column:${img.col} / span ${spanC};">
      <div class="insertion-point" title="Insertion Point"></div>
      <div class="delete-button" title="Delete">×</div>
      <img${srcAttr} alt="${alt}" />
      ${img.index != null ? elementResizeHandles(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) : ''}
    </div>`;
  });

  const previews = (model.previews || []).map(prev => {
    const spanR = Math.max(1, prev.rows);
    const spanC = Math.max(1, prev.cols);
    const dataIdx = prev.index != null ? ` data-preview-idx="${prev.index}"` : '';
    const modeExpr = (prev.modeExpr ?? '').trim() || String(prev.mode);
    return `<div class="preview draggable port-${/^PORT_(BMP|2D)$/i.exec(prev.portType)?.[1].toLowerCase() ?? '3d'}" title="${escapeAttr([`${prev.portType || 'PORT_3D'} preview`, prev.path, prev.field].filter(Boolean).join('\n'))}"${dataIdx} draggable="true" data-type="preview" data-row="${prev.row}" data-col="${prev.col}" data-preview-rows="${prev.rows}" data-preview-cols="${prev.cols}" data-preview-mode="${escapeAttr(modeExpr)}" data-preview-path="${escapeAttr(prev.path)}" data-preview-field="${escapeAttr(prev.field)}" data-preview-porttype="${escapeAttr(prev.portType)}" data-preview-portstyle="${escapeAttr(prev.portStyle || '')}" style="grid-row:${prev.row} / span ${spanR}; grid-column:${prev.col} / span ${spanC};">
      <div class="insertion-point" title="Insertion Point"></div>
      <div class="delete-button" title="Delete">×</div>
      <div class="preview-content"></div>
      ${prev.index != null ? elementResizeHandles(['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) : ''}
    </div>`;
  });

  // Drawn by the page (layoutBackgrounds), which knows the areas' sizes
  const bgData =(bg: FrmModel['backgrounds'][number]) => {
    const color = parseColor(bg.file);
    return { ...bg, resolvedSrc: bg.resolvedSrc, color: color && color.every(c => c <= 255) ? color : null };
  };
  const backgroundsHtml = model.backgrounds.map(bg =>
    `<div class="bg-image" data-bg="${escapeAttr(JSON.stringify(bgData(bg)))}"></div>`).join('');
  const backgroundRows = model.backgrounds.map(bg => {
    const data = bgData(bg);
    const thumb = data.color ? `<span class="bg-thumb" style="background:rgb(${data.color.join(',')})"></span>`
      : bg.resolvedSrc ? `<img class="bg-thumb" src="${escapeAttr(bg.resolvedSrc)}" alt="" />` : '<span class="bg-thumb">?</span>';
    const name = bg.file ?? 'expression';
    return `
    <div class="trigger-item bg-item" data-type="bgimage"${bg.index != null ? ` data-bgimage-idx="${bg.index}"` : ' data-no-index="1"'} data-bg="${escapeAttr(JSON.stringify(data))}" title="${escapeAttr(name)}&#10;Double-click to show in source, right-click for more">
      ${thumb}
      <div class="bg-text">
        <div class="trigger-target">${bg.index != null ? `Background ${bg.index}` : 'Background without index'} - ${escapeHtml(bg.placement ?? '?')}</div>
        <div class="trigger-program">${escapeHtml(name)}</div>
      </div>
    </div>`;
  }).join('');

  const body = `
    ${unindexedMsg ? `<div class="unindexed-strip">
      <span class="msg">${escapeHtml(unindexedMsg.title)}<span class="detail">${escapeHtml(unindexedMsg.detail)}</span></span>
      <button onclick="window.__frmVscodeApi && window.__frmVscodeApi.postMessage({ command: 'autoIndex' })">Auto-add indexes</button>
    </div>` : ''}
    ${mixedButtons ? `<div class="unindexed-strip">
      <span class="msg">A form can not use both button and pushbutton. Do you want to convert all pushbuttons to buttons?</span>
      <button onclick="window.__frmVscodeApi && window.__frmVscodeApi.postMessage({ command: 'convertButtons' })">Convert</button>
      <button onclick="window.__frmVscodeApi && window.__frmVscodeApi.postMessage({ command: 'dismissMixedButtons' })">Dismiss</button>
    </div>` : ''}
    <div class="window look-${look}${look === 'only' ? '' : ' look-vx'}">
      <div class="titlebar">
        <div class="caption">
          <span class="title" title="Double-click to edit header">${escapeHtml(model.title)}</span>
        </div>
          <div class="zoom"${showZoomControls ? ' title="Scale preview"' : ''}>
            ${showZoomControls ? `
            <button class="ctrl" data-zoom="0.5">0.5x</button>
            <button class="ctrl" data-zoom="1">1x</button>
            <button class="ctrl" data-zoom="1.5">1.5x</button>
            <button class="ctrl" data-zoom="2">2x</button>
            <input id="zoomRange" type="range" min="0.5" max="10" step="0.05" value="1" />
            <span class="zoomLabel" id="zoomLabel">100%</span>
            <button id="zoomFit" class="ctrl" style="width:auto; padding:0 8px;" data-kbd-mod title="Fit to window (Ctrl+1)">Fit</button>
            ` : ''}
            <label class="ctrl" style="gap:6px; width:auto;">
              <input id="gridToggle" type="checkbox" /> Grid
            </label>
            <button id="tabOrderBtn" class="ctrl" style="gap:6px; width:auto;" title="Set tab order for fields">
              Tab Order
            </button>
            <button id="shortcutsBtn" class="ctrl" title="Keyboard shortcuts (?)">⌨</button>
          </div>
        <div class="controls">
          <button class="ctrl close" title="Close">✕</button>
        </div>
      </div>
      <div class="content${model.backgrounds.length ? ' has-backgrounds' : ''}">
        <div class="bg-layer">${backgroundsHtml}</div>
        <div class="main-container">
          <div class="form-area font-${fonts.text} button-font-${fonts.field}${model.tabs?.length ? ' with-tabs' : ''}${model.optionButtons.length ? ' with-options' : ''}${model.listviews.length ? ' with-table' : ''}${[...model.images, ...model.previews].some(p => (p.mode & 3) === 0) ? ' with-plain-picture' : ''}${chrome.bottomButtons ? '' : ' no-bottom-bar'}${model.portRows ? '' : ' auto-height'}"${model.portRows ? '' : ` style="--end:${model.endRoom}"`}>
            ${chrome.menu ? '<div class="form-menu"><span>File</span><span>Edit</span><span>Links</span><span>Show</span></div>' : ''}
            ${model.tabs && model.tabs.length ? `
            <div class="tabs" id="tabs">
              ${model.tabs.map((t,i) => `<div class="tab${i===0?' active':''}${isEmptyTab(t.id) ? ' tab-empty' : ''}" data-tab-id="${t.id}" title="${escapeHtml(t.label)}${isEmptyTab(t.id) ? '&#10;Nothing is on this tab only: Vertex does not show it' : ''}">${escapeHtml(t.label.replace(/_/g, ' '))}</div>`).join('')}
            </div>` : ''}
            <div class="form-panel">
            ${optionButtons}
            <div class="grid-frame" id="gridFrame">
            <div class="grid gridlines" style="grid-template-columns: repeat(${model.cols}, var(--col-w)); grid-template-rows: repeat(${model.rows}, var(--row-h)); width: calc(${model.cols} * var(--col-w) + ${(model.cols - 1)} * var(--col-gap)); height: calc(${model.rows} * var(--row-h) + ${(model.rows - 1)} * var(--row-gap));">
              <div id="gridCellHighlight" class="grid-cell-highlight hidden"></div>
              <div id="dropTargetOutline" class="drop-target-outline hidden"></div>
              ${ITEMS_PLACEHOLDER}
            </div>
              <div class="resize-handle e" data-resize="e" title="Drag to change width (port_size cols). Right-click to set to auto."></div>
              <div class="resize-handle s" data-resize="s" title="Drag to change height (port_size rows). Right-click to set to auto."></div>
              <div class="resize-handle se" data-resize="se" title="Drag to change port_size. Right-click to set to auto."></div>
              <div id="resizeSizeLabel" class="resize-size-label hidden"></div>
              <div id="elResizeLabel" class="resize-size-label el-resize-label hidden"></div>
            </div>
            ${chrome.statusBar === 'FRAME' ? statusBar : ''}
            </div>
            <div class="bottom-bar">
              <div class="form-buttons" style="min-width:calc(${barCols} * var(--col-w));">${bottomBarHtml}</div>
              ${chrome.bottomButtons ? windowButtons('window-buttons') : ''}
            </div>
            ${chrome.statusBar === 'DIALOG' ? statusBar : ''}
          </div>
          <div class="side-panels">
            <div id="propsPanel" class="props-panel hidden" data-keep-children role="region" aria-label="Properties"></div>
            <div class="triggers-panel">
              <h4>
                Triggers
                <button class="add-trigger-btn" onclick="addNewTrigger()">+ Add</button>
              </h4>
              ${triggersHtml || '<div class="sidebar-empty">No triggers.</div>'}
            </div>
            <div class="triggers-panel" id="backgroundsPanel">
              <h4>
                Backgrounds
                <button class="add-trigger-btn" id="addBackgroundBtn">+ Add</button>
              </h4>
              ${backgroundRows || '<div class="sidebar-empty">No backgrounds.</div>'}
            </div>
            <div class="triggers-panel" id="hiddenFieldsPanel">
              <h4>Hidden Fields (${hiddenFields.length})</h4>
              <div class="sidebar-note">Drag a field here to hide it; drag it onto the form to show it.</div>
              ${hiddenFieldsHtml || '<div class="sidebar-empty">No hidden fields.</div>'}
            </div>
            ${model.tabOrder && model.tabOrder.length > 0 ? `
            <div class="triggers-panel">
              <h4>Tab Order</h4>
              <div style="font-size: 11px; color: rgba(0,0,0,0.8); line-height: 1.6;">
                ${model.tabOrder.map((fieldIdx, order) => {
                  const field = model.fields.find(f => (f.index ?? 0) === fieldIdx);
                  return `<div style="padding: 4px 0;"><strong>${order + 1}.</strong> Field ${fieldIdx}${field ? ` (<span style="font-family: monospace;">${escapeHtml(field.name)}</span>)` : ''}</div>`;
                }).join('')}
              </div>
            </div>
            ` : ''}
          </div>
        </div>
      </div>
    </div>

    ${renderToolbox()}

    <!-- Context Menu -->
    <div id="contextMenu" class="context-menu hidden">
      <div class="context-menu-item" data-action="add-text">Add Text<span class="context-menu-shortcut">T</span></div>
      <div class="context-menu-item" data-action="add-field">Add Field<span class="context-menu-shortcut">F</span></div>
      <div class="context-menu-item" data-action="add-button-select">Add Button<span class="context-menu-shortcut">B</span></div>
      <div class="context-menu-item" data-action="add-button-checkbox">Add Checkbox<span class="context-menu-shortcut">C</span></div>
      <div class="context-menu-item" data-action="add-button-radio">Add Radio Button<span class="context-menu-shortcut">R</span></div>
      <div class="context-menu-item" data-action="add-preview">Add Preview<span class="context-menu-shortcut">P</span></div>
      <div class="context-menu-item" data-action="add-image">Add Image<span class="context-menu-shortcut">I</span></div>
    </div>

    <!-- Element Context Menu -->
    <div id="elementContextMenu" class="context-menu hidden">
      <div class="context-menu-item" data-action="edit-element">Edit<span class="context-menu-shortcut">F2</span></div>
      <div class="context-menu-item hidden" data-action="toggle-box" id="toggleBoxMenuItem">Add Box</div>
      <div class="context-menu-item" data-action="duplicate-element"><span class="label">Duplicate</span><span class="context-menu-shortcut" data-kbd-mod>Ctrl+D</span></div>
      <div class="context-menu-item" data-action="move-element" id="moveElementMenuItem">Set Tab Visibility</div>
      <div class="context-menu-item" data-action="show-in-source">Show in Source</div>
      <div class="context-menu-item" data-action="delete-element"><span class="label">Delete</span><span class="context-menu-shortcut">Del</span></div>
    </div>

    <!-- Window Resize Handle Context Menu -->
    <div id="resizeContextMenu" class="context-menu hidden">
      <div class="context-menu-item" data-resize-action="size">Set size to auto</div>
      <div class="context-menu-item" data-resize-action="width">Set width to auto</div>
      <div class="context-menu-item" data-resize-action="height">Set height to auto</div>
    </div>

    <!-- Outside Grid Context Menu -->
    <div id="outsideContextMenu" class="context-menu hidden">
      <div class="context-menu-item" data-action="add-trigger">Add Trigger</div>
    </div>

    <!-- Tab Order Mode Context Menu -->
    <div id="tabOrderContextMenu" class="context-menu hidden">
      <div class="context-menu-item" data-action="confirm-tab-order" style="color: var(--vscode-button-background, #0078d4); font-weight: 600;">✓ Confirm Tab Order<span class="context-menu-shortcut">Enter</span></div>
      <div class="context-menu-item" data-action="cancel-tab-order" style="color: #c42b1c;">✕ Cancel<span class="context-menu-shortcut">Esc</span></div>
    </div>

    <!-- Modal for Trigger Input -->
    <div id="triggerModal" class="modal-overlay hidden">
      <div class="modal">
        <h3 id="triggerModalTitle">Add Trigger</h3>
        <div class="modal-form">
          <div class="modal-field">
            <label>Target</label>
            <select id="triggerFieldIndex">
              <option value="">-- Select Target --</option>
              <option value="0">0 - All Fields</option>
              ${model.fields.map(f => `<option value="${f.index}">${f.index} - ${escapeHtml(f.name)}</option>`).join('')}
              <option value="$ONSTART2">$ONSTART2 - Form initialization</option>
              <option value="$ONEXIT1">$ONEXIT1 - Form exit</option>
            </select>
            <small>Field index, 0 for all fields, or special triggers ($ONSTART2, $ONEXIT1)</small>
          </div>
          <div class="modal-field">
            <label>Program Name</label>
            <select id="triggerProgramSelect">
              <option value="">-- Select Program --</option>
              <option value="__custom__">Other (enter manually)...</option>
            </select>
            <input type="text" id="triggerProgram" placeholder="e.g., sylomer_edit.prg" style="display: none; margin-top: 8px;" />
            <small>Select a trigger program from the workspace</small>
          </div>
          <div class="modal-field" id="triggerCreateSection" style="display: none;">
            <label style="display: flex; align-items: center; gap: 8px; font-weight: normal;">
              <input type="checkbox" id="triggerCreateFile" />
              <span>Create new program file if it doesn't exist</span>
            </label>
            <div id="triggerOpenSection" style="display: none; margin-left: 24px; margin-top: 6px;">
              <label style="display: flex; align-items: center; gap: 8px; font-weight: normal;">
                <input type="checkbox" id="triggerOpenFile" />
                <span>Open file in editor after creation</span>
              </label>
            </div>
          </div>
          <div class="modal-buttons">
            <button class="modal-button" data-action="cancel">Cancel</button>
            <button class="modal-button primary" data-action="confirm-trigger">Confirm</button>
          </div>
        </div>
      </div>
    </div>

    <!-- Modal for Edit Trigger -->
    <div id="editTriggerModal" class="modal-overlay hidden">
      <div class="modal">
        <h3>Edit Trigger</h3>
        <div class="modal-form">
          <input type="hidden" id="editTriggerLine" />
          <div class="modal-field">
            <label>Target</label>
            <select id="editTriggerTarget">
              <option value="">-- Select Target --</option>
              <option value="0">0 - All Fields</option>
              ${model.fields.map(f => `<option value="${f.index}">${f.index} - ${escapeHtml(f.name)}</option>`).join('')}
              <option value="$ONSTART2">$ONSTART2 - Form initialization</option>
              <option value="$ONEXIT1">$ONEXIT1 - Form exit</option>
            </select>
            <small>Field index (1, 2, ...) or special trigger ($ONSTART2, $ONEXIT1, etc.)</small>
          </div>
          <div class="modal-field">
            <label>Program</label>
            <select id="editTriggerProgramSelect">
              <option value="">-- Select Program --</option>
              <option value="__custom__">Other (enter manually)...</option>
            </select>
            <input type="text" id="editTriggerProgram" placeholder="program_name.prg" style="display: none; margin-top: 8px;" />
            <small>Select a trigger program from the workspace</small>
          </div>
          <div class="modal-field" id="editTriggerCreateSection" style="display: none;">
            <label style="display: flex; align-items: center; gap: 8px; font-weight: normal;">
              <input type="checkbox" id="editTriggerCreateFile" />
              <span>Create new program file if it doesn't exist</span>
            </label>
            <div id="editTriggerOpenSection" style="display: none; margin-left: 24px; margin-top: 6px;">
              <label style="display: flex; align-items: center; gap: 8px; font-weight: normal;">
                <input type="checkbox" id="editTriggerOpenFile" />
                <span>Open file in editor after creation</span>
              </label>
            </div>
          </div>
          <div class="modal-field">
            <label>Flag</label>
            <input type="text" id="editTriggerFlag" placeholder="p" value="p" />
            <small>Typically 'p' for ADT program. can do p/onstart, p/onlyonstart for more special cases</small>
          </div>
          <div class="modal-buttons">
            <button class="modal-button" data-action="cancel">Cancel</button>
            <button class="modal-button primary" data-action="confirm-edit-trigger">Save</button>
          </div>
        </div>
      </div>
    </div>

    <div id="marquee" class="marquee hidden"></div>
    <div id="selectionNotice" class="selection-notice hidden" role="status"></div>

    <!-- Keyboard Shortcuts -->
    <div id="shortcutsModal" class="modal-overlay hidden">
      <div class="modal shortcuts-modal">
        <h3>Keyboard Shortcuts</h3>
        <div class="shortcuts-grid">
          <h4>Selecting</h4>
          <span><kbd data-kbd-mod>Ctrl</kbd>+click / <kbd>Shift</kbd>+click</span><span>Add to or remove from the selection (also triggers, hidden fields and backgrounds)</span>
          <span>Drag on empty space</span><span>Select everything inside the box (with <kbd data-kbd-mod>Ctrl</kbd> or <kbd>Shift</kbd>: add)</span>
          <span><kbd data-kbd-mod>Ctrl</kbd>+<kbd>A</kbd></span><span>Select all on this tab</span>
          <h4>Selected elements</h4>
          <span><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd></span><span>Move one cell</span>
          <span><kbd>Shift</kbd>+<kbd>Arrow</kbd></span><span>Stretch (one field, image or preview)</span>
          <span><kbd>F2</kbd> / <kbd>Enter</kbd> / double-click</span><span>Edit in the Properties panel (a text: double-click edits it in place)</span>
          <span><kbd data-kbd-mod>Ctrl</kbd>+<kbd>D</kbd></span><span>Duplicate one row below (several: below the group)</span>
          <span><kbd data-kbd-mod>Ctrl</kbd>+<kbd>C</kbd> / <kbd data-kbd-mod>Ctrl</kbd>+<kbd>X</kbd></span><span>Copy / cut, also selected triggers, hidden fields and backgrounds</span>
          <span><kbd data-kbd-mod>Ctrl</kbd>+<kbd>V</kbd></span><span>Paste at the cell under the pointer, in any form (away from the form: at the original place)</span>
          <span><kbd>Del</kbd> / <kbd>Backspace</kbd></span><span>Delete</span>
          <span><kbd>Esc</kbd></span><span>Deselect</span>
          <h4>Adding</h4>
          <span><kbd>T</kbd> <kbd>F</kbd> <kbd>B</kbd> <kbd>C</kbd> <kbd>R</kbd> <kbd>P</kbd> <kbd>I</kbd></span><span>Add text, field, button, checkbox, radio button, preview or image at the cell under the pointer; the Properties panel takes the cursor</span>
          <span>Click a tool, then a cell</span><span>Add it there (drag to size fields, previews and images; double-click the tool to add several; <kbd>Esc</kbd> or right-click stops)</span>
          <h4>Form</h4>
          <span><kbd data-kbd-mod>Ctrl</kbd>+<kbd>Z</kbd></span><span>Undo (shared with the .frm source)</span>
          <span><kbd data-kbd-mod>Ctrl</kbd>+<kbd>Y</kbd> / <kbd data-kbd-mod>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd></span><span>Redo</span>
          <span><kbd>Enter</kbd> / <kbd>Esc</kbd></span><span>Confirm / cancel tab order (click fields, field-setting buttons or Hidden Fields rows)</span>
          <span><kbd>?</kbd></span><span>Show this list</span>
          <h4>Zoom</h4>
          <span><kbd data-kbd-mod>Ctrl</kbd>+scroll</span><span>Zoom in / out (5%; keeps the point under the cursor)</span>
          <span><kbd data-kbd-mod>Ctrl</kbd>+<kbd>=</kbd> / <kbd data-kbd-mod>Ctrl</kbd>+<kbd>−</kbd></span><span>Zoom in / out (5%)</span>
          <span><kbd data-kbd-mod>Ctrl</kbd>+<kbd>0</kbd></span><span>Reset to 100%</span>
          <span><kbd data-kbd-mod>Ctrl</kbd>+<kbd>1</kbd></span><span>Fit the form to the panel</span>
          <h4>Properties panel</h4>
          <span>Typing</span><span>Written to the file when you pause; red means the value is not written</span>
          <span><kbd>Enter</kbd></span><span>Write and go back to the form (dropdown values: <kbd data-kbd-mod>Ctrl</kbd>+<kbd>Enter</kbd>)</span>
          <span><kbd>Esc</kbd></span><span>Back to the value in the file; again: back to the form</span>
          <span><kbd>Tab</kbd> / <kbd>Shift</kbd>+<kbd>Tab</kbd></span><span>Next / previous input</span>
          <span><kbd>↑</kbd><kbd>↓</kbd> / <kbd>Enter</kbd></span><span>In a file name: walk the images list / take the highlighted one</span>
          <h4>Dialogs (triggers)</h4>
          <span><kbd>Esc</kbd> / <kbd data-kbd-mod>Ctrl</kbd>+<kbd>Enter</kbd></span><span>Cancel / confirm</span>
          <span>Click outside</span><span>Close (asks first if anything changed)</span>
          <h4>Context menus</h4>
          <span><kbd>↑</kbd><kbd>↓</kbd></span><span>Move highlight</span>
          <span><kbd>Enter</kbd></span><span>Choose highlighted item</span>
          <span><kbd>Esc</kbd></span><span>Close menu</span>
        </div>
        <div class="modal-buttons">
          <button class="modal-button primary" data-action="cancel">Close</button>
        </div>
      </div>
    </div>
`;
  const data: PreviewData = {
    tabOrder: model.tabOrder || [],
    initialZoom,
    initialGridOn: typeof initialGridOn === 'boolean' ? initialGridOn : false,
    initialActiveTab: initialActiveTab ?? null,
    tabs: model.tabs ?? [],
    tabTexts: model.tabTexts ?? {},
    tabFields: model.tabFields ?? {},
    tabPushButtons: model.tabPushButtons ?? {},
    tabImages: model.tabImages ?? {},
    tabBackgrounds: model.tabBackgrounds ?? {},
    tabPreviews: model.tabPreviews ?? {},
    rows: model.rows,
    cols: model.cols,
    portRows: Number(model.portRows ?? 0),
    portCols: Number(model.portCols ?? 0),
    boxOffset: BOX_LABEL_OFFSET,
    toolbox: savedToolbox(),
    props: opts.props,
    propDefs: PROP_DEFS,
    fieldNames: [...new Set(model.fields.map(f => f.name))],
    triggerPrograms: availableTriggerPrograms
  };
  return { body, items: [...boxes, ...texts, ...fields, ...push, ...images, ...previews, ...renderListviews(model)], data };
}

/** media/preview.css and media/preview.js, read from disk once per session. */
let pageAssets: { css: string; js: string } | undefined;
function getPageAssets(media: vscode.Uri): { css: string; js: string } {
  if (!pageAssets) {
    const read = (name: string) => fs.readFileSync(vscode.Uri.joinPath(media, name).fsPath, 'utf8');
    // A closing tag inside the text would end the inline element early
    pageAssets = {
      css: read('preview.css').replace(/<\/style/gi, '<\\/style'),
      js: read('preview.js').replace(/<\/script/gi, '<\\/script')
    };
  }
  return pageAssets;
}

/** The full page for a first load: static styles and script from media/ (inlined), this render's body and data. */
function renderPreviewPage(webview: vscode.Webview, media: vscode.Uri, parts: PreviewParts): string {
  // Inlined rather than linked: the webview would otherwise fetch both files before it can draw
  const assets = getPageAssets(media);
  // Inside a script element only "<" could end it early; \u003c keeps the JSON valid
  const json = JSON.stringify(parts.data).replace(/</g, '\\u003c');
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' ${webview.cspSource}; img-src ${webview.cspSource} https: data:; script-src 'unsafe-inline' ${webview.cspSource};" />
  <script>window.__frmHtmlStart = performance.now();</script>
  <style>
${assets.css}
  </style>
</head>
<body>
${parts.body.replace(ITEMS_PLACEHOLDER, () => parts.items.join(''))}
<script type="application/json" id="frmData">${json}</script>
<script>
${assets.js}
</script>
</body>
</html>`;
}

// Stretch handles on a field, image or preview; dir is the edge or corner it moves (n, s, e, w, ne, ...)
function elementResizeHandles(dirs: string[]): string {
  return dirs.map(d => `<div class="el-resize ${d}" data-el-resize="${d}"></div>`).join('');
}

// Stretch handles on a text's box, sitting on its drawn lines (which are inset half a cell from the box element)
function boxResizeHandles(): string {
  return ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']
    .map(d => `<div class="box-resize ${d}" data-box-resize="${d}"></div>`).join('');
}

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string) {
  return escapeHtml(s).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function prettyName(s: string) {
  return s.replace(/_/g, ' ').replace(/\b([a-z])/g, (m) => m.toUpperCase());
}
