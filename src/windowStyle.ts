// How Vertex draws a form in each window style. Taken from screenshots of the forms in test/native/;
// the sizes and colours that go with it are in the "Window styles" section of media/preview.css.

export type WindowLook = 'only' | 'vxui' | 'vxuirev2';

/** A form without vxdbase_winstyle is drawn as VXUI, as elsewhere in the preview (not checked in Vertex). */
export function windowLook(winstyle: string | undefined, revision: number | undefined): WindowLook {
  if (/^only\b/i.test(winstyle ?? '')) return 'only';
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
  /** The window's own buttons at the bottom right, in order. */
  buttons: WindowButton[];
}

export function windowChrome(text: string, look: WindowLook): WindowChrome {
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
  const bar = (setting('status_bar') ?? 'FRAME').toUpperCase();
  return {
    menu: look === 'only' && on('has_pulldowns', true),
    statusBar: look === 'only' || bar === 'NONE' ? 'NONE' : bar === 'DIALOG' ? 'DIALOG' : 'FRAME',
    buttons: names.map(name => ({ name, label: setting(`${name}_label`) }))
  };
}
