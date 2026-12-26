/**
 * Recognising a Vertex form by its content: for files without a form extension (forms in a
 * Vertex forms folder are often named just "closet"), and before a preview opens by itself.
 */

/** How many lines from the top are looked at. Form headers come first. */
const SCAN_LINES = 200;

/** Top-level form settings that only forms have. */
const FORM_SETTING = /^\s*(port_size|header|vxdbase_winstyle|has_pulldowns|text_font|field_font)\s*=/i;
const ELEMENT_NAME = '^\\s*(?:opt_)?(?:text|field|pushbutton|button|group|image|bgimage|preview|page_header|page_listview|listview)\\s*';
/** An indexed form element such as text(1)= or field(12)=. */
const INDEXED_ELEMENT = new RegExp(ELEMENT_NAME + '\\(\\s*\\d+\\s*\\)\\s*=', 'i');
/** A form element with or without an index: text(1)= or text=. */
const ANY_ELEMENT = new RegExp(ELEMENT_NAME + '(?:\\(\\s*\\d+\\s*\\)\\s*)?=', 'i');

/**
 * True when the text looks like a Vertex form: near the top it has a form setting
 * (port_size=, header=, ...) and at least one indexed element (text(1)=, field(1)=, ...).
 * Both are needed, so a program or a note that mentions one of them is not taken for a form.
 */
export function looksLikeVertexForm(text: string): boolean {
  return hasSettingAndElement(text.split(/\r?\n/, SCAN_LINES), INDEXED_ELEMENT);
}

/**
 * True when a file already known as Vertex FRM has something to preview: a form setting and
 * at least one element, indexed or not, anywhere in the file. Report templates, CSV
 * definitions and background fragments share the extensions but lack one or the other.
 */
export function hasPreviewableForm(text: string): boolean {
  return hasSettingAndElement(text.split(/\r?\n/), ANY_ELEMENT);
}

function hasSettingAndElement(lines: string[], elementPattern: RegExp): boolean {
  let setting = false;
  let element = false;
  for (const line of lines) {
    // \s also matches a byte order mark, so one before the first line does no harm
    if (!setting && FORM_SETTING.test(line)) setting = true;
    else if (!element && elementPattern.test(line)) element = true;
    if (setting && element) return true;
  }
  return false;
}

/** True when the file name has no extension ("closet", not "closet.txt"). Leading dots don't count. */
export function hasNoExtension(fileName: string): boolean {
  const base = fileName.split(/[\\/]/).pop() ?? '';
  return !base.replace(/^\.+/, '').includes('.');
}
