// Checks an FRM file for problems. No VS Code dependency.
import { backgroundProblems } from './backgrounds';
import { EXO_FIELD, flagValue } from './listview';
import { FileLookup, vertexProblems } from './vertexChecks';
import {
  buttonSpellings, exclusiveBranches, firstLineValue, groupFixedValues, ifBranches, ItemKind, itemPosition, itemsOf, listTokens, optListKind,
  parseStatements, referenceTokens, Statement,
} from './frmStatements';

export const MIXED_BUTTONS = 'mixed-buttons';

export interface Problem {
  startLine: number;
  endLine: number;
  severity: 'error' | 'warning' | 'info';
  message: string;
  code?: string;
}

const KINDS: ItemKind[] = ['text', 'field', 'button', 'image', 'bgimage', 'preview'];

/** Header statements with a required value format. */
const HEADER_CHECKS: Record<string, { value: RegExp; message: string }> = {
  port_size: { value: /^\s*\d+\s+\d+/, message: 'port_size must be followed by = and two numbers' },
  text_font: { value: /^\s*\d+/, message: 'text_font must be followed by = and a number' },
  field_font: { value: /^\s*\d+/, message: 'field_font must be followed by = and a number' },
  vxdbase_winstyle: { value: /^\s*(only|VXUI)/i, message: 'vxdbase_winstyle must be followed by = and either "only" or "VXUI"' },
  header: { value: /^\s*(".*"|{.*})/, message: 'header must be followed by = and a string or {value}' },
};

function describe(s: Statement): string {
  return `${s.keyword[0].toUpperCase()}${s.keyword.slice(1)}(${s.index})`;
}

/** What Vertex does with several items of one index. Seen in Vertex BD; the others weren't tested. */
function duplicateEffect(kind: ItemKind, revision2: boolean): { severity: 'error' | 'warning'; effect: string } {
  if (kind === 'button') return { severity: 'error', effect: '. Vertex only draws the first one' };
  if (kind === 'text' && !revision2) return { severity: 'warning', effect: '. Vertex draws them all, but with revision 2 only the last one' };
  if (kind === 'text' || kind === 'field' || kind === 'image') return { severity: 'error', effect: '. Vertex only draws the last one' };
  return { severity: 'error', effect: '' };
}

export function findProblems(lines: string[], files: FileLookup = {}): Problem[] {
  const problems: Problem[] = [];
  const report = (s: Statement, severity: Problem['severity'], message: string, code?: string) =>
    problems.push({ startLine: s.startLine, endLine: s.endLine, severity, message, code });

  const statements = parseStatements(lines);
  const groupFixed = groupFixedValues(lines, statements);
  const branches = ifBranches(lines);
  const references = (s: Statement, kind: ItemKind) => referenceTokens(lines, s, kind, groupFixed).map(t => Number(t.text));
  // List view: the indexes of the non-exo fields, which are table columns
  const listForm = statements.some(s => s.keyword === 'page_listview' && s.valueStart >= 0);
  const columnIndexes = new Set(listForm
    ? itemsOf(statements, 'field').filter(s => s.index !== undefined && !isExoField(lines, s)).map(s => s.index)
    : []);

  for (const s of statements) {
    const check = HEADER_CHECKS[s.keyword];
    if (check && !check.value.test(firstLineValue(lines, s))) report(s, 'error', check.message);
  }

  for (const s of itemsOf(statements, 'bgimage')) {
    for (const p of backgroundProblems(lines, s, files.imageExists)) report(s, p.severity, p.message);
  }

  for (const kind of KINDS) {
    const items = itemsOf(statements, kind);
    const indexed = items.filter(s => s.index !== undefined);
    const declared = new Set(indexed.map(s => s.index));
    // Lines without an index may be what a number refers to, so it can't be called missing
    const canBeMissing = indexed.length === items.length;

    // Same index twice. button(3) + pushbutton(3) is only reported as a mix
    const byName = new Map<string, Statement[]>();
    for (const s of indexed) {
      const name = `${s.keyword}(${s.index})`;
      byName.set(name, [...(byName.get(name) ?? []), s]);
    }
    for (const named of byName.values()) {
      for (const s of named) {
        // The same item in the if and the else part is one item
        const same = named.filter(x => x === s || !exclusiveBranches(branches[x.startLine], branches[s.startLine]));
        if (same.length < 2) continue;
        const { severity, effect } = duplicateEffect(kind, groupFixed === 3);
        report(s, severity, `${describe(s)} is declared more than once (lines ${same.map(x => x.startLine + 1).join(', ')})${effect}`);
      }
    }

    // Lists and triggers that refer to items that don't exist
    for (const s of statements) {
      const missing = canBeMissing ? [...new Set(references(s, kind))].filter(n => n > 0 && !declared.has(n)) : [];
      // Which texts a list names is a question of their order; see textListProblems
      if (!missing.length || (s.keyword === 'opt_text' && groupFixed !== 3)) continue;
      if (s.keyword === 'group') {
        report(s, 'error', `Field(s) ${missing.join(', ')} referenced in group but not declared`);
      } else if (/^(push)?button$/.test(s.keyword)) {
        report(s, 'warning', `listboxbutton_of_field refers to field ${missing.join(', ')}, which is not declared`);
      } else if (optListKind(s.keyword)) {
        // Vertex lets a number pass that is below the highest index (fields, texts) or the lowest one (the others)
        const limit = (kind === 'field' || kind === 'text' ? Math.max : Math.min)(...[...declared].map(Number));
        const tested = kind !== 'bgimage' && kind !== 'preview';
        const rejected = tested && (!declared.size || missing.some(n => n > limit));
        report(s, rejected || !tested ? 'error' : 'warning', `${s.keyword} refers to ${kind}(s) that are not declared: ${missing.join(', ')}${rejected ? '. Vertex rejects this line.' : ''}`);
      } else {
        report(s, 'warning', `${s.keyword} refers to ${kind}(s) that are not declared: ${missing.join(', ')}. Vertex rejects this line.`);
      }
    }

    // Items on no tab, once the form has any tab list of that kind
    const onTabs = new Set(statements.filter(s => optListKind(s.keyword) === kind).flatMap(s => references(s, kind)));
    // Backgrounds are normally on every tab
    if (onTabs.size && kind !== 'bgimage') {
      for (const s of indexed) {
        if (onTabs.has(s.index!)) continue;
        const pos = itemPosition(lines, s);
        const hidden = pos && (pos.row === 1000 || pos.col === 1000);
        const bottomBar = kind === 'button' && pos?.row === 100;
        // In a list view, a column on no opt_field list is on every page, as intended
        // and its heading goes with it
        const everyPageColumn = (kind === 'field' || kind === 'text') && columnIndexes.has(s.index!);
        if (!hidden && !bottomBar && !everyPageColumn) {
          report(s, 'info', `${describe(s)} is declared but not assigned to any tab using opt_${s.keyword}, so it is on every tab`);
        }
      }
    }
  }

  const fields = itemsOf(statements, 'field');
  const groups = statements.filter(s => s.keyword === 'group' && s.valueStart >= 0);
  if (fields.length && !groups.length) {
    report(fields[0], 'info', 'Fields declared but no corresponding group statement found');
  } else {
    const grouped = new Set(groups.flatMap(s => references(s, 'field')));
    for (const s of fields) {
      if (s.index !== undefined && !grouped.has(s.index)) {
        report(s, 'error', `${describe(s)} is declared but not referenced in any group`);
      }
    }
  }

  listviewProblems(lines, statements, report);
  if (groupFixed !== 3) textListProblems(lines, statements, branches, report);
  vertexProblems(lines, statements, files, report);

  if (buttonSpellings(statements).mixed) {
    for (const s of statements) {
      if (s.valueStart < 0 || (s.keyword !== 'pushbutton' && s.keyword !== 'opt_pushbutton')) continue;
      report(s, 'error', 'The form has both button and pushbutton: Vertex rejects the ones it reads last. Convert all pushbuttons to buttons.', MIXED_BUTTONS);
    }
  }

  return problems.sort((a, b) => a.startLine - b.startLine);
}

/**
 * Without revision 2, opt_text counts the text lines above it instead of reading their indexes: 3 is the third text
 * line, whatever its index. It goes unnoticed as long as a tab gets the same texts either way.
 */
function textListProblems(lines: string[], statements: Statement[], branches: string[][], report: (s: Statement, severity: Problem['severity'], message: string) => void): void {
  const texts = itemsOf(statements, 'text');
  // How many lines count is not known when some depend on an if
  if (texts.some(s => s.index === undefined || branches[s.startLine].length)) return;
  for (const s of statements) {
    if (s.keyword !== 'opt_text' || s.valueStart < 0) continue;
    const above = texts.filter(t => t.startLine < s.startLine);
    const numbers = [...new Set(listTokens(lines, s).map(t => Number(t.text)))].filter(n => n > 0);
    const beyond = numbers.filter(n => n > above.length);
    // The same texts in another order make no difference
    const other = numbers.filter(n => n <= above.length && !numbers.includes(above[n - 1].index!));
    if (beyond.length) {
      report(s, 'error', `Vertex rejects this line: ${beyond.join(', ')} is more than the ${above.length} text line(s) above it. Without revision 2, opt_text counts text lines and does not read their indexes.`);
    } else if (other.length) {
      const [n] = other;
      const t = above[n - 1];
      report(s, 'warning', `Without revision 2, opt_text counts text lines and does not read their indexes: ${n} is ${describe(t)} on line ${t.startLine + 1}${other.length > 1 ? `, and ${other.length - 1} more differ` : ''}. Number the texts 1, 2, 3 ... in file order.`);
    }
  }
}

/** Field type has +4096. */
function isExoField(lines: string[], s: Statement): boolean {
  const m = firstLineValue(lines, s).match(/^\s*(?:"[^"]*"|<[^>]*>|\S+)\s+([\d+]+)/);
  return !!m && (flagValue(m[1]) & EXO_FIELD) !== 0;
}

/** page_listview(page)= srow scol nrow ncol mode: five numbers, a page that exists, each page once. */
function listviewProblems(lines: string[], statements: Statement[], report: (s: Statement, severity: Problem['severity'], message: string) => void): void {
  const listviews = statements.filter(s => s.keyword === 'page_listview' && s.valueStart >= 0);
  if (!listviews.length) return;
  const pages = new Set(statements.filter(s => s.keyword === 'page_header' && s.index !== undefined).map(s => s.index));
  const byPage = new Map<number, Statement[]>();
  for (const s of listviews) {
    const values = listTokens(lines, s).map(t => t.text);
    // The mode is a sum of bits, e.g. 1+2
    if (values.length !== 5 || !values.slice(0, 4).every(v => /^\d+$/.test(v)) || !/^\d+(\+\d+)*$/.test(values[4])) {
      report(s, 'error', 'page_listview needs 5 numbers: srow scol nrow ncol mode');
    }
    if (s.index === undefined) {
      report(s, 'error', 'page_listview needs a page number: page_listview(0) for every page, or the index of a page_header');
      continue;
    }
    if (s.index !== 0 && !pages.has(s.index)) {
      report(s, 'warning', `page_listview(${s.index}) is for a page that does not exist: there is no page_header(${s.index}). Use 0 for every page.`);
    }
    byPage.set(s.index, [...(byPage.get(s.index) ?? []), s]);
  }
  for (const same of byPage.values()) {
    if (same.length < 2) continue;
    for (const s of same) {
      report(s, 'error', `Page_listview(${s.index}) is declared more than once (lines ${same.map(x => x.startLine + 1).join(', ')})`);
    }
  }
}
