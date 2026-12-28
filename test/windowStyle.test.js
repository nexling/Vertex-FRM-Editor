const test = require('node:test');
const assert = require('node:assert/strict');
const { windowLook, lookHeader, fieldNotDrawn, fieldShape, windowChrome } = require('../out/windowStyle.js');

test('the look follows vxdbase_winstyle and revision', () => {
  assert.equal(windowLook('only', undefined), 'only');
  assert.equal(windowLook('ONLY', 2), 'only');
  assert.equal(windowLook('VXUI', undefined), 'vxui');
  assert.equal(windowLook('VXUI', 1), 'vxui');
  assert.equal(windowLook('vxui', 2), 'vxuirev2');
  assert.equal(windowLook(undefined, undefined), 'vxui');
  assert.deepEqual(lookHeader('vxuirev2'), ['vxdbase_winstyle= VXUI', 'revision= 2']);
  assert.deepEqual(lookHeader('only'), ['vxdbase_winstyle= only']);
});

test('fields: lists, lines, frame', () => {
  const shape = (look, type, values = [], lines, tail = '7') => fieldShape(look, { type, values, lines, tail });
  // Plain VXUI: a list when something follows the ignore value, but not on locked fields
  const tailed = (look, type, tail) => shape(look, type, [], undefined, tail);
  for (const tail of ['', '4', '-1', '4.2', '4  \r']) assert.equal(tailed('vxui', 1, tail).dropdown, false, tail);
  for (const tail of ['7 0', '4 0', '4 ! comment', '4 ""']) assert.equal(tailed('vxui', 1, tail).dropdown, true, tail);
  assert.equal(tailed('vxui', 1, '7').extraCols, 0);
  assert.equal(tailed('vxui', 1, '7 0').extraCols, 2);
  assert.equal(tailed('vxui', 1 + 4, '7 0').dropdown, false);
  assert.equal(tailed('vxuirev2', 1, '7 0').dropdown, false);
  assert.equal(shape('only', 1).extraCols, 0);
  assert.equal(shape('only', 1, ['a']).extraCols, 4);
  assert.equal(shape('only', 1 + 2, ['a']).extraCols, 3);
  // Several lines and no frame: revision 2 only
  assert.deepEqual(['only', 'vxui', 'vxuirev2'].map(l => shape(l, 1, [], 3).rows), [1, 1, 3]);
  assert.deepEqual(['only', 'vxui', 'vxuirev2'].map(l => shape(l, 1 + 8192).noFrame), [false, false, true]);
  assert.deepEqual(['only', 'vxui', 'vxuirev2'].map(l => shape(l, 1 + 8).required), [false, true, true]);
  assert.equal(shape('vxuirev2', 1 + 2, ['a']).listOnly, true);
});

test('fields Vertex does not draw', () => {
  const drawn = (type, tail) => ['only', 'vxui', 'vxuirev2'].map(l => fieldNotDrawn(l, type, tail) === undefined);
  assert.deepEqual(drawn(0, ' 7'), [true, false, false]);
  for (const type of [1, 2, 4, 8, 4096]) assert.deepEqual(drawn(type, ' 7'), [true, true, true]);
  for (const tail of [' -1', ' 3+4', ' 4.2', ' "7"', ' 7 "A"', ' 7 0', ' @IGNORE@']) assert.deepEqual(drawn(1, tail), [true, true, true], tail);
  for (const tail of ['', '  ', ' ! note', ' abc', ' {7}', ' $V0', ' "" "B"', ' 7!x']) assert.deepEqual(drawn(1, tail), [false, false, false], tail);
  // A list in place of the ignore value
  assert.deepEqual(drawn(1, ' "A" "B"'), [true, true, false]);
});

test('menu, status bar and the window\'s own buttons', () => {
  const names = c => c.buttons.map(b => b.name).join(' ');
  const all = 'save_button= 1\nhelp_button= 1';
  assert.deepEqual(windowChrome('', 'only'), { menu: true, statusBar: 'NONE', buttons: [{ name: 'ok', label: undefined }, { name: 'cancel', label: undefined }] });
  assert.equal(windowChrome('has_pulldowns= 0 ! none', 'only').menu, false);
  assert.equal(windowChrome('has_pulldowns= 1', 'vxui').menu, false);
  assert.equal(names(windowChrome(all, 'only')), 'ok cancel');
  assert.equal(names(windowChrome(all, 'vxui')), 'ok cancel save help');
  assert.equal(names(windowChrome('!ok_button= 0\r\ncancel_button = 0\r\n', 'vxui')), 'ok');
  assert.equal(windowChrome('ok_label= "Go on"', 'vxui').buttons[0].label, '"Go on"');
  assert.equal(windowChrome('status_bar=NONE !·style', 'vxui').statusBar, 'NONE');
  assert.equal(windowChrome('status_bar= dialog', 'vxui').statusBar, 'DIALOG');
  assert.equal(windowChrome('', 'vxuirev2').statusBar, 'FRAME');
});
