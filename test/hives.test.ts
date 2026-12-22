import test from 'node:test';
import assert from 'node:assert/strict';
import { groupsOf, rangeOf, regionsOf, select } from '../waggle-teacher/src/hives.ts';
import { buildGrid, gridAt, toLatLon, toMetres } from '../shared/math.ts';

const cal = { interceptSec: 0.17, slopeSecPerKm: 1.38, durationSdSec: 0.25, kappa: 24.9 };
const at = (name: string, east: number, north: number) => { const [lat, lon] = toLatLon({ lat: 40, lon: -83 }, east, north); return { name, lat, lon }; };
const A = at('A', 0, 0), C = at('C', 6000, 1000), FAR = at('Far', 900000, 0);
let n = 0;
const dance = (s: typeof A, year: string, heading = 90, hive?: string) => ({ id: `d${n++}`, lat: s.lat, lon: s.lon, hive, section: '', year, duration: 1.55, heading });

test('dances are grouped by hive and year, newest year first; without a name the nearest hive counts', () => {
  const g = groupsOf([dance(A, '2023', 0, 'A'), dance(C, '2024'), dance(A, '2024', 0, 'A'), dance(A, '', 0, 'A')], [A, C]);
  assert.deepEqual(g.map(x => [x.site.name, x.year, x.dances.length]), [['A', '2024', 1], ['A', '2023', 1], ['A', '', 1], ['C', '2024', 1]]);
});
test('near hives share a grid that combines as 1 - prod(1 - p); far hives do not', () => {
  const a = dance(A, ''), c = dance(C, '', 270), f = dance(FAR, '');
  const r = regionsOf([{ site: A, dances: [a] }, { site: C, dances: [c] }, { site: FAR, dances: [f] }], cal, 10000, 25);
  assert.equal(r.length, 2); assert.deepEqual(r.map(x => x.origin.name), ['A', 'Far']);
  const ga = buildGrid([a], cal, 10000, 25), gc = buildGrid([c], cal, 10000, 25), m = toMetres(A, C.lat, C.lon);
  const [ox, oy] = [Math.round(m.east / 25) * 25, Math.round(m.north / 25) * 25];
  for (const [x, y] of [[1012, 12], [5012, 1012], [3012, 512]])
    assert.ok(Math.abs(gridAt(r[0].grid, x, y) - (1 - (1 - gridAt(ga, x, y)) * (1 - gridAt(gc, x - ox, y - oy)))) < 1e-6);
  assert.ok(gridAt(r[0].grid, 1012, 12) > 0); assert.equal(gridAt(r[0].grid, 99999, 0), 0);
  assert.ok(Math.abs(r[0].grid.p.reduce((s, p) => s + p, 0) - 2) < 1e-2);
});
test('selecting rows: click, Ctrl, Shift', () => {
  const order = ['a', 'b', 'c', 'd'], none = { add: false, range: false }, s = (...x: string[]) => new Set(x);
  assert.deepEqual(select(s('a', 'b'), 'a', order, 'b', none), s('a')); assert.deepEqual(select(s('a'), 'a', order, 'a', none), s());
  assert.deepEqual(select(s('a'), 'c', order, 'a', { add: true, range: false }), s('a', 'c')); assert.deepEqual(select(s('a', 'c'), 'a', order, 'c', { add: true, range: false }), s('c'));
  assert.deepEqual(select(s('d'), 'b', order, 'd', { add: false, range: true }), s('b', 'c', 'd')); assert.deepEqual(select(s('a'), 'c', order, null, { add: false, range: true }), s('c'));
});
test('the range around a hive holds most of its dances, within limits', () => {
  const far = (km: number) => ({ ...dance(A, ''), duration: 0.17 + 1.38 * km });
  assert.equal(rangeOf([], cal, 10000), 2500); assert.equal(rangeOf([far(0.1)], cal, 10000), 1000);
  assert.ok(Math.abs(rangeOf([far(3)], cal, 10000) - 3900) < 1); assert.equal(rangeOf([far(30)], cal, 10000), 10000);
});
