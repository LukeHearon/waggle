import type { Dance, Mark } from '../../shared/types.ts';
import { MARK_COLUMNS } from '../../shared/columns.ts';

export interface VideoSource {
  name: string; size: number; url: string; practice: boolean;
  /** Display time of each frame; null if the file does not say. */
  times: number[] | null;
}

/** Two rows for each run, its start and its end, in the order of MARK_COLUMNS. */
export function markRows(video: string, dances: Dance[], tilt: number): string[][] {
  // A file name must not be read as a formula, or split into two cells.
  const name = video.replace(/\s+/g, ' ').replace(/^[=+\-@]+/, '');
  return dances.flatMap((d, i) => d.runs.flatMap((r, j) => [r.start, r.end].map(m =>
    [name, String(i + 1), String(j + 1), m.x.toFixed(1), m.y.toFixed(1), m.t.toFixed(4), tilt.toFixed(2)])));
}
export const toTsv = (rows: string[][]) => rows.map(r => r.join('\t')).join('\n');
/** With the column names, unlike the rows to paste. */
export const toCsv = (rows: string[][]) => [[...MARK_COLUMNS], ...rows]
  .map(r => r.map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\r\n') + '\r\n';

/** The line drawn along something vertical, from its lower to its upper end. */
export interface TiltLine { bottom: Mark; top: Mark }

/** Each video keeps its own marks in this browser. `video` is its name and size. */
const KEY = 'waggle.session.';
export interface Session { dances: Dance[]; skew: number; tiltLine?: TiltLine | null }
export function loadSession(video: string): Session | null {
  try { return JSON.parse(localStorage.getItem(KEY + video) ?? 'null'); } catch { return null; }
}
export function saveSession(video: string, s: Session) {
  try { localStorage.setItem(KEY + video, JSON.stringify(s)); } catch { /* storage full or blocked: the app still works */ }
}

/** One color for each dancer. No sky blue: that means the current frame. */
const COLORS = ['#fbbf24', '#34d399', '#f472b6', '#a78bfa', '#fb923c', '#a3e635', '#e879f9', '#2dd4bf', '#f87171', '#fde68a', '#818cf8', '#d6a77a'];
export const dancerColor = (dancer: number) => COLORS[dancer % COLORS.length];
export const newId = () => crypto.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
