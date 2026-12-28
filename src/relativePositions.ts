// Positions relative to the previous element of the same kind: `text(2)= d1 d0 ...` is one row below
// text(1), in the same column. No VS Code dependency.

const NUMBER = '(d-?\\d+|\\d+)';
const PLACED = new RegExp(`^(\\s*(text|button|pushbutton|image)\\s*(?:\\(\\s*(\\d*)\\s*\\))?\\s*=\\s*)${NUMBER}(\\s+)${NUMBER}(?![\\w.])`, 'i');
// field(n)= NAME type row col ...; NAME is plain, quoted or in angle brackets
const FIELD = new RegExp(`^(\\s*(field)\\s*(?:\\(\\s*(\\d*)\\s*\\))?\\s*=\\s*(?:"[^"]+"|<[^>]+>|[\\w$]+)\\s+[\\d+]+\\s+)${NUMBER}(\\s+)${NUMBER}(?![\\w.])`, 'i');
const HAS_RELATIVE = /^\s*(?:text|button|pushbutton|image|field)\b.*\sd-?\d/im;

interface Placed {
  line: number;
  kind: string;
  /** `kind:index`, or undefined for an element without an index. */
  key?: string;
  /** The line up to the row number, and what stands between row and column. */
  before: string;
  space: string;
  rest: string;
  rowText: string;
  colText: string;
  row: number;
  col: number;
}

const isRelative = (value: string) => /^d/i.test(value);

/** Every element with a position, in file order, with its place on the form. */
function placedElements(lines: string[], known?: Map<string, Placed>): Placed[] {
  const last = new Map<string, Placed>();
  const found: Placed[] = [];
  lines.forEach((text, line) => {
    const m = text.match(PLACED) ?? text.match(FIELD);
    if (!m) return;
    const kind = m[2].toLowerCase() === 'pushbutton' ? 'button' : m[2].toLowerCase();
    const previous = last.get(kind);
    const key = m[3] ? `${kind}:${Number(m[3])}` : undefined;
    const kept = key ? known?.get(key) : undefined;
    const at = (value: string, from: number | undefined, was: number | undefined) =>
      !isRelative(value) ? Number(value) : was ?? (from ?? 0) + Number(value.slice(1));
    const element: Placed = {
      line, kind, key, before: m[1], space: m[5], rest: text.slice(m[0].length), rowText: m[4], colText: m[6],
      row: at(m[4], previous?.row, kept?.row), col: at(m[6], previous?.col, kept?.col),
    };
    last.set(kind, element);
    found.push(element);
  });
  return found;
}

/** The lines with every relative position written as the row and column it stands for. Line numbers stay. */
export function absolutePositions(lines: string[]): string[] {
  if (!HAS_RELATIVE.test(lines.join('\n'))) return lines;
  const out = [...lines];
  for (const e of placedElements(lines)) {
    if (isRelative(e.rowText) || isRelative(e.colText)) out[e.line] = `${e.before}${e.row}${e.space}${e.col}${e.rest}`;
  }
  return out;
}

/**
 * After an edit of a form (`source`, made on its absolutePositions or on the lines themselves), write the
 * positions that were relative as relative again, with the distance they now need. So an edit never moves
 * the elements after the one it changed. The first element of a kind has nothing before it: that one gets
 * plain numbers, and so do new elements.
 */
export function keepRelativePositions(source: string[], edited: string[]): string[] {
  if (!HAS_RELATIVE.test(source.join('\n'))) return edited;
  const known = new Map<string, Placed>();
  for (const e of placedElements(source)) if (e.key && !known.has(e.key)) known.set(e.key, e);
  const out = [...edited];
  const last = new Map<string, Placed>();
  for (const e of placedElements(edited, known)) {
    const was = e.key ? known.get(e.key) : undefined;
    const previous = last.get(e.kind);
    last.set(e.kind, e);
    if (!was) continue;
    const write = (old: string, value: number, from: number | undefined) =>
      isRelative(old) && from !== undefined ? `${old[0]}${value - from}` : String(value);
    const row = write(was.rowText, e.row, previous?.row), col = write(was.colText, e.col, previous?.col);
    if (row !== e.rowText || col !== e.colText) out[e.line] = `${e.before}${row}${e.space}${col}${e.rest}`;
  }
  return out;
}
