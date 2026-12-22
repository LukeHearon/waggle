import type { Run } from '../../shared/types.ts';

/** Row of the timeline for each run, by id. Runs that overlap get different rows; there are only as many rows as overlapping runs. */
export function lanes(runs: Run[]): { row: Map<string, number>; count: number } {
  const row = new Map<string, number>(), ends: number[] = [];
  for (const r of [...runs].sort((a, b) => a.start.t - b.start.t)) {
    const free = ends.findIndex(end => end <= r.start.t), k = free < 0 ? ends.length : free;
    ends[k] = r.end.t;
    row.set(r.id, k);
  }
  return { row, count: Math.max(1, ends.length) };
}
