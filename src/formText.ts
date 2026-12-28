// Texts in braces ({KEY}, {KEY "default"}, {TIP~KEY}, {KEY+": "}) and the values a form sets for them itself.
// No VS Code dependency.

/** The language of the catalogue the preview reads (userprompt1.xml). */
const LANGUAGE = 1;

/** `set KEY "text"` lines of a form, as they apply in the preview's language. */
export function formStrings(text: string): Record<string, string> {
  const found: Record<string, string> = {};
  if (!/^\s*set\s/im.test(text)) return found;
  // Whether each open if block's current branch counts, and whether one of its branches already did
  const blocks: Array<{ on: boolean; done: boolean }> = [];
  // Conditions on anything but the language can't be known: their first branch counts
  const holds = (condition: string) => {
    const m = condition.match(/^\s*\(?\s*language\s*=\s*(\d+)\s*\)?\s*$/i);
    return m ? Number(m[1]) === LANGUAGE : true;
  };
  for (const line of text.split(/\r?\n/)) {
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^\s*(else\s+)?if\b(.*?)\bthen\b/i))) {
      if (m[1] && blocks.length) {
        const block = blocks[blocks.length - 1];
        block.on = !block.done && holds(m[2]);
        block.done ||= block.on;
      } else {
        const on = holds(m[2]);
        blocks.push({ on, done: on });
      }
    } else if (/^\s*else\b/i.test(line)) {
      const block = blocks[blocks.length - 1];
      if (block) { block.on = !block.done; block.done = true; }
    } else if (/^\s*endif\b/i.test(line)) {
      blocks.pop();
    } else if ((m = line.match(/^\s*set\s+([$\w]+)\s*=?\s*"([^"]*)"/i)) && blocks.every(b => b.on)) {
      found[m[1]] = m[2];
    }
  }
  return found;
}

/**
 * What a brace expression shows: pieces joined by +, each a "literal", a KEY, or a KEY "text for when
 * there is no such key". An unknown key without a text shows as {KEY}, as in Vertex.
 */
export function braceText(expr: string, lookup: (key: string) => string | undefined): string {
  const pieces = expr.match(/(?:"[^"]*"|[^"+])+/g) ?? [];
  return pieces.map(piece => {
    const [, key, , fallback] = piece.trim().match(/^([^"]*?)\s*("([^"]*)")?$/) ?? [];
    if (key === undefined) return piece.trim();
    return !key ? fallback ?? '' : lookup(key) ?? fallback ?? `{${key}}`;
  }).join('');
}
