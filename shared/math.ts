import type { Calibration, Mark, Run } from './types.ts';

const RAD = Math.PI / 180;
export const mod360 = (d: number) => ((d % 360) + 360) % 360;

/** Direction of travel in degrees clockwise from the top of the video (y points down in video pixels). */
export const lineAngle = (a: { x: number; y: number }, b: { x: number; y: number }) =>
  mod360(Math.atan2(b.x - a.x, -(b.y - a.y)) / RAD);

/** Signed tilt (-180..180] of a reference line that is truly vertical, clicked bottom to top. */
export const tiltOf = (bottom: Mark, top: Mark) => {
  const a = lineAngle(bottom, top);
  return a > 180 ? a - 360 : a;
};

export const runAngle = (r: Run, skew: number) => mod360(lineAngle(r.start, r.end) - skew);
export const runDuration = (r: Run) => r.end.t - r.start.t;

/** Circular mean and circular standard deviation, both in degrees. */
export function circular(angles: number[]) {
  const s = angles.reduce((t, a) => t + Math.sin(a * RAD), 0) / angles.length;
  const c = angles.reduce((t, a) => t + Math.cos(a * RAD), 0) / angles.length;
  const R = Math.min(1, Math.hypot(s, c));
  return { mean: mod360(Math.atan2(s, c) / RAD), sd: Math.sqrt(Math.max(0, -2 * Math.log(R || 1e-12))) / RAD };
}

export function danceStats(runs: Run[], skew: number) {
  if (!runs.length) return null;
  const d = runs.map(runDuration);
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  const sd = d.length > 1 ? Math.sqrt(d.reduce((t, x) => t + (x - mean) ** 2, 0) / (d.length - 1)) : null;
  const ang = circular(runs.map(r => runAngle(r, skew)));
  return { n: d.length, mean, sd, min: Math.min(...d), max: Math.max(...d), angle: ang.mean, angleSd: ang.sd };
}

export const headingOf = (danceAngle: number, azimuth: number) => mod360(danceAngle + azimuth);

/** Best estimate of distance in metres. Very short runs fall below the calibration line, so floor at 0. */
export const distanceOf = (durationSec: number, c: Calibration) =>
  Math.max(0, (durationSec - c.interceptSec) / c.slopeSecPerKm) * 1000;

/** `west` and `north` are the edges, in metres from the origin. Row 0 is the northernmost. */
export interface Grid { nx: number; ny: number; cell: number; west: number; north: number; p: Float32Array; max: number }
/** Value of the square at a place, or 0 outside the grid. */
export function gridAt(g: Grid, east: number, north: number): number {
  const i = Math.floor((east - g.west) / g.cell), j = Math.floor((g.north - north) / g.cell);
  return i >= 0 && j >= 0 && i < g.nx && j < g.ny ? g.p[j * g.nx + i] : 0;
}

/**
 * Probability that at least one dance pointed to each grid cell. The grid reaches `extentM` from every hive.
 * Hives and dances have places in metres from the origin; without one, the hive is the origin.
 * Each dance is a von Mises distribution of heading times a normal distribution of distance (r >= 0),
 * scaled so that its cells sum to 1. Dances combine as 1 - prod(1 - p). This is the same model as
 * local/old/analysis.R, evaluated directly instead of by drawing 1000 random points per dance.
 */
export function buildGrid(
  dances: { duration: number; heading: number; east?: number; north?: number }[], c: Calibration, extentM: number, cell: number,
  hives: { east: number; north: number }[] = [{ east: 0, north: 0 }],
): Grid {
  // Whole cells: a hive moves by at most half a cell.
  const reach = Math.round(extentM / cell), E = hives.map(h => Math.round(h.east / cell)), N = hives.map(h => Math.round(h.north / cell));
  const left = Math.min(...E) - reach, topRow = Math.max(...N) + reach;
  const nx = Math.max(...E) + reach - left, ny = topRow - Math.min(...N) + reach;
  const miss = new Float32Array(nx * ny).fill(1);
  const sd = (c.durationSdSec / c.slopeSecPerKm) * 1000;
  for (const d of dances) {
    const mu = ((d.duration - c.interceptSec) / c.slopeSecPerKm) * 1000;
    const rMax = Math.max(mu, 0) + 4 * sd, rMin = mu - 4 * sd;
    const hx = Math.sin(d.heading * RAD), hy = Math.cos(d.heading * RAD);
    // The box can reach past the grid, so that a far dance is not squeezed into it.
    const k = Math.ceil(rMax / cell), w = 2 * k;
    const f = new Float64Array(w * w);
    let sum = 0;
    for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
      const x = (i - k + 0.5) * cell, y = (k - j - 0.5) * cell, r = Math.hypot(x, y);
      if (r > rMax || r < rMin) continue;
      const v = Math.exp(c.kappa * ((x * hx + y * hy) / r - 1) - 0.5 * ((r - mu) / sd) ** 2) / r;
      f[j * w + i] = v; sum += v;
    }
    if (!sum) continue;
    const ci = Math.round((d.east ?? 0) / cell) - left, cj = topRow - Math.round((d.north ?? 0) / cell);
    for (let j = 0; j < w; j++) {
      const J = j - k + cj;
      if (J < 0 || J >= ny) continue;
      for (let i = 0; i < w; i++) {
        const I = i - k + ci;
        if (I >= 0 && I < nx) miss[J * nx + I] *= 1 - f[j * w + i] / sum;
      }
    }
  }
  let max = 0;
  for (let i = 0; i < miss.length; i++) { miss[i] = 1 - miss[i]; if (miss[i] > max) max = miss[i]; }
  return { nx, ny, cell, west: left * cell, north: topRow * cell, p: miss, max };
}

const M_PER_DEG = 111195;
export const toLatLon = (site: { lat: number; lon: number }, east: number, north: number): [number, number] =>
  [site.lat + north / M_PER_DEG, site.lon + east / (M_PER_DEG * Math.cos(site.lat * RAD))];
export const toMetres = (site: { lat: number; lon: number }, lat: number, lon: number) => ({
  east: (lon - site.lon) * M_PER_DEG * Math.cos(site.lat * RAD), north: (lat - site.lat) * M_PER_DEG,
});
