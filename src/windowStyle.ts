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
  /** Only the listed values: the text part is grey. */
  listOnly: boolean;
}

/** Why Vertex leaves a field out of the form; undefined when it draws it. tail: as for fieldShape. */
export function fieldNotDrawn(look: WindowLook, type: number, tail: string): string | undefined {
  if (type === 0 && look !== 'only') return 'type 0 is not drawn';
  const [, quoted, plain] = tail.match(/^\s*(?:"([^"]*)"|(\S*))/) ?? [];
  // A number or a sum; @NAME@ is filled in before Vertex reads the form
  const isValue = (s: string) => /^[-+\d.(][-+*/\d.()]*$/.test(s) || /@\w+@/.test(s);
  // Without revision 2, a list may start where the ignore value should be
  const ok = quoted === undefined ? isValue(plain ?? '') : quoted !== '' && (look !== 'vxuirev2' || isValue(quoted));
  return ok ? undefined : 'ignore value missing or not a number';
}

/** tail: the rest of the field's line after its length, from the ignore value on. */
export function fieldShape(look: WindowLook, field: { type: number; values: string[]; lines?: number; tail?: string }): FieldShape {
  const has = (flag: number) => (field.type & flag) !== 0;
  // VXUI without revision 2 also gives an unlocked field a list when anything, even a comment, follows its ignore value
  const dropdown = field.values.length > 0 || (look === 'vxui' && !has(LOCKED) && /^\s*\S+\s+\S/.test(field.tail ?? ''));
  return {
    dropdown,
    extraCols: !dropdown ? 0 : look !== 'only' ? 2 : has(NO_TYPING) ? 3 : 4,
    // Several lines and "no frame" only work with revision 2
    rows: look === 'vxuirev2' && !dropdown ? Math.max(1, field.lines ?? 1) : 1,
    noFrame: look === 'vxuirev2' && has(NO_FRAME),
    required: look !== 'only' && has(REQUIRED),
    listOnly: look !== 'only' && dropdown && has(NO_TYPING) && !has(LOCKED)
  };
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

// Pixels per character of Microsoft Sans Serif 11, from the space on
const SANS_WIDTHS = '33466A72444634336666666666336666A7788779836769897987787A777333564666663663363966664636686664346';

/** About how wide a label is, in native pixels. The page measures the real width; this is for the automatic size. */
export function labelWidth(label: string, font: FormFont): number {
  if (font.startsWith('courier')) return label.length * 7;
  let width = 0;
  for (const c of label) {
    const w = SANS_WIDTHS[c.charCodeAt(0) - 32] ?? '6';
    width += w === 'A' ? 10 : Number(w);
  }
  return Math.round(width * (font === 'bold' ? 1.35 : 1));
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
