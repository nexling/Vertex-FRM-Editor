// Writes the calibration forms next to this file: the same body in each window style, so a
// difference between two native screenshots comes from the style. Run: node test/native/make-forms.js
const fs = require('node:fs');
const path = require('node:path');

const STYLES = [
  { id: 'only', head: ['vxdbase_winstyle= only'], ignore: 4, rev2: false },
  { id: 'vxui', head: ['vxdbase_winstyle= VXUI'], ignore: 7, rev2: false },
  { id: 'vxuirev2', head: ['vxdbase_winstyle= VXUI', 'revision= 2'], ignore: 7, rev2: true },
];

/** Numbers the elements of a form as they are added. */
function builder(style) {
  const texts = [], fields = [], buttons = [];
  return {
    texts, fields, buttons,
    text: (row, col, value) => texts.push(`text(${texts.length + 1})= ${row} ${col} ${value}`),
    // Exo fields (+4096): no database column needed
    field: (name, type, row, col, len, values = '') =>
      fields.push(`field(${fields.length + 1})= "$${name}" ${type}+4096 ${row} ${col} ${len} ${style.ignore} 0${values}`),
    button: (row, col, rest) => buttons.push(`button(${buttons.length + 1})= ${row} ${col} ${rest}`),
    group: () => `group(1)= ${style.rev2 ? '0 1 0' : '0 1'} ${fields.map((_, i) => i + 1).join(' ')}`,
  };
}

/** revision 2 places its bottom buttons itself (row 100); the others use the built-in ones. */
function bottomButtons(style, b) {
  if (!style.rev2) return ['ok_button= 1', 'cancel_button= 1', 'help_button= 1', 'save_button= 1'];
  b.button(100, 0, '0 "OK" $OK2');
  b.button(100, 1, '0 "Cancel" $CANCEL2');
  b.button(100, 2, '0 "Apply" $APPLY2');
  return [];
}

function controls(style, title, extraHead = []) {
  const b = builder(style);
  // Rulers: column marks every 10 columns, row numbers at the right
  for (let col = 1; col <= 71; col += 10) b.text(1, col, '"|"');
  b.text(1, 80, '"|"');
  for (let row = 2; row <= 24; row++) b.text(row, 77, `"${row}"`);
  b.text(2, 1, '"1234567890123456789012345678901234567890"');

  const values = ' "Alpha" "Beta" "Gamma"';
  b.text(3, 1, '"Edit 10 / 20"');
  b.field('EDIT10', '1', 3, 16, 10);
  b.field('EDIT20', '1', 3, 41, 20);
  b.text(4, 1, '"List 10 / 20"');
  b.field('LIST10', '1', 4, 16, 10, values);
  b.field('LIST20', '1+2', 4, 41, 20, values);
  b.text(5, 1, '"Locked / must"');
  b.field('LOCKED', '1+4', 5, 16, 10);
  b.field('MUST', '1+8', 5, 41, 20);
  b.text(6, 1, '"Right / center"');
  b.field('RIGHT', '1+16384', 6, 16, 10);
  b.field('CENTER', '1+32768', 6, 41, 20);
  b.text(7, 1, '"No frame/lines"');
  b.field('NOFRAME', '1+8192', 7, 16, 10);
  b.field('LINES', '1', 7, 41, '20|3');

  b.button(11, 1, '"A" $DUMMY');
  b.button(11, 16, '"Long button label" $DUMMY');
  b.button(11, 41, '"SEL" $DUMMY');
  b.field('CHECK', '1', 1000, 1000, 5);
  b.field('RADIO', '1', 1000, 1000, 5);
  b.button(13, 1, '"Check one" CHECKBOX $CHECK=1;0');
  b.button(13, 16, '"Radio one" RADIO $RADIO=1 DEFAULT');
  b.button(14, 16, '"Radio two" RADIO $RADIO=2');

  b.text(16, 1, '{"Box title"+" #[5,30]*"}');
  b.text(17, 3, '"In box"');
  b.field('INBOX', '1', 18, 3, 10);
  b.text(16, 41, '{" #[5,30]*"}');
  b.text(17, 43, '"Box without title"');
  b.text(24, 1, '"Row 24, the last one"');

  const footer = bottomButtons(style, b);
  return [...style.head, ...extraHead, 'port_size= 24 80', `header= "${title}"`, ...footer, '',
    ...b.texts, '', ...b.fields, '', b.group(), '', ...b.buttons, ''];
}

function tabs(style, title) {
  const b = builder(style);
  b.text(1, 1, '"On every tab"');
  b.field('ALL', '1', 1, 16, 10);
  b.text(3, 1, '"First tab"');
  b.field('FIRST', '1', 3, 16, 10);
  b.text(5, 1, '"Second tab"');
  b.field('SECOND', '1', 5, 16, 20, ' "Alpha" "Beta"');
  b.button(3, 30, '"First" $DUMMY');
  const footer = bottomButtons(style, b);
  return [...style.head, 'port_size= 0 0', `header= "${title}"`, 'status_bar= FRAME', ...footer,
    'page_header(1)= "First"', 'page_header(2)= "Second tab"', 'page_header(3)= "Empty"', '',
    ...b.texts, '', ...b.fields, '', b.group(), '', ...b.buttons, '',
    'opt_text(1)= 2', 'opt_text(2)= 3', 'opt_field(1)= 2', 'opt_field(2)= 3', 'opt_button(1)= 1', ''];
}

const forms = {};
for (const style of STYLES) {
  forms[`look-${style.id}.vxf`] = controls(style, `look-${style.id}`);
  forms[`tabs-${style.id}.vxf`] = tabs(style, `tabs-${style.id}`);
}
forms['look-only-nomenu.vxf'] = controls(STYLES[0], 'look-only-nomenu', ['has_pulldowns= 0']);

for (const [name, lines] of Object.entries(forms)) {
  fs.writeFileSync(path.join(__dirname, name), lines.join('\r\n'));
}
console.log(Object.keys(forms).join('\n'));
