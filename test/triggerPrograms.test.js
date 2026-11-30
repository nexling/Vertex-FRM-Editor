const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  cleanProgramName, findProgram, listPrograms, customFolderOf, programRootsForForm, newProgramPath, programSearchDirs
} = require('../out/triggerPrograms.js');

// A small vxbd tree: customx and system, each with macros/triggers, macros and sysprogs
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'frm-trig-'));
const custom = path.join(base, 'customx');
const system = path.join(base, 'system');
const put = (rel, text = '') => {
  const p = path.join(base, ...rel.split('/'));
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
  return p;
};
const form = put('customx/forms/closet');
put('customx/sysprogs/closetfixer.prg');
put('system/sysprogs/closetfixer.prg');
put('system/sysprogs/onlysys.prg');
put('customx/macros/triggers/updateArea');
put('customx/macros/triggers/updaterok.prg');
put('customx/macros/DOOR_MODIFY');
put('system/macros/triggers/plywood_adapt.prg');
put('system/sysprogs/dbdemo/dbdemo00_trig.prg');
put('system/sysprogs/notes.txt');
const roots = [custom, system];
test.after(() => fs.rmSync(base, { recursive: true, force: true }));

test('the name loses its arguments, and $ names have no program', () => {
  assert.equal(cleanProgramName('updaterok.prg(1)'), 'updaterok.prg');
  assert.equal(cleanProgramName(' modheight() '), 'modheight');
  assert.equal(cleanProgramName('$DUMMY'), undefined);
  assert.equal(cleanProgramName(''), undefined);
  assert.equal(cleanProgramName('door_prop'), 'door_prop');
});

test('folders are searched custom first: macros/triggers, macros, sysprogs', () => {
  assert.deepEqual(programSearchDirs(roots).map(d => path.relative(base, d).split(path.sep).join('/')), [
    'customx/macros/triggers', 'customx/macros', 'customx/sysprogs',
    'system/macros/triggers', 'system/macros', 'system/sysprogs'
  ]);
});

test('a program in sysprogs is found, the custom copy before the system one', () => {
  assert.equal(findProgram('closetfixer.prg', roots), path.join(custom, 'sysprogs', 'closetfixer.prg'));
  assert.equal(findProgram('onlysys.prg', roots), path.join(system, 'sysprogs', 'onlysys.prg'));
});

test('arguments are dropped and names match ignoring case, without adding .prg', () => {
  assert.equal(findProgram('updaterok.prg(2)', roots), path.join(custom, 'macros', 'triggers', 'updaterok.prg'));
  assert.equal(findProgram('updatearea', roots), path.join(custom, 'macros', 'triggers', 'updateArea'));
  assert.equal(findProgram('door_modify', roots), path.join(custom, 'macros', 'DOOR_MODIFY'));
  assert.equal(findProgram('updaterok', roots), undefined);
});

test('subpaths are followed below each search folder, with either slash', () => {
  assert.equal(findProgram('triggers/plywood_adapt.prg', roots), path.join(system, 'macros', 'triggers', 'plywood_adapt.prg'));
  assert.equal(findProgram('DBDEMO\\dbdemo00_trig.prg', roots), path.join(system, 'sysprogs', 'dbdemo', 'dbdemo00_trig.prg'));
  assert.equal(findProgram('../system/sysprogs/onlysys.prg', roots), undefined);
});

test('$ names and missing programs find nothing', () => {
  assert.equal(findProgram('$DUMMY', roots), undefined);
  assert.equal(findProgram('ClearNull.prg', roots), undefined);
});

test('the dialog lists .prg files from all search folders once each', () => {
  assert.deepEqual(listPrograms(roots), ['closetfixer.prg', 'onlysys.prg', 'plywood_adapt.prg', 'updaterok.prg']);
});

test("a form's roots are its own custom folder, then the system folder beside it", () => {
  assert.equal(customFolderOf(form), custom);
  assert.deepEqual(programRootsForForm(form, [path.join(base, 'customother')], []), [custom, system]);
  assert.deepEqual(programRootsForForm(form, [], ['S']), [custom, 'S']);
  const outside = path.join(base, 'elsewhere', 'f.frm');
  assert.deepEqual(programRootsForForm(outside, [custom], []), [custom, system]);
});

test('a new program goes in macros/triggers with its subpath and no added extension', () => {
  assert.equal(newProgramPath(custom, 'dbdemo/new_trig.prg(1)'), path.join(custom, 'macros', 'triggers', 'dbdemo', 'new_trig.prg'));
  assert.equal(newProgramPath(custom, 'mymacro'), path.join(custom, 'macros', 'triggers', 'mymacro'));
  assert.equal(newProgramPath(custom, '../evil'), undefined);
  assert.equal(newProgramPath(custom, '$DUMMY'), undefined);
});
