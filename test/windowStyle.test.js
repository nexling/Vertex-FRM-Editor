const test = require('node:test');
const assert = require('node:assert/strict');
const { windowLook, lookHeader, fieldNotDrawn, fieldShape, windowChrome, portSize, hasPages, automaticCols, automaticEnd, windowFonts, buttonNotDrawn, labelWidth, buttonWidth, bareLabel } = require('../out/windowStyle.js');

test('the look follows vxdbase_winstyle and revision', () => {
  assert.equal(windowLook('only', undefined), 'only');
  assert.equal(windowLook('ONLY', 2), 'only');
  assert.equal(windowLook('VXUI', undefined), 'vxui');
  assert.equal(windowLook('VXUI', 1), 'vxui');
  assert.equal(windowLook('vxui', 2), 'vxuirev2');
  assert.equal(windowLook(undefined, undefined), 'only');
  assert.equal(windowLook(undefined, 2), 'only');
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
  // Several lines: revision 2 only. No frame: not in 'only', and not on a list
  assert.deepEqual(['only', 'vxui', 'vxuirev2'].map(l => shape(l, 1, [], 3).rows), [1, 1, 3]);
  assert.deepEqual(['only', 'vxui', 'vxuirev2'].map(l => shape(l, 1 + 8192).noFrame), [false, true, true]);
  assert.equal(shape('vxui', 1 + 8192, ['a']).noFrame, false);
  assert.deepEqual(['only', 'vxui', 'vxuirev2'].map(l => shape(l, 1 + 8).required), [false, true, true]);
  assert.equal(shape('vxuirev2', 1 + 2, ['a']).listOnly, true);
  // A locked field is never a list
  for (const look of ['only', 'vxui', 'vxuirev2']) assert.deepEqual([shape(look, 1 + 4, ['a']).dropdown, shape(look, 1 + 4, ['a']).extraCols], [false, 0]);
  // 'only' makes a list of a comment, if a space follows the !
  assert.deepEqual(['7 ! note', '7 !note', '7 0'].map(tail => tailed('only', 1, tail).dropdown), [true, false, false]);
});

test('a list from a values file', () => {
  const list = (look, ...values) => fieldShape(look, { type: 1, values, tail: ' 7 ' + values.map(v => `"${v}"`).join(' ') }, name => name === 'here').dropdown;
  for (const look of ['only', 'vxui', 'vxuirev2']) {
    assert.equal(list(look, 'path:here'), true, look);
    assert.equal(list(look, 'path:gone'), false, look);
    assert.equal(list(look, 'path: here'), false, look);
    assert.equal(list(look, 'one', 'path:gone'), true, look);
  }
  assert.deepEqual(['only', 'vxui'].map(look => list(look, 'path:gone', 'one')), [false, true]);
});

test('buttons Vertex does not draw', () => {
  const drawn = (look, kind, label, name) => buttonNotDrawn(look, { kind, label, name }) === undefined;
  for (const look of ['only', 'vxui', 'vxuirev2']) {
    assert.equal(drawn(look, 'checkbox', 'A', 'HH'), true);
    assert.equal(drawn(look, 'checkbox', '', 'HH'), true);
    assert.equal(drawn(look, 'radio', 'A', 'H'), false);
    assert.equal(drawn(look, 'checkbox', 'A', undefined), false);
    assert.equal(drawn(look, 'select', 'A', 'H'), true);
  }
  assert.deepEqual(['only', 'vxui'].map(look => drawn(look, 'select', '')), [true, false]);
});

test('label and button widths', () => {
  assert.equal(labelWidth('SOB-TEXT', 'sans'), 53);
  assert.equal(labelWidth('abc', 'courier'), 21);
  assert.equal(buttonWidth('vxui', 'SOB-TEXT'), 68);
  assert.equal(buttonWidth('only', 'SOB-TEXT'), 63);
});

test('a label without quotes is one word', () => {
  assert.equal(bareLabel('  @NAME@ rest'), '@NAME@');
  for (const rest of ['', '  ! note', '"a"', '{A}']) assert.equal(bareLabel(rest), undefined);
});

test('fields Vertex does not draw', () => {
  const drawn = (type, tail) => ['only', 'vxui', 'vxuirev2'].map(l => fieldNotDrawn(l, type, tail) === undefined);
  assert.deepEqual(drawn(0, ' 7'), [true, false, false]);
  for (const type of [1, 2, 4, 8, 4096]) assert.deepEqual(drawn(type, ' 7'), [true, true, true]);
  for (const tail of [' -1', ' 3+4', ' 4.2', ' "7"', ' 7 "A"', ' 7 0', ' @IGNORE@']) assert.deepEqual(drawn(1, tail), [true, true, true], tail);
  for (const tail of ['', '  ', ' ! note', ' abc', ' {7}', ' $V0', ' "" "B"', ' 7!x']) assert.deepEqual(drawn(1, tail), [false, false, false], tail);
  // Revision 2 takes no comment or braces after the ignore value
  for (const tail of [' 7 ! note', ' 7 !note', ' 7 {A}']) assert.deepEqual(drawn(1, tail), [true, true, false], tail);
  // A list in place of the ignore value
  assert.deepEqual(drawn(1, ' "A" "B"'), [true, true, false]);
});

test('menu, status bar and the window\'s own buttons', () => {
  const names = c => c.buttons.map(b => b.name).join(' ');
  const all = 'save_button= 1\nhelp_button= 1';
  const only = 'vxdbase_winstyle= only\n';
  assert.deepEqual(windowChrome(only, 'only'), {
    menu: true, statusBar: 'NONE', buttons: [{ name: 'ok', label: undefined }, { name: 'cancel', label: undefined }],
    bottomButtons: true, topButtons: false, sized: true,
  });
  // Without a style: OK and Cancel under the menu, no port_size; with tabs they are at the bottom too
  const placed = (text, tabs) => { const c = windowChrome(text, 'only', tabs); return [c.topButtons, c.bottomButtons, c.sized]; };
  assert.deepEqual(placed('port_size= 10 20', false), [true, false, false]);
  assert.deepEqual(placed('port_size= 10 20', true), [true, true, false]);
  assert.deepEqual(placed(only + 'port_size= 10 20', true), [false, true, true]);
  assert.deepEqual(placed(only + 'port_size= 0 0', true), [true, true, true]);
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

test('the last port_size counts', () => {
  assert.deepEqual(portSize('port_size= 0 0\r\ntext_font= 5\r\nport_size= 15  120\r\n'), { rows: 15, cols: 120 });
  assert.equal(portSize('! port_size= 1 2'), undefined);
});

test('pages with only opt_ lists are tabs in VXUI', () => {
  assert.equal(hasPages('opt_text(1)= 1', 'vxui'), true);
  assert.equal(hasPages('opt_text(1)= 1', 'only'), false);
  assert.equal(hasPages('page_header(1)= {A}', 'only'), true);
  assert.equal(hasPages('text(1)= 1 1 "opt_text(1)= 1"', 'vxui'), false);
});

test('automatic width', () => {
  assert.equal(automaticCols('vxui', []), 1);
  assert.equal(automaticCols('vxui', [{ col: 3, cols: 10, kind: 'field' }, { col: 20, cols: 10, kind: 'other' }]), 33);
  assert.equal(automaticCols('only', [{ col: 3, cols: 10, kind: 'field' }]), 16);
});

test('automatic height ends at the lowest control', () => {
  assert.equal(automaticEnd([]), 0);
  assert.equal(automaticEnd([{ row: 5, kind: 'text' }]), -4);
  assert.equal(automaticEnd([{ row: 5, kind: 'text' }, { row: 5, kind: 'dropdown' }, { row: 2, kind: 'picture' }]), 2);
  assert.equal(automaticEnd([{ row: 4, kind: 'field' }, { row: 5, kind: 'box' }]), -9);
});

test('fonts', () => {
  const plain = windowFonts('vxdbase_winstyle= only', 'only');
  assert.deepEqual([plain.text, plain.field], ['courier', 'courier']);
  assert.deepEqual(Object.values(windowFonts('text_font= 1', 'vxui')), ['sans', 'sans']);
});
