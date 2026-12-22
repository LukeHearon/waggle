import test from 'node:test';
import assert from 'node:assert/strict';
import { lanes } from '../waggle-student/src/lanes.ts';

const run = (id: string, a: number, b: number) => ({ id, start: { x: 0, y: 0, t: a }, end: { x: 0, y: 0, t: b } });
test('overlapping runs get their own rows, and rows are reused', () => {
  const { row, count } = lanes([run('c', 2.5, 4), run('a', 0, 2), run('b', 1, 3), run('d', 3, 5)]);
  assert.equal(count, 2);
  assert.deepEqual(['a', 'b', 'c', 'd'].map(k => row.get(k)), [0, 1, 0, 1]);
  assert.equal(lanes([]).count, 1);
});
