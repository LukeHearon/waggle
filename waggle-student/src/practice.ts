import type { Mark, Run } from '../../shared/types.ts';

/** The first run of the practice video. Positions are in video pixels; `slack` is in frames. */
const FPS = 30000 / 1001;
export const MISSED_SEC = 2.5;   // the first run is long over, and the second has not started
export const FIRST = { frame: 19, x: 287, y: 242, slack: 3 }, LAST = { frame: 45, x: 400, y: 283, slack: 6 };
/** Covers the thorax and a little around it, but not her abdomen or the heads of the bees next to her (58 px away). */
const REACH = 45;

type Off = 'early' | 'late' | 'place' | null;
export const off = (m: Mark, p: typeof FIRST): Off => {
  const frames = Math.round(m.t * FPS) - p.frame;
  return frames < -p.slack ? 'early' : frames > p.slack ? 'late' : Math.hypot(m.x - p.x, m.y - p.y) > REACH ? 'place' : null;
};
export const isFirstRun = (r: Run) => !off(r.start, FIRST) && !off(r.end, LAST);

/** How far the student is with the first run, whichever step of the walkthrough is open. */
export type Progress = 'none' | 'start' | 'run';
export const progress = (pending: Mark | null, runs: Run[]): Progress =>
  runs.some(isFirstRun) ? 'run' : pending && !off(pending, FIRST) ? 'start' : 'none';

/** Takes back marks: the start that waits for its end, the end of the last run (its start then waits again), or the whole last run. */
export type Undo = 'start' | 'end' | 'run';

/** What is wrong with the newest marks, and what to take back. `lastRun` is the last run of the active dancer. */
export function mistake(pending: Mark | null, lastRun?: Run): { hint: string; undo: Undo } | null {
  const start = pending ?? lastRun?.start;
  if (!start) return null;
  const s = off(start, FIRST), undo = pending ? 'start' : 'run';
  if (s) return { undo, hint: start.t >= MISSED_SEC ? `You marked a later run. For now, mark the first run of the video. It starts at frame ${FIRST.frame}.`
    : s === 'place' ? 'The mark at the start is not on our dancer’s thorax. She is in the middle of the picture, and her blurred abdomen points up and to the left.'
    : `The mark at the start is too ${s}. The first waggle frame is frame ${FIRST.frame}.` };
  const e = !pending && lastRun ? off(lastRun.end, LAST) : null;
  return e && { undo: 'end', hint: e === 'early' ? 'The mark at the end is too early: she is still waggling after it.'
    : e === 'late' ? 'The mark at the end is too late: she stopped waggling before it.' : 'The mark at the end is not on our dancer’s thorax.' };
}
