const test = require('node:test');
const assert = require('node:assert/strict');
const { formStrings, braceText } = require('../out/formText.js');
const { parseOptionButtons } = require('../out/optionButtons.js');

test('set lines, by language', () => {
  const text = [
    'set ALWAYS "a"',
    'if (language=0) then', '  set WORD "sana"', 'else', '  set WORD "word"', 'endif',
    'if (language=1) then', '  set OTHER "yes"', 'else', '  set OTHER "no"', 'endif',
  ].join('\r\n');
  assert.deepEqual(formStrings(text), { ALWAYS: 'a', WORD: 'word', OTHER: 'yes' });
  assert.deepEqual(formStrings('text(1)= 1 1 "set A"'), {});
});

test('what a brace text shows', () => {
  const lookup = key => ({ EDGE: 'Edge', NAME: 'Name' })[key];
  const shown = expr => braceText(expr, lookup);
  assert.equal(shown('EDGE'), 'Edge');
  assert.equal(shown('"Own text"'), 'Own text');
  assert.equal(shown('EDGE "default"'), 'Edge');
  assert.equal(shown('NONE "default"'), 'default');
  assert.equal(shown('NONE'), '{NONE}');
  assert.equal(shown('EDGE+": "+NAME'), 'Edge: Name');
  assert.equal(shown('NAME + " a+b"'), 'Name a+b');
});

test('option buttons: rows, breaks, widths', () => {
  const text = [
    'option_button= D {TRACE} @TRACE_MTRL C',
    'option_button= 12 "Wide" @WIDE C',
    'option_button= D "" NEWROW',
    'option_button= D "Below" @BELOW C',
    'option_button= D "" BREAK',
    'option_button= D "Last" @LAST C',
    '!option_button= D "Off" @OFF C',
  ].join('\n');
  const labels = look => parseOptionButtons(text, look).map(row => row.map(b => b.label));
  assert.deepEqual(labels('vxui'), [['{TRACE}', '"Wide"'], ['"Below"', '"Last"']]);
  assert.deepEqual(labels('only'), [['{TRACE}', '"Wide"', '"Below"']]);
  const [[trace, wide]] = parseOptionButtons(text, 'vxui');
  assert.deepEqual([trace.cols, wide.cols, wide.action], [undefined, 12, '@WIDE C']);
  assert.deepEqual(parseOptionButtons('', 'vxui'), []);
});
