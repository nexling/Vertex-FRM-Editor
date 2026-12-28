// What Vertex BD 2026 rejects, leaves out or ignores, as seen with test forms of these kinds in Vertex itself
const test = require('node:test');
const assert = require('node:assert/strict');
const { findProblems } = require('../out/diagnostics.js');
const { encodingProblem } = require('../out/vertexChecks.js');

const STYLES = {
  none: [],
  only: ['vxdbase_winstyle= only'],
  vxui: ['vxdbase_winstyle= VXUI'],
  rev2: ['vxdbase_winstyle= VXUI', 'revision= 2'],
};
const FIRST = 10; // lines before the ones under test

/** Problems on the given lines, "<n> <severity> <message>" with n counted from 1 there, in a form of a window style. */
function check(look, lines, files) {
  const head = [...STYLES[look], 'port_size= 20 60', 'header= "Test"', 'text(1)= 1 1 "a"'];
  while (head.length < FIRST) head.push('');
  return findProblems([...head, ...lines], files)
    .filter(p => p.startLine >= FIRST)
    .map(p => `${p.startLine - FIRST + 1} ${p.severity} ${p.message}`);
}
/** Problems of one field line. */
const field = (look, value, files) => check(look, [`field(1)= ${value}`, look === 'rev2' ? 'group(1)= 0 1 0 1' : 'group(1)= 0 1 1'], files);
const matches = (found, ...expected) => {
  assert.equal(found.length, expected.length, found.join('\n') || 'nothing found');
  expected.forEach((e, n) => assert.match(found[n], e));
};

test('index 0', () => {
  for (const look of ['only', 'vxui', 'rev2']) {
    assert.ok(check(look, ['field(0)= A 1 2 2 5 7']).includes('1 error Vertex does not draw field(0): indexes start at 1'), look);
    matches(check(look, ['button(0)= 2 2 "x" @P P']), /^1 error Vertex does not draw button\(0\)/);
    matches(check(look, ['image(0)= 2 2 3 5 1+2 "a.png"']), /^1 error Vertex rejects image\(0\)/);
  }
  matches(check('vxui', ['text(0)= 2 2 "x"']));
  matches(check('rev2', ['text(0)= 2 2 "x"']), /^1 error Vertex does not draw text\(0\) in VXUI revision 2/);
});

test('field types', () => {
  matches(field('vxui', 'A 1 2 2 5 7'));
  matches(field('only', 'A 0 2 2 5 7'));
  matches(field('vxui', 'A 0 2 2 5 7'), /^1 error .*type 0 in VXUI/);
  matches(field('vxui', 'A 0 1000 1000 5 7'));
  matches(field('vxui', 'A 1+4+4 2 2 5 7'), /^1 warning Vertex adds the type up: 1\+4\+4 is 9/);
  matches(field('vxui', 'A 1+16384+32768 2 2 5 7'), /left-aligned/);
  matches(field('vxui', 'A 1+4+8 2 2 5 7'), /required \(8\) but locked \(4\)/);
  matches(field('vxui', 'A 1+4 2 2 5 7 "x" "y"'), /^1 info .*locked/);
  matches(field('vxui', 'A 1+8192 2 2 5 7'));
  matches(field('vxui', 'A 1+8192 2 2 5 7 "x"'), /No frame \(8192\) does nothing on a dropdown/);
  matches(field('only', 'A 1+8192 2 2 5 7'), /No frame \(8192\) does nothing without/);
  matches(field('vxui', 'A 1+2 2 2 5 7'), /^1 info Typing is off/);
  matches(check('vxui', ['field(1)= $A 1+2 2 2 5 7', 'group(1)= 0 1 1', 'button(1)= 2 9 "x" @PICK(A) P']));
});

test('ignore value and what follows it', () => {
  matches(field('vxui', 'A 1 2 2 5'), /^1 error Vertex rejects this line/);
  matches(field('vxui', 'A 1 2 2 5 abc'), /^1 error .*ignore value missing/);
  for (const look of ['only', 'vxui', 'rev2']) matches(field(look, 'A 1 2 2 5 0x00FFFFFF'));
  matches(field('vxui', 'A 1 2 2 5 7 0'), /^1 warning .*empty dropdown/);
  matches(field('rev2', 'A 1 2 2 5 7 0'));
  for (const list of ['path:types', '{A} {B}']) {
    matches(field('vxui', `A 1 2 2 5 4 ${list}`));
    matches(field('rev2', `A 1 2 2 5 4 ${list}`), /^1 error Vertex does not draw this field: with revision 2/);
  }
  matches(field('vxui', 'A 1 2 2 5|3 7'), /only one line/);
  matches(field('rev2', 'A 1 2 2 5|3 7'));
});

test('values files and images', () => {
  const files = { valuesExist: name => name === 'there', imageExists: name => name === 'there.png' };
  matches(field('vxui', 'A 1 2 2 5 7 "path:there"', files));
  matches(field('rev2', 'A 1 2 2 5 7 "path:there"', files), /^1 info With revision 2/);
  matches(field('vxui', 'A 1 2 2 5 7 "path:gone"', files), /Values file gone not found/);
  matches(field('vxui', 'A 1 2 2 5 7 "path: there"', files), /no space after path:/);
  matches(field('vxui', 'A 1 2 2 5 7 "path:gone"'));
  matches(check('vxui', ['image(1)= 2 2 3 5 1+2 "there.png"', 'image(2)= 6 2 3 5 1+2 "gone.png"'], files), /^2 warning gone\.png not found/);
});

test('positions: row 0 and outside port_size', () => {
  const lines = ['text(2)= 0 5 "x"', 'text(3)= 25 5 "x"', 'text(4)= 2 70 "x"', 'text(5)= 1000 1000 "x"', 'text(6)= 0 0 "x"', 'text(7)= 99 999 "x"'];
  matches(check('vxui', lines), /^1 warning .*row 0/, /^2 warning .*outside port_size= 20 60/, /^3 warning .*outside/);
  matches(check('only', lines));
});

test('buttons', () => {
  matches(check('vxui', [
    'button(1)= 2 2 "a" CHECKBOX', 'button(2)= 3 2 "b" RADIO', 'button(3)= 4 2 "c" CHECKBOX X=1;0',
    'button(4)= 5 2 "d" CHECKBOX PRE~DRILL=1;0', 'button(5)= 6 2 "e" RADIO @REF=B', 'button(6)= 7 2 "f" RADIO CONSTR.PE=PLANE.TOP',
    'button(7)= 8 2 "g" CHECKBOX TAG~PWZ-NOHWF=1;0', 'button(8)= 100 0 "OK" $OK2',
  ]), /^1 error Vertex rejects this checkbox: no variable/, /^2 error Vertex rejects this radio button/, /^3 error .*one-letter/);
  matches(check('only', ['button(8)= 100 0 "OK" $OK2']), /row 100/);
});

test('incomplete lines', () => {
  matches(check('vxui', ['text(2)= 2 2', 'text(3)= 3 "x"', 'button(1)= 4 "x"', 'image(1)= 5 1 "a.png"']),
    /text itself is missing/, /needs a row and a column/, /needs a row and a column/, /an image needs/);
});

test('statements a window style ignores', () => {
  const box = ['text(2)= 2 2 "#[3,10]*"'];
  matches(check('only', box), /prints #\[rows,cols\]\* as text/);
  matches(check('vxui', box));
  const ignored = findProblems(['port_size= 20 60', 'header= "x"', 'text(1)= 1 1 "a"', 'field(1)= A 1 2 2 5 7', 'group(1)= 0 1 1']);
  assert.deepEqual(ignored.map(p => p.message), ['Vertex ignores port_size in a form without vxdbase_winstyle']);
  matches(check('only', ['page_listview(0)= 1 1 5 20 0']), /needs vxdbase_winstyle= VXUI/);
});

test('a tab with nothing on it', () => {
  matches(check('vxui', ['page_header(1)= "A"', 'page_header(2)= "B"', 'opt_text(1)= 1']), /^2 warning Vertex does not show this tab: .* page 2/);
});

test('without revision 2, opt_text counts text lines', () => {
  const lines = ['text(3)= 2 1 "three"', 'text(2)= 3 1 "two"', 'opt_text(1)= 1 2', 'opt_text(2)= 3', 'opt_text(3)= 4'];
  const found = look => check(look, lines).filter(p => /opt_text counts|declared: /.test(p));
  matches(found('vxui'), /^3 warning .*: 2 is Text\(3\) on line 11\. /, /^4 warning .*: 3 is Text\(2\) on line 12\. /, /^5 error Vertex rejects this line: 4 is more than the 3/);
  matches(found('rev2'), /^5 error opt_text refers to text\(s\) that are not declared: 4\. Vertex rejects this line/);
  // The same texts on the tab, whichever way they are read
  matches(check('vxui', ['text(3)= 2 1 "three"', 'text(2)= 3 1 "two"', 'opt_text(1)= 1 2 3']));
  // How many lines count depends on the if
  matches(check('vxui', ['if (A=1) then', 'text(3)= 2 1 "x"', 'endif', 'opt_text(1)= 1 3']));
});

test('other opt_ lists: which missing items Vertex rejects', () => {
  const fields = ['field(1)= A 1 2 2 5 7', 'field(4)= B 1 3 2 5 7', 'group(1)= 0 1 1 4'];
  matches(check('vxui', [...fields, 'opt_field(1)= 1 4 3']), /^4 warning .*not declared: 3$/);
  matches(check('vxui', [...fields, 'opt_field(1)= 1 4 5']), /^4 error .*not declared: 5\. Vertex rejects this line/);
  matches(check('vxui', ['button(1)= 2 2 "x" @P P', 'button(4)= 3 2 "y" @P P', 'opt_button(1)= 1 4 3']), /^3 error .*not declared: 3\. Vertex rejects/);
});

test('the same index in the if and the else part is no duplicate', () => {
  matches(check('vxui', ['if (language=0) then', 'text(2)= 2 1 "x"', 'else', 'text(2)= 2 1 "y"', 'endif']));
  assert.equal(check('vxui', ['text(2)= 2 1 "x"', 'text(2)= 3 1 "y"']).length, 2);
});

test('latin1 form saved as UTF-8', () => {
  const lines = ['charset= latin1', 'text(1)= 1 1 "Höjd"'];
  assert.equal(encodingProblem(lines, 'utf8')?.startLine, 0);
  assert.equal(encodingProblem(lines, 'iso88591'), undefined);
  assert.equal(encodingProblem(lines, undefined), undefined);
  assert.equal(encodingProblem(['charset= latin1', 'text(1)= 1 1 "Hojd"'], 'utf8'), undefined);
  assert.equal(encodingProblem(['charset= utf8', lines[1]], 'utf8'), undefined);
});

test('a trigger before its field', () => {
  const f = n => `field(${n})= A${n} 1 ${n} 2 5 7`;
  const g = look => look === 'rev2' ? 'group(1)= 0 1 0 1 2' : 'group(1)= 0 1 1 2';
  for (const look of ['only', 'vxui', 'rev2']) {
    matches(check(look, ['trigger= 1 a.prg P', f(1), f(2), g(look)]), /^1 error Vertex rejects this line: .* field\(1\) is further down/);
    matches(check(look, [f(1), 'trigger= 2 a.prg P', f(2), g(look)]), /^2 error .* field\(2\) is further down/);
    matches(check(look, [f(1), 'trigger= 1 a.prg P', f(2), g(look)]));
    matches(check(look, ['trigger= $ONSTART a.prg P', f(1), f(2), g(look)]));
  }
});

test('a form without fields', () => {
  const found = lines => findProblems(lines).map(p => `${p.startLine + 1} ${p.severity} ${p.message}`).filter(m => /no fields/.test(m));
  const form = ['! x', 'vxdbase_winstyle= VXUI', 'port_size= 5 20', 'text(1)= 1 1 "a"'];
  matches(found(form), /^2 warning The form has no fields: Vertex does not open/);
  matches(found([...form, '!field(1)= A 1 2 2 5 7']), /^2 warning/);
  matches(found([...form, 'field(1)= A 1 2 2 5 7']));
  matches(found(['text(1)= 1 1 "a"'])); // a fragment, not a form
});

test('listboxbutton_of_field names a field', () => {
  const f = 'field(1)= A 1 2 2 5 7';
  matches(check('vxui', [f, 'group(1)= 0 1 1', 'button(1)= listboxbutton_of_field 1 "STD" @a.prg P']));
  matches(check('vxui', [f, 'group(1)= 0 1 1', 'button(1)= listboxbutton_of_field 5 "STD" @a.prg P']), /^3 warning listboxbutton_of_field refers to field 5, which is not declared/);
});

test('what no style, or only VXUI, does', () => {
  for (const look of ['only', 'vxui', 'rev2']) matches(check(look, ['lock(1)= 1 1']), /^1 warning lock\(\) does nothing/);
  matches(check('only', ['text(2)= 2 2 "\\Rred"']), /^1 info The code \\R .* leaves it out/);
  matches(check('vxui', ['text(2)= 2 2 "\\Rred"']), /^1 info The code \\R .* prints it as text/);
  matches(check('vxui', ['text(2)= 2 2 "a\\Rred"', 'text(3)= 3 2 "\\\\server"']));
  matches(check('only', ['image(1)= 2 2 3 5 1+2 "a.png"'], { imageExists: () => false }), /^1 warning Vertex shows no images here/);
  matches(check('only', ['button(1)= 2 2 -12 "x" @P P']), /^1 warning Vertex shows the negative width/);
  matches(check('vxui', ['button(1)= 2 2 -12 "x" @P P']));
  matches(field('only', 'A 1 2 2 5 0x0000ffff'), /^1 info Vertex shows no background colour/);
  matches(field('rev2', 'A 1 2 2 5 0x0000ffff'));
});
