const test = require('node:test');
const assert = require('node:assert/strict');
const { looksLikeVertexForm, hasPreviewableForm, hasNoExtension } = require('../out/formDetection.js');

const closet = [
  '!*****************************',
  '!  closet / 1998-10-20 / Vertex Systems',
  '!',
  'charset= utf8',
  'port_size= 23 53',
  '!',
  'header={CLOSET_PARAMS}',
  'text(1)= 2 3 {CODE+":"}',
].join('\r\n');

test('a form with a setting and an element is recognised', () => {
  assert.equal(looksLikeVertexForm(closet), true);
  assert.equal(looksLikeVertexForm('\uFEFF' + closet), true);
  assert.equal(looksLikeVertexForm('header={X}\nFIELD( 3 )= 1 2 10'), true);
});

test('text with only one of the two is not a form', () => {
  assert.equal(looksLikeVertexForm('port_size= 23 53\n! no elements'), false);
  assert.equal(looksLikeVertexForm('text(1)= 2 3 {A}'), false);
  assert.equal(looksLikeVertexForm('!****\n! a program\nx = 1\n'), false);
  assert.equal(looksLikeVertexForm(''), false);
});

test('a preview opens by itself for a setting plus an element, indexed or not', () => {
  assert.equal(hasPreviewableForm(closet), true);
  assert.equal(hasPreviewableForm('\uFEFFport_size= 0 0\r\ntext= 0 0 "Positio"'), true);
  assert.equal(hasPreviewableForm('text(1)= 2 3 {A}\nheader= "X"'), true);
  const late = 'port_size= 0 0\n' + '!\n'.repeat(300) + 'opt_field(1)= A 1 1 1 10 0';
  assert.equal(hasPreviewableForm(late), true);
});

test('files without a setting and an element do not open a preview by themselves', () => {
  const report = '!charset= latin1\n#SETUP#\norder= LABEL NOTE1\n#SETUP#\n#FORMAT#\n(\nNOTE1        A120\n)\n#FORMAT#';
  assert.equal(hasPreviewableForm(report), false);
  assert.equal(hasPreviewableForm('header= CODE,d,b,gauge,MaxSpacing'), false);
  assert.equal(hasPreviewableForm('bgimage(1)= 200 200 200  64  NOTFRAME BOTTOMRIGHT "$DIR_PROGRAMS/background.png"'), false);
  assert.equal(hasPreviewableForm('port_size= 23 53\n! text(1)= 2 3 {A}'), false);
  assert.equal(hasPreviewableForm('!port_size= 23 53\ntext(1)= 2 3 {A}'), false);
  assert.equal(hasPreviewableForm(''), false);
});

test('extensionless detection stays strict: indexed elements near the top', () => {
  assert.equal(looksLikeVertexForm('port_size= 0 0\ntext= 0 0 "A"'), false);
  assert.equal(looksLikeVertexForm('port_size= 0 0\n' + '!\n'.repeat(300) + 'text(1)= 0 0 "A"'), false);
});

test('hasNoExtension looks at the file name only', () => {
  assert.equal(hasNoExtension('C:\\vxbd320\\customlbab\\forms\\closet'), true);
  assert.equal(hasNoExtension('/a.b/forms/PUNCH_202102G_form'), true);
  assert.equal(hasNoExtension('/forms/.hidden'), true);
  assert.equal(hasNoExtension('/forms/closet.txt'), false);
});
