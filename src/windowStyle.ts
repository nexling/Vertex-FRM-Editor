// How Vertex draws a form in each window style. Taken from screenshots of the forms in test/native/;
// the sizes and colours that go with it are in the "Window styles" section of media/preview.css.

export type WindowLook = 'only' | 'vxui' | 'vxuirev2';

/** A form without vxdbase_winstyle looks like 'only', whatever its revision; windowChrome has the differences. */
export function windowLook(winstyle: string | undefined, revision: number | undefined): WindowLook {
  if (!/^vxui\b/i.test(winstyle ?? '')) return 'only';
  return revision === 2 ? 'vxuirev2' : 'vxui';
}

/** The header lines a piece of a form needs to be measured in the form's own style. */
export function lookHeader(look: WindowLook): string[] {
  return [`vxdbase_winstyle= ${look === 'only' ? 'only' : 'VXUI'}`, ...(look === 'vxuirev2' ? ['revision= 2'] : [])];
}

const NO_TYPING = 2, LOCKED = 4, REQUIRED = 8, NO_FRAME = 8192;

export interface FieldShape {
  dropdown: boolean;
  /** Columns the control takes beyond the field's length. */
  extraCols: number;
  rows: number;
  noFrame: boolean;
  required: boolean;
  /** Only the listed values: the text part is grey, in 'only' the whole control is paler. */
  listOnly: boolean;
}

/** Why Vertex leaves a field out of the form; undefined when it draws it. tail: as for fieldShape. */
export function fieldNotDrawn(look: WindowLook, type: number, tail: string): string | undefined {
  if (type === 0 && look !== 'only') return 'type 0 is not drawn';
  const [, quoted, plain] = tail.match(/^\s*(?:"([^"]*)"|(\S*))/) ?? [];
  // A number (also 0x00ffffff) or a sum; @NAME@ is filled in before Vertex reads the form
  const isValue = (s: string) => /^0x[\da-f]+$/i.test(s) || /^[-+\d.(][-+*/\d.()]*$/.test(s) || /@\w+@/.test(s);
  // Without revision 2, a list may start where the ignore value should be
  const ok = quoted === undefined ? isValue(plain ?? '') : quoted !== '' && (look !== 'vxuirev2' || isValue(quoted));
  if (!ok) return 'ignore value missing or not a number';
  if (look === 'vxuirev2' && /^\s*(?:"[^"]*"|\S+)\s+(?:[!{]|path:)/i.test(tail)) return 'with revision 2, a comment, {braces} or a path: without quotes after the ignore value';
  return undefined;
}

/** The file a "path:<name>" value names; '' when Vertex can't find any for it, as with a space after the colon. */
function listFile(value: string): string | undefined {
  const m = value.match(/^\s*path:(.*)$/i);
  return m ? (/^\s/.test(m[1]) ? '' : m[1].trim()) : undefined;
}

/**
 * tail: the rest of the field's line after its length, from the ignore value on.
 * listFound: whether the values file of a "path:<name>" exists.
 */
export function fieldShape(
  look: WindowLook,
  field: { type: number; values: string[]; lines?: number; tail?: string },
  listFound: (name: string) => boolean = () => true
): FieldShape {
  const has = (flag: number) => (field.type & flag) !== 0;
  const { values, tail = '' } = field;
  const file = values.length ? listFile(values[0]) : undefined;
  const missing = file !== undefined && !(file && listFound(file));
  // Without its file a list is no list. In VXUI other values after it still make one
  const list = missing ? look !== 'only' && values.length > 1
    : values.length > 0
      // VXUI without revision 2 makes a list of anything that follows the ignore value; 'only' just of a comment, {braces} or a path: without quotes
      || (look === 'vxui' && /^\s*\S+\s+\S/.test(tail))
      || (look === 'only' && /^\s*\S+\s+(?:!\s|\{|path:)/i.test(tail));
  const dropdown = list && !has(LOCKED);
  return {
    dropdown,
    extraCols: !dropdown ? 0 : look !== 'only' ? 2 : has(NO_TYPING) ? 3 : 4,
    // Several lines only work with revision 2
    rows: look === 'vxuirev2' && !dropdown ? Math.max(1, field.lines ?? 1) : 1,
    noFrame: look !== 'only' && has(NO_FRAME) && !dropdown,
    required: look !== 'only' && has(REQUIRED),
    listOnly: dropdown && has(NO_TYPING)
  };
}

/** Why Vertex leaves a button out of the form; undefined when it draws it. */
export function buttonNotDrawn(look: WindowLook, button: { kind: 'radio' | 'checkbox' | 'select'; label: string; name?: string }): string | undefined {
  if (button.kind === 'select') return !button.label && look !== 'only' ? 'no label' : undefined;
  if (!button.name) return 'no variable';
  return button.name.length === 1 ? 'the variable has a one-letter name' : undefined;
}

export interface WindowButton {
  name: 'ok' | 'cancel' | 'save' | 'help';
  /** The <name>_label value as written (with quotes or braces); undefined: the default text. */
  label?: string;
}

export interface WindowChrome {
  menu: boolean;
  statusBar: 'NONE' | 'FRAME' | 'DIALOG';
  /** The window's own buttons, in order. */
  buttons: WindowButton[];
  /** They are at the bottom right. */
  bottomButtons: boolean;
  /** They are (also) above the form. */
  topButtons: boolean;
  /** port_size counts. Without vxdbase_winstyle the window always fits its content. */
  sized: boolean;
}

export type FormFont = 'courier' | 'courier-bold' | 'bold' | 'sans' | 'arial';

/** The fonts of an 'only' window: text_font for texts and OK/Cancel, field_font for the form's buttons. VXUI ignores both. */
export function windowFonts(text: string, look: WindowLook): { text: FormFont; field: FormFont } {
  const font = (name: string): FormFont => {
    if (look !== 'only') return 'sans';
    const n = text.match(new RegExp(`^[ \\t]*${name}[ \\t]*=[ \\t]*(\\d+)`, 'im'))?.[1];
    return ({ 3: 'courier-bold', 4: 'bold', 5: 'sans', 6: 'arial' } as Record<string, FormFont>)[n ?? ''] ?? 'courier';
  };
  return { text: font('text_font'), field: font('field_font') };
}

// Pixels per character (hexadecimal) of Microsoft Sans Serif 11, as Windows draws it: characters 32-126 and 160-255
const SANS_WIDTHS = '33576862334633356666666666336666b7778768835769887887787b777353663666663662262866663536685554247';
const SANS_WIDTHS_160 = '33666626394663864633366333468886777777a7777733338888888688888776666666a6666624446666666666666565';

/** How wide a label is, in native pixels: exact for 'sans', and about right for the other fonts. */
export function labelWidth(label: string, font: FormFont): number {
  if (font.startsWith('courier')) return label.length * 7;
  let width = 0;
  for (const c of label) {
    const code = c.charCodeAt(0);
    width += parseInt((code < 160 ? SANS_WIDTHS[code - 32] : SANS_WIDTHS_160[code - 160]) ?? '6', 16);
  }
  return Math.round(width * (font === 'bold' ? 1.35 : 1));
}

/** How wide a push button with a 'sans' label is drawn, in native pixels. VXUI makes it whole columns wide, less a gap. */
export function buttonWidth(look: WindowLook, label: string): number {
  const width = labelWidth(label, 'sans');
  return look === 'only' ? width + 10 : 7 * Math.ceil((width + 14) / 7) - 2;
}

/** A label without quotes or braces is a single word; a comment is none. Undefined when rest starts with something else. */
export function bareLabel(rest: string): string | undefined {
  return rest.match(/^\s*([^\s!"{][^\s]*)/)?.[1];
}

/** An element on the grid: its first column, its width in columns, and what it is. */
export interface PlacedWidth { col: number; cols: number; kind: 'text' | 'field' | 'dropdown' | 'button' | 'check' | 'other'; }

/**
 * The columns of a window without a port_size width. VXUI keeps the same room to the right of the content
 * as there is to the left of it; the others end a few columns after it.
 */
export function automaticCols(look: WindowLook, elements: PlacedWidth[]): number {
  if (!elements.length) return 1;
  const end = (e: PlacedWidth) => e.col + e.cols - 1;
  if (look !== 'only') return Math.ceil(Math.max(...elements.map(end)) + Math.min(...elements.map(e => e.col)) + 1 - 0.2);
  const room = { text: 4, field: 4, dropdown: 1, button: 0, check: 3, other: 0 };
  return Math.ceil(Math.max(...elements.map(e => end(e) + room[e.kind])) - 0.2);
}

/** An element's last row on the grid and what it is; a box ends halfway its last row. */
export interface PlacedEnd { row: number; kind: 'text' | 'check' | 'field' | 'button' | 'dropdown' | 'picture' | 'box' | 'table'; }

/** How far a window without port_size rows goes on below its last row, in native pixels: Vertex ends it at the lowest control. */
export function automaticEnd(elements: PlacedEnd[]): number {
  if (!elements.length) return 0;
  const below = { text: -4, check: -4, field: 0, button: 0, dropdown: 2, picture: 2, box: -9, table: 0 };
  return Math.max(...elements.map(e => e.row * 22 + below[e.kind])) - Math.max(...elements.map(e => e.row)) * 22;
}

/** port_size= rows columns. Of several, Vertex uses the last. */
export function portSize(text: string): { rows: number; cols: number } | undefined {
  const last = [...text.matchAll(/^[ \t]*port_size[ \t]*=[ \t]*(\d+)[ \t]+(\d+)/gim)].pop();
  return last && { rows: Number(last[1]), cols: Number(last[2]) };
}

/** Whether the window has tabs: page_header, or in VXUI any opt_ list for a page. */
export function hasPages(text: string, look: WindowLook): boolean {
  return /^[ \t]*page_header[ \t]*\([ \t]*\d+[ \t]*\)[ \t]*=/im.test(text)
    || (look !== 'only' && /^[ \t]*opt_(?:text|field|pushbutton|button|image|preview)[ \t]*\([ \t]*\d+[ \t]*\)[ \t]*=/im.test(text));
}

export function windowChrome(text: string, look: WindowLook, hasTabs = false): WindowChrome {
  const setting = (name: string) => text.match(new RegExp(`^[ \\t]*${name}[ \\t]*=[ \\t]*("[^"\\r\\n]*"|\\{[^}\\r\\n]*\\}|[^\\s!]+)`, 'im'))?.[1];
  const on = (name: string, byDefault: boolean) => {
    const value = setting(name);
    return value === undefined ? byDefault : !/^0+$/.test(value);
  };
  const names: WindowButton['name'][] = [];
  if (on('ok_button', true)) names.push('ok');
  if (on('cancel_button', true)) names.push('cancel');
  // 'only' windows don't show these two, even when they are switched on
  if (look !== 'only' && on('save_button', false)) names.push('save');
  if (look !== 'only' && on('help_button', false)) names.push('help');
  const styled = setting('vxdbase_winstyle') !== undefined;
  const autoHeight = !portSize(text)?.rows;
  const bar = (setting('status_bar') ?? 'FRAME').toUpperCase();
  return {
    menu: look === 'only' && on('has_pulldowns', true),
    statusBar: look === 'only' || bar === 'NONE' ? 'NONE' : bar === 'DIALOG' ? 'DIALOG' : 'FRAME',
    buttons: names.map(name => ({ name, label: setting(`${name}_label`) })),
    bottomButtons: styled || hasTabs,
    topButtons: look === 'only' && (hasTabs ? !styled || autoHeight : !styled),
    sized: styled
  };
}
