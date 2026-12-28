const test = require('node:test');
const assert = require('node:assert/strict');
const { absolutePositions, keepRelativePositions } = require('../out/relativePositions.js');

const form = [
  'text(1)= 2 3 "A"',
  'text(2)= d1 d0 "B" ! note',
  'field(1)= NAME 1+4 2 20 10 7',
  'text(3)=  d2 d-1  {C}',
  'field(2)= "X Y" 1 d1 d0 10 7',
  'button(1)= 5 5 "Go" @GO',
  'pushbutton(2)= d1 d0 "Stop" @STOP',
];

test('relative positions follow the previous element of their kind', () => {
  assert.deepEqual(absolutePositions(form), [
    form[0],
    'text(2)= 3 3 "B" ! note',
    form[2],
    'text(3)=  5 2  {C}',
    'field(2)= "X Y" 1 3 20 10 7',
    form[5],
    'pushbutton(2)= 6 5 "Stop" @STOP',
  ]);
  const plain = ['text(1)= 2 3 "d1 d0"'];
  assert.deepEqual(absolutePositions(plain), plain);
});

test('without an edit the lines come back as they were', () => {
  assert.deepEqual(keepRelativePositions(form, absolutePositions(form)), form);
  assert.deepEqual(keepRelativePositions(form, form), form);
});

test('moving an element leaves the ones after it in place', () => {
  const edited = absolutePositions(form);
  edited[1] = 'text(2)= 4 10 "B" ! note';
  const out = keepRelativePositions(form, edited);
  assert.equal(out[1], 'text(2)= d2 d7 "B" ! note');
  assert.equal(out[3], 'text(3)=  d1 d-8  {C}');
  const first = absolutePositions(form);
  first[0] = 'text(1)= 1 1 "A"';
  assert.deepEqual(keepRelativePositions(form, first).slice(0, 2), ['text(1)= 1 1 "A"', 'text(2)= d2 d2 "B" ! note']);
});

test('deleting and adding elements', () => {
  const edited = absolutePositions(form);
  edited.splice(0, 1);
  // Nothing is before it now: plain numbers
  assert.equal(keepRelativePositions(form, edited)[0], 'text(2)= 3 3 "B" ! note');
  const added = absolutePositions(form);
  added.splice(1, 0, 'text(9)= 8 8 "N"');
  const out = keepRelativePositions(form, added);
  assert.equal(out[1], 'text(9)= 8 8 "N"');
  assert.deepEqual(absolutePositions(out)[2], 'text(2)= 3 3 "B" ! note');
});
