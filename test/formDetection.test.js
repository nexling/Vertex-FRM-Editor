const test = require('node:test');
const assert = require('node:assert/strict');
const { looksLikeVertexForm, hasNoExtension } = require('../out/formDetection.js');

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

test('hasNoExtension looks at the file name only', () => {
  assert.equal(hasNoExtension('C:\\vxbd320\\customlbab\\forms\\closet'), true);
  assert.equal(hasNoExtension('/a.b/forms/PUNCH_202102G_form'), true);
  assert.equal(hasNoExtension('/forms/.hidden'), true);
  assert.equal(hasNoExtension('/forms/closet.txt'), false);
});
