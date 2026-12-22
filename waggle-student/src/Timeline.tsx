import type { Dance, Run } from '../../shared/types.ts';
import { frameAt } from './frames.ts';
import { lanes } from './lanes.ts';
import { dancerColor } from './results.ts';

const ROW = 23;   // height of a block and the gap below it

/** The whole video as a strip: marked runs as blocks, on more rows where runs overlap, and the playhead. Click or drag to go to a frame; a playing video keeps playing. */
export function Timeline({ times, now, dances, isLit, jump }: {
  times: number[]; now: number; dances: Dance[]; isLit: (dancer: number, run: Run) => boolean; jump: (frame: number) => void;
}) {
  const last = times.length - 1, len = times[last] || 1;
  const { row, count } = lanes(dances.flatMap(d => d.runs));
  const x = (t: number) => `${(t / len) * 100}%`;
  const at = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    jump(frameAt(times, Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * len));
  };
  const gap = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(g => len / g <= 12) ?? 600;
  return (
    <div className="timeline" data-help="timeline">
      <div className="lane" style={{ height: 40 + (count - 1) * ROW }} role="slider" aria-label="Frame" aria-valuemin={0} aria-valuemax={last} aria-valuenow={now} tabIndex={0}
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); at(e); }}
        onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) at(e); }}>
        {Array.from({ length: Math.floor(len / gap) + 1 }, (_, i) => <span key={i} className="tick" style={{ left: x(i * gap) }}>{i * gap} s</span>)}
        {dances.map((d, i) => d.runs.map((r, j) => (
          <span key={r.id} className={isLit(i, r) ? 'block lit' : 'block'}
            style={{ '--run': dancerColor(i), top: 4 + row.get(r.id)! * ROW, left: x(r.start.t), width: x(r.end.t - r.start.t) } as React.CSSProperties}>{i + 1}.{j + 1}</span>
        )))}
        <span className="playhead" style={{ left: x(times[now]) }} />
      </div>
    </div>
  );
}
