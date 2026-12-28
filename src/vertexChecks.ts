// Things Vertex BD rejects, leaves out or ignores, by window style. All of it was seen in Vertex BD 2026 with
// small test forms; what a style draws is in windowStyle.ts, which these checks share with the preview.
// No VS Code dependency.
import { parseButtonAssignment } from './buttonAssignment';
import { hasPreviewableForm } from './formDetection';
import { exclusiveBranches, ifBranches, itemsOf, optListKind, listTokens, Statement } from './frmStatements';
import { absolutePositions } from './relativePositions';
import { bareLabel, buttonNotDrawn, fieldNotDrawn, fieldShape, portSize, windowLook, WindowLook } from './windowStyle';

export type Severity = 'error' | 'warning' | 'info';
export type Report = (s: Statement, severity: Severity, message: string) => void;

/** What is known about files outside the form; undefined when that isn't known. */
export interface FileLookup {
  imageExists?: (file: string) => boolean | undefined;
  /** Whether the values file of a "path:<name>" exists. */
  valuesExist?: (name: string) => boolean | undefined;
}

const NO_TYPING = 2, LOCKED = 4, REQUIRED = 8, NO_FRAME = 8192, RIGHT = 16384, CENTER = 32768;
const STYLE_NAMES: Record<WindowLook, string> = { only: 'an "only" form', vxui: 'VXUI', vxuirev2: 'VXUI revision 2' };

/** A field's line. NAME is plain, quoted or in angle brackets; the length can have decimals (10.2) or lines (30|3). */
const FIELD = /^\s*(?:"[^"]*"|<[^>]*>|[$\w]+)\s+(\d+(?:\+\d+)*)\s+(\d+)\s+(\d+)\s+(\d+)(?:\.\d+|\|(\d+))?(?!\S)(.*)$/;
/** A field's line that ends before its ignore value. */
const SHORT_FIELD = /^\s*(?:"[^"]*"|<[^>]*>|[$\w]+)\s+\d+(?:\+\d+)*(?:\s+\d+){0,3}\s*$/;
/** Codes that once set colours and fonts, at the start of a text. */
const TEXT_CODE = /^\s*-?\d+\s+-?\d+\s*"(\\[12I_&bRGYBMCW])/;
const BUTTON = /^\s*(\d+)\s+(\d+)(?:\s+(\d+))?\s*(?:"([^"]*)"|\{([^}]*)\})?(.*)$/;

/** 1000 hides an item; 99 and 999 are used for it too. */
const isHidden = (row: number, col: number) => row >= 99 || col >= 999;

/** A statement's value on one line: continuations joined. Comments stay, since Vertex reads some of them. */
function joinedValue(lines: string[], s: Statement): string {
  if (s.valueStart < 0) return '';
  const parts = [lines[s.startLine].slice(s.valueStart), ...lines.slice(s.startLine + 1, s.endLine + 1)];
  return parts.map((part, n) => n < parts.length - 1 ? part.replace(/\\\s*$/, ' ') : part).join('');
}

/** Index 0: Vertex numbers from 1. page_listview(0) is the one that means something. */
function indexZeroProblems(statements: Statement[], look: WindowLook, report: Report): void {
  for (const s of statements) {
    if (s.index !== 0 || s.valueStart < 0) continue;
    const name = `${s.keyword}(0)`;
    if (/^(image|preview|bgimage|page_header)$/.test(s.keyword) || optListKind(s.keyword)) {
      report(s, 'error', `Vertex rejects ${name}: indexes start at 1`);
    } else if (/^(field|button|pushbutton)$/.test(s.keyword)) {
      report(s, 'error', `Vertex does not draw ${name}: indexes start at 1`);
    } else if (s.keyword === 'group') {
      report(s, 'error', 'Vertex rejects group(0): indexes start at 1');
    } else if (s.keyword === 'text' && look === 'vxuirev2') {
      report(s, 'error', 'Vertex does not draw text(0) in VXUI revision 2: indexes start at 1');
    }
  }
}

function fieldProblems(lines: string[], statements: Statement[], look: WindowLook, files: FileLookup, report: Report): void {
  for (const s of itemsOf(statements, 'field')) {
    const value = joinedValue(lines, s);
    if (SHORT_FIELD.test(value)) {
      report(s, 'error', 'Vertex rejects this line: a field needs a name, type, row, column, length and ignore value');
      continue;
    }
    const m = value.match(FIELD);
    if (!m) continue;
    const bits = m[1].split('+').map(Number);
    const type = bits.reduce((a, b) => a + b, 0);
    const [row, col, tail] = [Number(m[2]), Number(m[3]), m[6]];
    // VXUI draws nothing on row 0; 0 0 is a common way to hide a field
    const hidden = isHidden(row, col) || (row === 0 && look !== 'only');
    const has = (flag: number) => (type & flag) !== 0;

    const notDrawn = fieldNotDrawn(look, type, tail);
    if (notDrawn) {
      // A type 0 field that is hidden anyway loses nothing
      if (type !== 0) report(s, 'error', `Vertex does not draw this field: ${notDrawn}`);
      else if (!hidden) report(s, 'error', `Vertex does not draw a field of type 0 in ${STYLE_NAMES[look]}: use 1, or a position of 1000 1000 to hide it`);
    }
    if (type !== bits.reduce((a, b) => a | b, 0)) {
      report(s, 'warning', `Vertex adds the type up: ${m[1]} is ${type}, because a flag is in it twice. Use each flag once.`);
    }
    if (has(RIGHT) && has(CENTER)) report(s, 'warning', 'Right (16384) and center (32768) cancel each other: the text is left-aligned');
    if (has(LOCKED) && has(REQUIRED)) report(s, 'warning', 'The field is required (8) but locked (4): the user can not fill it in');
    if (hidden || notDrawn) continue;
    if (look === 'only' && /^\s*0x(?!(?:00)?f{6}(?!\S))[\da-f]+(?!\S)/i.test(tail)) {
      report(s, 'info', 'Vertex shows no background colour (0x...) here: it needs vxdbase_winstyle= VXUI');
    }

    const values = [...tail.matchAll(/"([^"]+)"/g)].map(v => v[1]);
    const listFound = (name: string) => files.valuesExist?.(name) !== false;
    const shape = fieldShape(look, { type, values, tail }, listFound);
    for (const v of values) {
      const [, space, name] = v.match(/^\s*path:(\s*)(.*?)\s*$/i) ?? [];
      if (name === undefined) continue;
      if (space) report(s, 'warning', `Vertex finds no values for "${v}": there must be no space after path:`);
      else if (!listFound(name)) report(s, 'warning', `Values file ${name} not found: Vertex shows no list for it`);
      else if (look === 'vxuirev2' && values.length === 1 && !has(LOCKED)) {
        report(s, 'info', 'With revision 2, Vertex draws a field whose only value is a path: as a plain field, without a dropdown button');
      }
    }
    if (values.length && has(LOCKED)) report(s, 'info', 'The field is locked (4), so Vertex shows no dropdown for its values');
    if (shape.dropdown && !values.length && !/[{]|path:/i.test(tail)) {
      report(s, 'warning', `Vertex draws this field as an empty dropdown in ${STYLE_NAMES[look]}, because something follows the ignore value`);
    }
    if (m[5] !== undefined && Number(m[5]) > 1 && (look !== 'vxuirev2' || shape.dropdown)) {
      report(s, 'warning', look !== 'vxuirev2'
        ? `Vertex draws only one line: several lines (|${m[5]}) need VXUI with revision= 2`
        : `Vertex draws only one line: a dropdown can not have several (|${m[5]})`);
    }
    if (has(NO_FRAME) && !shape.noFrame) {
      report(s, 'info', look === 'only' ? 'No frame (8192) does nothing without vxdbase_winstyle= VXUI' : 'No frame (8192) does nothing on a dropdown');
    }
    if (has(NO_TYPING) && !has(LOCKED) && !values.length && !shape.dropdown && !isSet(lines, statements, value)) {
      report(s, 'info', 'Typing is off (2) and there are no values and no button to set this field: only a program can fill it in');
    }
  }
}

/** Whether a button sets the field of this line. */
function isSet(lines: string[], statements: Statement[], field: string): boolean {
  const plain = (name: string) => name.replace(/^\$/, '').toLowerCase();
  const name = field.match(/^\s*["<]*\s*<?([$\w]+)/)?.[1] ?? '';
  // Any mention will do: programs get the names of the fields they fill in as arguments
  return itemsOf(statements, 'button').some(b =>
    (joinedValue(lines, b).match(/[$\w]+/g) ?? []).some(word => plain(word) === plain(name)));
}

function buttonProblems(lines: string[], statements: Statement[], look: WindowLook, report: Report): void {
  for (const s of itemsOf(statements, 'button')) {
    const m = joinedValue(lines, s).match(BUTTON);
    if (!m) continue;
    const row = Number(m[1]);
    const quoted = m[4] ?? m[5];
    const bare = quoted === undefined ? bareLabel(m[6]) : undefined;
    const label = quoted ?? bare ?? '';
    const tail = bare === undefined ? m[6] : m[6].trimStart().slice(bare.length);
    const { kind, name } = parseButtonAssignment(tail.trim()) ?? { kind: 'select' as const, name: undefined };
    const notDrawn = buttonNotDrawn(look, { kind, label: label.trim(), name });
    if (notDrawn && kind !== 'select') {
      report(s, 'error', `Vertex rejects this ${kind === 'radio' ? 'radio button' : 'checkbox'}: ${notDrawn}`);
    } else if (row !== 100 && isHidden(row, Number(m[2]))) {
      continue;
    } else if (notDrawn) {
      report(s, 'warning', `Vertex does not draw this button in ${STYLE_NAMES[look]}: ${notDrawn}`);
    } else if (row === 100 && look === 'only') {
      report(s, 'warning', 'Vertex does not draw buttons on row 100 in an "only" form');
    }
  }
}

/** Lines Vertex calls illegal because a part is missing. */
function incompleteProblems(lines: string[], statements: Statement[], report: Report): void {
  for (const s of statements) {
    const value = joinedValue(lines, s);
    if (/^(text|button|pushbutton)$/.test(s.keyword) && /^\s*\d+\s*["{]/.test(value)) {
      report(s, 'error', `A ${s.keyword} needs a row and a column before its label`);
    } else if (s.keyword === 'text' && /^\s*\d+\s+\d+\s*$/.test(value)) {
      report(s, 'error', 'Vertex rejects this line: the text itself is missing');
    } else if (s.keyword === 'image' && /^\s*\d+(\s+\d+){0,3}\s*["{]/.test(value)) {
      report(s, 'error', 'Vertex rejects this line: an image needs a row, column, rows, columns and mode before its file');
    }
  }
}

/** VXUI draws nothing on row 0, nor what starts outside port_size. 'only' does draw those. */
function placeProblems(lines: string[], statements: Statement[], look: WindowLook, report: Report): void {
  if (look === 'only') return;
  const absolute = absolutePositions(lines);
  const size = portSize(lines.join('\n'));
  // In a list view, columns and their headings have no position of their own
  const listForm = statements.some(s => s.keyword === 'page_listview' && s.valueStart >= 0);
  for (const kind of ['text', 'field', 'button'] as const) {
    if (listForm && kind !== 'button') continue;
    for (const s of itemsOf(statements, kind)) {
      const value = absolute[s.startLine].slice(absolute[s.startLine].indexOf('=') + 1);
      const m = kind === 'field' ? value.match(FIELD)?.slice(2, 4) : value.match(/^\s*(\d+)\s+(\d+)/)?.slice(1, 3);
      if (!m) continue;
      const [row, col] = m.map(Number);
      // Far outside is meant to be hidden
      if (isHidden(row, col) || (size?.cols && col > 2 * size.cols)) continue;
      if (row === 0 && col === 0) continue;
      if (row === 0) {
        report(s, 'warning', `Vertex does not draw a ${kind} on row 0 in ${STYLE_NAMES[look]}: rows start at 1`);
      } else if (size && ((size.rows && row > size.rows) || (size.cols && col > size.cols))) {
        report(s, 'warning', `Vertex does not draw this ${kind}: it starts at ${row} ${col}, outside port_size= ${size.rows} ${size.cols}. Use 1000 1000 to hide it on purpose.`);
      }
    }
  }
}

/** A field's trigger has to come after the field's own line; where the group is doesn't matter. */
function triggerOrderProblems(lines: string[], statements: Statement[], report: Report): void {
  const firstLine = new Map<number, number>();
  for (const f of itemsOf(statements, 'field')) if (f.index !== undefined && !firstLine.has(f.index)) firstLine.set(f.index, f.startLine);
  for (const s of statements) {
    if (s.keyword !== 'trigger' || s.valueStart < 0) continue;
    const field = joinedValue(lines, s).match(/^\s*(\d+)\s/)?.[1];
    if (field !== undefined && (firstLine.get(Number(field)) ?? -1) > s.startLine) {
      report(s, 'error', `Vertex rejects this line: a trigger must come after its field, and field(${field}) is further down`);
    }
  }
}

/** Statements that do nothing in the form's window style. */
function ignoredProblems(lines: string[], statements: Statement[], look: WindowLook, styled: boolean, report: Report): void {
  const only = look === 'only';
  const sizes = statements.filter(s => s.keyword === 'port_size' && s.valueStart >= 0);
  const branches = ifBranches(lines);
  sizes.forEach((s, n) => {
    if (sizes.slice(n + 1).some(later => !exclusiveBranches(branches[s.startLine], branches[later.startLine]))) {
      report(s, 'info', 'port_size is set again further down: Vertex uses the last one');
    } else if (!styled && /[1-9]/.test(joinedValue(lines, s).split('!')[0])) {
      report(s, 'info', 'Vertex ignores port_size in a form without vxdbase_winstyle');
    }
  });
  for (const s of statements) {
    if (s.valueStart < 0) continue;
    const value = joinedValue(lines, s);
    const code = s.keyword === 'text' ? value.match(TEXT_CODE)?.[1] : undefined;
    if (s.keyword === 'lock') {
      report(s, 'warning', 'lock() does nothing in Vertex: the fields it names can still be edited. Use field type 4 to lock a field.');
    } else if (code) {
      report(s, 'info', `The code ${code} no longer sets a colour or font: Vertex ${only ? 'leaves it out' : 'prints it as text'}`);
    }
  }
  let breakSeen = false;
  for (const s of only ? statements : []) {
    if (s.valueStart < 0) continue;
    const value = joinedValue(lines, s);
    if (s.keyword === 'text' && /#\[\s*\d+\s*,\s*\d+\s*\]\*/.test(value)) {
      report(s, 'warning', 'Vertex prints #[rows,cols]* as text instead of drawing a box: boxes need vxdbase_winstyle= VXUI');
    } else if (s.keyword === 'page_listview') {
      report(s, 'warning', 'Vertex shows no list view here: page_listview needs vxdbase_winstyle= VXUI');
    } else if (/^(bg)?image$/.test(s.keyword) && s.index !== 0) {
      report(s, 'warning', 'Vertex shows no images here: they need vxdbase_winstyle= VXUI');
    } else if (/^(push)?button$/.test(s.keyword) && /^\s*\d+\s+\d+\s+-\d+\s*["{]/.test(value)) {
      report(s, 'warning', 'Vertex shows the negative width instead of the label here: it needs vxdbase_winstyle= VXUI');
    } else if (/^(save|help)_button$/.test(s.keyword) && /^\s*0*[1-9]/.test(value)) {
      report(s, 'info', `Vertex does not show ${s.keyword} here: it needs vxdbase_winstyle= VXUI`);
    } else if (s.keyword === 'option_button') {
      if (/["}]\s*BREAK\b/i.test(value)) breakSeen = true;
      else if (breakSeen) report(s, 'warning', 'Vertex does not draw option buttons after a BREAK in an "only" form');
    }
  }
}

/** Tabs without anything of their own: Vertex leaves them out. */
function emptyTabProblems(lines: string[], statements: Statement[], report: Report): void {
  if (statements.some(s => s.keyword === 'page_listview' && s.valueStart >= 0)) return;
  const filled = new Set(statements.filter(s => optListKind(s.keyword) && listTokens(lines, s).length).map(s => s.index));
  for (const s of statements) {
    if (s.keyword !== 'page_header' || s.valueStart < 0 || !s.index || filled.has(s.index)) continue;
    report(s, 'warning', `Vertex does not show this tab: no opt_ list puts anything on page ${s.index}`);
  }
}

/** A charset= latin1 form that is saved as UTF-8: Vertex garbles its å, ä and ö. encoding: VS Code's name for it. */
export function encodingProblem(lines: string[], encoding: string | undefined): { startLine: number; endLine: number; severity: Severity; message: string; code?: string } | undefined {
  if (!encoding?.startsWith('utf8')) return undefined;
  const line = lines.findIndex(l => /^\s*charset\s*=\s*"?latin-?1\b/i.test(l));
  if (line < 0 || !lines.some(l => !/^\s*;?\s*!/.test(l) && /[^\0-\x7f]/.test(l))) return undefined;
  return {
    startLine: line, endLine: line, severity: 'warning',
    message: 'The form says latin1 but is saved as UTF-8, so Vertex garbles letters such as å, ä and ö. Use charset= utf8, or save it with encoding Western (ISO 8859-1).',
  };
}

export function vertexProblems(lines: string[], statements: Statement[], files: FileLookup, report: Report): void {
  const text = lines.join('\n');
  const setting = (name: string) => text.match(new RegExp(`^[ \\t]*${name}[ \\t]*=[ \\t]*"?(\\w+)`, 'im'))?.[1];
  const style = setting('vxdbase_winstyle');
  const look = windowLook(style, Number(setting('revision') ?? NaN));
  indexZeroProblems(statements, look, report);
  incompleteProblems(lines, statements, report);
  // The rest depends on the window style, which a fragment or a report template doesn't have
  if (!hasPreviewableForm(text)) return;
  if (!itemsOf(statements, 'field').length) {
    const first = statements.find(s => /^(header|port_size|vxdbase_winstyle)$/.test(s.keyword)) ?? statements[0];
    if (first) report(first, 'warning', 'The form has no fields: Vertex does not open a form without at least one field(n)= line');
  }
  fieldProblems(lines, statements, look, files, report);
  buttonProblems(lines, statements, look, report);
  placeProblems(lines, statements, look, report);
  triggerOrderProblems(lines, statements, report);
  ignoredProblems(lines, statements, look, style !== undefined, report);
  emptyTabProblems(lines, statements, report);
  for (const s of look === 'only' ? [] : itemsOf(statements, 'image')) {
    const file = joinedValue(lines, s).match(/^[^"{]*"([^"]+)"/)?.[1];
    if (file && !file.includes('@') && files.imageExists?.(file) === false) {
      report(s, 'warning', `${file} not found: Vertex leaves the image out`);
    }
  }
}
