import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Crosshair, X } from 'lucide-react';
import { rich } from '../../shared/Help.tsx';
import type { Mark, Run } from '../../shared/types.ts';

/** What the video shows now, as reported by the Tracker. */
export interface Moment { frame: number; t: number; playing: boolean; tool: string }
export interface Player { pause: () => void; show: (frame: number) => void }
/** Takes back a mark: the start that waits for its end, or the end of the last run, whose start then waits again. */
export type Undo = 'start' | 'end';
export interface WalkState extends Moment { practice: boolean; plays: number; exports: number; exporting: boolean; runs: number; pending: Mark | null; lastRun?: Run }

/** The first run of the practice video. Positions are in video pixels. */
const FPS = 30000 / 1001, MISSED_SEC = 2.5;
const FIRST = { frame: 19, x: 287, y: 242, slack: 3 }, LAST = { frame: 45, x: 400, y: 283, slack: 6 };
const off = (m: Mark, p: typeof FIRST) => {
  const frames = Math.round(m.t * FPS) - p.frame;
  return frames < -p.slack ? 'early' : frames > p.slack ? 'late' : Math.hypot(m.x - p.x, m.y - p.y) > 70 ? 'place' : null;
};

interface Step {
  title: string; text: string; target?: string;
  /** Text, title or target that replaces the above in some situations, or a `hint` below the text. */
  now?: (s: WalkState, atStart: WalkState, missed: boolean) => { title?: string; text?: string; target?: string; hint?: string; undo?: Undo } | null;
  done?: (s: WalkState, atStart: WalkState) => boolean;
  /** Go on at once, even if the step was already done when we arrived. */
  instant?: boolean;
  /** Only doing the step goes on: no Next or Skip button. */
  must?: boolean;
  /** Frame to show on arrival. */
  frame?: number;
}

const STEPS: Step[] = [
  { title: 'Hello!', text: 'Welcome to Waggle! An easier way to track waggle dances. The first step is to load a video of a waggle dance. Usually, this is a video of a whole frame. In this tutorial, we’ll use a zoomed-in practice video.', must: true, done: s => s.practice },
  { title: 'The dance floor', text: 'Here you can see the foragers on the dance floor. Watch the video closely until you see a waggling bee. As soon as you see a waggle start, pause the video.', target: 'play', must: true,
    now: (_s, _a, missed) => missed ? { title: 'Did you see it?', text: 'A waggle run already happened! Rewind back to the start of the video and see if you can catch the beginning of the run.', target: 'start' } : null,
    done: s => !s.playing && s.frame >= FIRST.frame && s.t < MISSED_SEC },
  { title: 'Start of the run', text: 'The bee has started dancing, and she’s moving so fast that she’s nearly a blur. Track back to the start of the dance one frame at a time using {←} or the {icon:back} button.', target: 'back', instant: true,
    now: s => !s.playing && s.frame < FIRST.frame ? { hint: 'You have gone past the start of the run. Step forward using {→} or the {icon:forward} button.', target: 'step' } : null,
    done: s => !s.playing && s.frame === FIRST.frame },
  { title: 'The first waggle frame', text: 'Here’s the very first frame of the waggle dance. It can be hard to find exactly the start of the dance. You’ll usually want to rewind past the start and play the dance forward several times.\n\nYou can also hold {Space} to play at half speed, or use the playback rate setting.', target: 'speed', frame: FIRST.frame },
  { title: 'Marking the frame', text: 'The Annotate tool {icon:annotate} is already selected. We’ll use it to mark the thorax of our dancer. Click the middle part of her body, between her head and abdomen.', target: 'video', frame: FIRST.frame,
    now: s => s.tool !== 'mark' ? { text: 'Select the Annotate tool {icon:annotate}. We’ll use it to mark the thorax of our dancer: the middle part of her body, between her head and abdomen.', target: 'annotate' }
      : s.pending && off(s.pending, FIRST) ? { hint: off(s.pending, FIRST) === 'place' ? 'That mark is not on our dancer’s thorax. She is in the middle of the picture, and her blurred abdomen points up and to the left.' : `That mark is too ${off(s.pending, FIRST)}. The first waggle frame is frame ${FIRST.frame}.`, undo: 'start' } : null,
    done: s => !!s.pending && !off(s.pending, FIRST) },
  { title: 'The last waggle frame', text: 'Now play the video forward until you find the end of the waggle dance. As with the start, you’ll probably have to watch it back several times. Then mark her thorax again.', target: 'video',
    now: (s, a) => {
      const o = s.runs > a.runs && s.lastRun ? off(s.lastRun.end, LAST) : null;
      if (o) return { hint: `${o === 'early' ? 'That mark is too early: she is still waggling after it.' : o === 'late' ? 'That mark is too late: she stopped waggling before it.' : 'That mark is not on our dancer’s thorax.'}`, undo: 'end' };
      return s.runs <= a.runs && !s.pending ? { hint: `The start of the run is not marked. Go to frame ${FIRST.frame} and mark it first.` } : null;
    },
    done: (s, a) => s.runs > a.runs && !!s.lastRun && !off(s.lastRun.end, LAST) },
  { title: 'One run down!', text: 'Great! You’ve now marked a single **run** of a waggle dance. You can see the information of the run in our Dancers panel.\n\nHowever, the honey bee dance is a messy thing (and in this video, the camera isn’t steady). We need to take many samples to get a sense of where she’s pointing us. There are 5 runs in total in this video. See if you can annotate all of them. But first, a few more pointers.', target: 'runs' },
  { title: 'Play it back', text: 'The list shows when the run started and ended, how long it lasted, and its angle from straight up. Press the play button of the run. Does it start and stop where the waggling does?', target: 'runs', done: (s, a) => s.plays > a.plays },
  { title: 'Keep your dancers separate', text: 'Keep track of which bee you’re annotating. When you want to track the dances of another bee, press the **New dancer** button. Results are averaged for each bee, so take care not to mix them up!', target: 'new' },
  { title: 'Send it out!', text: 'The **Export Data** button lets you copy your annotations or download them to your computer.', target: 'export',
    now: s => s.exporting ? { target: 'copy' } : null, done: (s, a) => s.exports > a.exports },
  { title: 'Paste into the class sheet', text: 'With a real video, you now open the class sheet with the link from your teacher, paste into the first empty row of the **Marks** tab, and describe the video on the **Videos** tab. Do not paste this practice dance. [How to fill in the sheet](@sheet)', target: 'results' },
  { title: 'Look up the sun', text: 'The bee gives her direction relative to the sun, so the sheet also needs the azimuth of the sun at the time of the recording. You look that up yourself. [How to look it up](@azimuth)\n\nYou are ready. Mark the other runs of the practice video, or open your own.', target: 'open' },
];
const ICONS = { annotate: <Crosshair size={15} />, back: <ChevronLeft size={15} />, forward: <ChevronRight size={15} /> };

export function Walkthrough({ state, player, links, openPractice, setTarget, shift, openHelp, undo, onClose }: {
  state: WalkState; player: React.RefObject<Player | null>; links: Record<string, string>; openPractice: () => unknown; setTarget: (t: string | null) => void;
  /** Moves the card aside while the help panel is open. */
  shift: boolean; openHelp: (p: string) => void; undo: (u: Undo) => void; onClose: () => void;
}) {
  const [i, setI] = useState(() => state.practice ? 1 : 0);
  const [missed, setMissed] = useState(false);   // the video ran past the first run
  const [start, setStart] = useState(state);     // when this step began
  const ready = useRef(!STEPS[i].done?.(state, state));   // finishing the step moves on; not if it was finished when we arrived
  const step = STEPS[i], last = i === STEPS.length - 1;
  const go = (to: number, back = false) => {
    const next = STEPS[to];
    setI(to); setStart(state); setMissed(false);
    ready.current = !next.done?.(state, state) || (!!next.instant && !back);
    if (next.frame !== undefined) player.current?.show(next.frame);
  };
  const done = !!step.done?.(state, start);
  useEffect(() => {
    if (!done) { ready.current = true; return; }
    if (!ready.current || last) return;
    const id = setTimeout(() => go(i + 1), step.instant ? 0 : 500);
    return () => clearTimeout(id);
  }, [done, i]);
  const late = i === 1 && state.practice && state.t >= MISSED_SEC;
  useEffect(() => {
    if (!late) return;
    setMissed(true);
    if (state.playing) player.current?.pause();
  }, [late, state.playing]);

  const now = { title: step.title, text: step.text, target: step.target, hint: '', undo: undefined as Undo | undefined, ...step.now?.(state, start, missed) };
  useEffect(() => { setTarget(now.target ?? null); }, [now.target]);
  const takeBack = (u: Undo) => {
    undo(u);
    if (u === 'start') player.current?.show(FIRST.frame); else player.current?.pause();
  };
  const say = (s: string) => rich(s, { go: openHelp, hover: () => {}, links, icons: ICONS });
  return (
    <aside className={shift ? 'walk shift' : 'walk'} aria-label="Walkthrough" aria-live="polite">
      <div className="walk-head"><span className="muted">Step {i + 1} of {STEPS.length}</span><button className="icon" aria-label="Close walkthrough" onClick={onClose}><X size={16} /></button></div>
      <h2>{now.title}</h2>
      {now.text.split('\n\n').map((t, k) => <p key={k}>{say(t)}</p>)}
      {now.hint && <p className="warn">{say(now.hint)}</p>}
      <div className="row">
        {i === 0 && !state.practice && <button className="primary" onClick={openPractice}>Open practice video</button>}
        {now.undo && <button className="primary" onClick={() => takeBack(now.undo!)}>Undo this mark</button>}
        {i > 0 && <button onClick={() => go(i - 1, true)}>Back</button>}
        {last ? <button className="primary" onClick={onClose}>Finish</button>
          : (!step.must || (i === 0 && state.practice)) && <button className={step.done ? '' : 'primary'} onClick={() => go(i + 1)}>{step.done && !done ? 'Skip' : 'Next'}</button>}
      </div>
    </aside>
  );
}
