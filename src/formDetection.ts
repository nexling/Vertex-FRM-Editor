/**
 * Recognising a Vertex form by its content, for files without a form extension
 * (forms in a Vertex forms folder are often named just "closet").
 */

/** How many lines from the top are looked at. Form headers come first. */
const SCAN_LINES = 200;

/** Top-level form settings that only forms have. */
const FORM_SETTING = /^\s*(port_size|header|vxdbase_winstyle|has_pulldowns|text_font|field_font)\s*=/i;
/** An indexed form element such as text(1)= or field(12)=. */
const ELEMENT = /^\s*(?:opt_)?(text|field|pushbutton|button|group|image|bgimage|preview|page_header|page_listview|listview)\s*\(\s*\d+\s*\)\s*=/i;

/**
 * True when the text looks like a Vertex form: near the top it has a form setting
 * (port_size=, header=, ...) and at least one indexed element (text(1)=, field(1)=, ...).
 * Both are needed, so a program or a note that mentions one of them is not taken for a form.
 */
export function looksLikeVertexForm(text: string): boolean {
  let setting = false;
  let element = false;
  const lines = text.replace(/^﻿/, '').split(/\r?\n/, SCAN_LINES);
  for (const line of lines) {
    if (!setting && FORM_SETTING.test(line)) setting = true;
    else if (!element && ELEMENT.test(line)) element = true;
    if (setting && element) return true;
  }
  return false;
}

/** True when the file name has no extension ("closet", not "closet.txt"). Leading dots don't count. */
export function hasNoExtension(fileName: string): boolean {
  const base = fileName.split(/[\\/]/).pop() ?? '';
  return !base.replace(/^\.+/, '').includes('.');
}
