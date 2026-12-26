import * as fs from 'fs';
import * as path from 'path';

/**
 * Where trigger programs live, and how a trigger's program name finds its file.
 *
 * Each root (a custom folder or the system folder) is searched in this order:
 * macros/triggers, macros, sysprogs. Custom roots come before system, so a
 * custom copy overrides the system one.
 */
export const PROGRAM_SUBDIRS: readonly string[][] = [['macros', 'triggers'], ['macros'], ['sysprogs']];

/**
 * The file part of a trigger's program: everything before "(" (arguments), trimmed.
 * Undefined for an empty name or a $ name such as $DUMMY. No extension is added.
 */
export function cleanProgramName(raw: string | undefined): string | undefined {
  const name = (raw ?? '').replace(/\(.*$/s, '').trim();
  if (!name || name.startsWith('$')) return undefined;
  return name;
}

/** The name's path segments ("dbdemo/x.prg" or "pdm\x.prg"); undefined when it climbs out or is absolute. */
function segmentsOf(name: string): string[] | undefined {
  if (/^[\\/]/.test(name) || /^[a-z]:/i.test(name)) return undefined;
  const segs = name.split(/[\\/]+/).filter(s => s && s !== '.');
  if (!segs.length || segs.includes('..')) return undefined;
  return segs;
}

/** The folders searched for programs, in search order. */
export function programSearchDirs(roots: string[]): string[] {
  return roots.flatMap(root => PROGRAM_SUBDIRS.map(sub => path.join(root, ...sub)));
}

/** The entry in dir named name ignoring case, preferring an exact match. */
function entryIgnoreCase(dir: string, name: string, wantDir: boolean): string | undefined {
  let entries: fs.Dirent[];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return undefined; }
  const fits = (e: fs.Dirent) => (wantDir ? e.isDirectory() : e.isFile());
  const wanted = name.toLowerCase();
  const hit = entries.find(e => e.name === name && fits(e)) ?? entries.find(e => e.name.toLowerCase() === wanted && fits(e));
  return hit ? path.join(dir, hit.name) : undefined;
}

/**
 * The file a trigger's program name points to, or undefined. Arguments are dropped,
 * subpaths are followed below each search folder, and names match ignoring case.
 */
export function findProgram(raw: string | undefined, roots: string[]): string | undefined {
  const name = cleanProgramName(raw);
  const segs = name && segmentsOf(name);
  if (!segs) return undefined;
  for (const dir of programSearchDirs(roots)) {
    let cur: string | undefined = dir;
    for (let i = 0; cur && i < segs.length; i++) cur = entryIgnoreCase(cur, segs[i], i < segs.length - 1);
    if (cur) return cur;
  }
  return undefined;
}

/** The .prg files directly in the search folders, without duplicates (ignoring case), sorted. */
export function listPrograms(roots: string[]): string[] {
  const seen = new Map<string, string>();
  for (const dir of programSearchDirs(roots)) {
    let entries: fs.Dirent[];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of entries) {
      if (!e.isFile() || !e.name.toLowerCase().endsWith('.prg')) continue;
      const key = e.name.toLowerCase();
      if (!seen.has(key)) seen.set(key, e.name);
    }
  }
  // One collator: localeCompare with options builds the comparison anew for every pair
  return [...seen.values()].sort(new Intl.Collator(undefined, { sensitivity: 'base' }).compare);
}

/** The custom folder (name starting with "custom") that holds the file, if any. */
export function customFolderOf(file: string): string | undefined {
  let dir = path.dirname(path.resolve(file));
  for (;;) {
    if (path.basename(dir).toLowerCase().startsWith('custom')) return dir;
    const up = path.dirname(dir);
    if (up === dir) return undefined;
    dir = up;
  }
}

/**
 * The roots to search for a form's programs: the form's own custom folder (or the
 * fallback custom folders when it isn't in one), then the system folders. With no
 * system folder given, the "system" folder beside the custom folder is used when it exists.
 */
export function programRootsForForm(formFile: string, fallbackCustom: string[], systemDirs: string[]): string[] {
  const own = customFolderOf(formFile);
  const customs = own ? [own] : fallbackCustom;
  let systems = systemDirs;
  if (!systems.length) {
    systems = [...new Set(customs.map(c => path.join(path.dirname(c), 'system')))]
      .filter(s => { try { return fs.statSync(s).isDirectory(); } catch { return false; } });
  }
  return [...customs, ...systems];
}

/**
 * Where a new program named raw is created: <customRoot>/macros/triggers/<name>,
 * keeping a subpath. Undefined for a name that can't be a file there.
 */
export function newProgramPath(customRoot: string, raw: string | undefined): string | undefined {
  const name = cleanProgramName(raw);
  const segs = name && segmentsOf(name);
  return segs ? path.join(customRoot, ...PROGRAM_SUBDIRS[0], ...segs) : undefined;
}
