import test from 'node:test';
import assert from 'node:assert/strict';
import { FIRST, LAST, mistake, progress } from '../waggle-student/src/practice.ts';

const mark = (frame: number, x: number, y: number) => ({ x, y, t: frame * 1001 / 30000 });
const start = mark(FIRST.frame, FIRST.x, FIRST.y), end = mark(LAST.frame, LAST.x, LAST.y);
const run = (a = start, b = end) => ({ id: 'r', start: a, end: b });

test('progress counts good marks only', () => {
  assert.equal(progress(null, []), 'none');
  assert.equal(progress(start, []), 'start');
  assert.equal(progress(mark(30, FIRST.x, FIRST.y), []), 'none');
  assert.equal(progress(null, [run(start, mark(30, 340, 260))]), 'none');
  assert.equal(progress(null, [run(mark(100, 1, 1), mark(120, 1, 1)), run()]), 'run');
});
test('a mark on the bee below the dancer, or on the abdomen, is not good', () => {
  assert.equal(mistake(mark(19, 285, 300))?.undo, 'start');
  assert.equal(mistake(mark(19, 215, 210))?.undo, 'start');
  assert.equal(mistake(mark(21, 305, 255)), null);
});
test('only the wrong part is taken back', () => {
  assert.equal(mistake(null), null);
  assert.equal(mistake(null, run()), null);
  assert.equal(mistake(null, run(mark(5, 200, 200)))?.undo, 'run');
  assert.equal(mistake(null, run(start, mark(30, 340, 260)))?.undo, 'end');
  assert.equal(mistake(start, run(mark(5, 200, 200))), null);   // a new, good start: the old run does not matter now
  assert.match(mistake(null, run(mark(120, 200, 200), mark(150, 250, 250)))!.hint, /later run/);
});
