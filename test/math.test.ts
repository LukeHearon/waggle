import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGrid, circular, danceStats, headingOf, lineAngle, runAngle, tiltOf } from '../shared/math.ts';
const cal = { interceptSec: 0.17, slopeSecPerKm: 1.38, durationSdSec: 0.25, kappa: 24.9 };
const close = (a: number, b: number, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} vs ${b}`);
const m = (x: number, y: number, t = 0) => ({ x, y, t });

test('angles are clockwise from the top of the video', () => {
  close(lineAngle(m(0, 0), m(0, -5)), 0); close(lineAngle(m(0, 0), m(5, 0)), 90);
  close(lineAngle(m(0, 0), m(0, 5)), 180); close(lineAngle(m(0, 0), m(-5, 0)), 270);
});
test('matches the old sheet: MTrackJ mean angle 80.475, azimuth 106.7 gives heading 277.175', () => {
  const a = 80.475 * Math.PI / 180;
  close(headingOf(lineAngle(m(0, 0), m(Math.cos(a), Math.sin(a))), 106.7), 277.175);
});
test('camera tilt is removed', () => {
  const skew = tiltOf(m(0, 10), m(Math.tan(10 * Math.PI / 180) * 10, 0)); close(skew, 10);
  close(runAngle({ id: '', start: m(0, 0), end: m(1, 0) }, skew), 80);
});
test('mean angle is right across 0/360', () => {
  const c = circular([350, 20]); close(c.mean, 5); assert.ok(c.sd > 14 && c.sd < 16);
  const s = danceStats([{ id: '', start: m(0, 0, 1), end: m(0, -1, 2) }, { id: '', start: m(0, 0, 3), end: m(0, -1, 4.5) }], 0)!;
  close(s.mean, 1.25); close(s.sd!, Math.SQRT1_2 / 2);
});
test('one dance sums to 1 and peaks at the right place', () => {
  const g = buildGrid([{ duration: 0.17 + 1.38 * 2, heading: 90 }], cal, 10000, 25);
  close(g.p.reduce((a, b) => a + b, 0), 1, 1e-3);
  let e = 0, n = 0; g.p.forEach((p, k) => { e += p * (((k % g.nx) + 0.5) * 25 + g.west); n += p * (g.north - (Math.floor(k / g.nx) + 0.5) * 25); });
  assert.ok(e > 1900 && e < 2000, `east ${e}`); close(n, 0, 1);   // slightly under 2000: the arc curves back
});
test('heading spread matches a von Mises with kappa 24.9 (as in analysis.R)', () => {
  const g = buildGrid([{ duration: 1.55, heading: 40 }], cal, 10000, 25);
  // Share of probability within 20 degrees of the heading, von Mises kappa 24.9: about 0.916
  let s = 0; g.p.forEach((p, k) => { const x = ((k % g.nx) + 0.5) * 25 + g.west, y = g.north - (Math.floor(k / g.nx) + 0.5) * 25;
    if (Math.cos(Math.atan2(x, y) - 40 * Math.PI / 180) > Math.cos(20 * Math.PI / 180)) s += p; });
  let num = 0, den = 0; for (let a = -180; a < 180; a += 0.01) { const w = Math.exp(24.9 * (Math.cos(a * Math.PI / 180) - 1)); den += w; if (Math.abs(a) < 20) num += w; }
  close(s, num / den, 0.005);
});
test('dances combine as 1 - prod(1 - p); short dances are finite', () => {
  const d = { duration: 1, heading: 10 }, one = buildGrid([d], cal, 5000, 25), two = buildGrid([d, d], cal, 5000, 25);
  close(two.max, 1 - (1 - one.max) ** 2, 1e-6);
  const g = buildGrid([{ duration: 0.03, heading: 0 }], cal, 5000, 25); close(g.p.reduce((a, b) => a + b, 0), 1, 1e-3);
});
