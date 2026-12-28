// The buttons above the form: option_button= width "label" @PROGRAM flag. No VS Code dependency.

import type { WindowLook } from './windowStyle';

export interface OptionButton {
  /** The label as written, with its quotes or braces. */
  label: string;
  /** Width in columns; undefined: the standard width. */
  cols?: number;
  /** The rest of the statement: what the button runs. */
  action: string;
}

/**
 * The option buttons in the rows Vertex draws them in. NEWROW starts a row in VXUI; a BREAK entry shows
 * nothing there, and an 'only' window draws none of the buttons after the first BREAK.
 */
export function parseOptionButtons(text: string, look: WindowLook): OptionButton[][] {
  const rows: OptionButton[][] = [[]];
  for (const m of text.matchAll(/^[ \t]*option_button[ \t]*(?:\([ \t]*\d*[ \t]*\))?[ \t]*=[ \t]*([^\s"{]+)[ \t]*("[^"\n]*"|\{[^}\n]*\})[ \t]*([^\n]*)/gim)) {
    const action = m[3].trim();
    if (/^BREAK\b/i.test(action)) {
      if (look === 'only') break;
    } else if (/^NEWROW\b/i.test(action)) {
      if (look !== 'only') rows.push([]);
    } else {
      rows[rows.length - 1].push({ label: m[2], cols: /^\d+$/.test(m[1]) && Number(m[1]) > 0 ? Number(m[1]) : undefined, action });
    }
  }
  return rows.filter(row => row.length);
}
