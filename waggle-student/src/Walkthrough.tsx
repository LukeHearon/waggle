import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Crosshair, Play, X } from 'lucide-react';
import { rich } from '../../shared/Help.tsx';
import type { Mark, Run } from '../../shared/types.ts';
import { Confetti } from './Confetti.tsx';
import { FIRST, LAST, MISSED_SEC, mistake, progress, type Undo } from './practice.ts';

/** What the video shows now, as reported by the Tracker. */
export interface Moment { frame: number; t: number; playing: boolean; tool: string; tilting: boolean; hidden: boolean }
export interface Player { pause: () => void; show: (frame: number) => void }
export interface WalkState extends Moment {
  practice: boolean; plays: number; exports: number; exporting: boolean; pending: Mark | null;
  /** Runs of the active dancer, and of all dancers. */
  runs: Run[]; allRuns: Run[];
}

/** What the card says and outlines. `hint` is a warning below the text. */
interface Card { title: string; text: string; target?: string; hint?: string; undo?: Undo; show?: number }
interface Step {
  title: string; text: string; target?: string;
  /** Replaces parts of the card in some situations. `show` offers to go to that frame. */
  now?: (s: WalkState, missed: boolean) => Partial<Card> | null;
  done?: (s: WalkState, atStart: WalkState) => boolean;
  /** Go on at once, even if the step was already done when we arrived. */
  instant?: boolean;
  /** Only doing the step goes on: no Skip button. */
  must?: boolean;
  /** Frame to show on arrival. */
  frame?: number;
}

const STEPS: Step[] = [
  { title: 'Hello!', text: 'Welcome to Waggle! An easier way to track waggle dances. The first step is to load a video of a waggle dance. Usually, this is a video of a whole frame. In this tutorial, we’ll use a zoomed-in practice video.', must: true, done: s => s.practice },
  { title: 'The dance floor', text: 'Here you can see the foragers on the dance floor. Watch the video closely until you see a waggling bee. As soon as you see a waggle start, pause the video.', target: 'play', must: true,
    now: (s, missed) => missed && s.frame >= FIRST.frame ? { title: 'Did you see it?', text: 'A waggle run already happened! Rewind back to the start of the video and see if you can catch the beginning of the run.', target: 'start' }
      : !s.playing && s.frame > 0 && s.frame < FIRST.frame ? { hint: 'No bee is waggling yet. Press play to go on.' } : null,
    done: s => !s.playing && s.frame >= FIRST.frame && s.t < MISSED_SEC },
  { title: 'Start of the run', text: 'The bee has started dancing, and she’s moving so fast that she’s nearly a blur. Track back to the start of the dance one frame at a time using {←} or the {icon:back} button.', target: 'back', instant: true,
    now: s => !s.playing && s.frame < FIRST.frame ? { hint: 'You have gone past the start of the run. Step forward using {→} or the {icon:forward} button.', target: 'step' } : null,
    done: s => !s.playing && s.frame === FIRST.frame },
  { title: 'The first waggle frame', text: 'Here’s the very first frame of the waggle dance. It can be hard to find exactly the start of the dance. You’ll usually want to rewind past the start and play the dance forward several times.\n\nYou can also hold {Space} to play at half speed, or use the playback rate setting.', target: 'speed', frame: FIRST.frame },
  { title: 'Marking the frame', text: 'The Annotate tool {icon:annotate} is already selected. We’ll use it to mark the thorax of our dancer. Click the middle part of her body, between her head and abdomen.', target: 'video', frame: FIRST.frame,
    now: s => !s.pending && !s.playing && Math.abs(s.frame - FIRST.frame) > FIRST.slack ? { hint: `You have left the first waggle frame. Go back to frame ${FIRST.frame} to mark it.`, show: FIRST.frame } : null,
    done: s => progress(s.pending, s.allRuns) !== 'none' },
  { title: 'The last waggle frame', text: 'Now play the video forward until you find the end of the waggle dance. As with the start, you’ll probably have to watch it back several times. Then mark her thorax again.', target: 'video',
    now: s => progress(s.pending, s.allRuns) === 'none' ? { hint: `The start of the run is not marked. Go to frame ${FIRST.frame} and mark it first.`, show: FIRST.frame }
      : s.pending && s.frame > LAST.frame + LAST.slack && (!s.playing || s.t >= MISSED_SEC) ? { hint: 'She has already stopped waggling. Go back to the last frame where she waggles.', target: 'back' } : null,
    done: s => progress(s.pending, s.allRuns) === 'run' },
  { title: 'One run down!', text: 'Great! You’ve now marked a single **run** of a waggle dance. You can see the information of the run in our Dancers panel.\n\nHowever, the honey bee dance is a messy thing (and in this video, the camera isn’t steady). We need to take many samples to get a sense of where she’s pointing us. There are 5 runs in total in this video. See if you can annotate all of them. But first, a few more pointers.', target: 'runs',
    now: s => progress(s.pending, s.allRuns) === 'run' ? null : { title: 'The Dancers panel', text: 'Each **run** that you mark appears in the Dancers panel. You have not marked the first run yet: press Back to do it. There are 5 runs in total in this video.' } },
  { title: 'Play it back', text: 'The list shows when the run started and ended, how long it lasted, and its angle from straight up. Press the play button {icon:play} of the run. Does it start and stop where the waggling does?', target: 'play-run',
    now: s => s.allRuns.length ? null : { hint: 'There is no run to play. Mark a run first, or skip this step.', target: 'video' }, done: (s, a) => s.plays > a.plays },
  { title: 'Keep your dancers separate', text: 'Keep track of which bee you’re annotating. When you want to track the dances of another bee, press the **New dancer** button. Results are averaged for each bee, so take care not to mix them up!', target: 'new',
    now: s => s.allRuns.length && !s.runs.length ? { hint: 'You now have a new, empty dancer. To add more runs to the first bee, click **Dancer 1** in the list.', target: 'runs' } : null },
  { title: 'Send it out!', text: 'The **Export Data** button lets you copy your annotations or download them to your computer.', target: 'export',
    now: s => s.exporting ? { target: 'copy' } : s.allRuns.length ? null : { hint: 'There is nothing to export. Mark a run first, or skip this step.', target: 'video' }, done: (s, a) => s.exports > a.exports },
  { title: 'Paste into the class sheet', text: 'With a real video, you now open the class sheet with the link from your teacher, paste into the first empty row of the **Marks** tab, and describe the video on the **Videos** tab. Do not paste this practice dance. [How to fill in the sheet](@sheet)', target: 'results' },
  { title: 'Look up the sun', text: 'The bee gives her direction relative to the sun, so the sheet also needs the azimuth of the sun at the time of the recording. You look that up yourself. [How to look it up](@azimuth)\n\nYou are ready. Mark the other runs of the practice video, or open your own.', target: 'open' },
];
/** Steps about the first run, which need the practice video, and the step that follows a good run. */
const MARK_START = 4, MARK_END = 5, RUN_DONE = 6;
/** The step that fits the marks. A student who marks ahead of the text goes straight there. */
const reached = (s: WalkState) => !s.practice ? 0 : { none: 0, start: MARK_END, run: RUN_DONE }[progress(s.pending, s.allRuns)];

/** Ways to leave the path that matter in every step about the first run. */
function strayed(i: number, s: WalkState): Partial<Card> | null {
  if (i < 1 || i > RUN_DONE + 1) return null;
  if (!s.practice) return { title: 'Back to the practice video', text: 'This part of the walkthrough uses the practice video. Your own video keeps its marks.', target: undefined };
  if (i >= RUN_DONE || reached(s) === RUN_DONE) return null;
  const wrong = mistake(s.pending, s.runs.at(-1));
  if (wrong) return i < MARK_START - 1 ? { undo: wrong.undo, hint: 'You are a little ahead! Undo this mark for now. First, find the frame where she starts to waggle.' } : wrong;
  if (i < MARK_START) return null;
  if (s.tilting) return { hint: 'The next click sets the camera tilt, not a mark on the bee. Press **Cancel** at the top left of the video.', target: 'video' };
  if (s.tool !== 'mark') return { hint: 'Select the Annotate tool {icon:annotate} to mark the bee.', target: 'annotate',
    ...(i === MARK_START && { text: 'We’ll mark the thorax of our dancer: the middle part of her body, between her head and abdomen.' }) };
  if (s.hidden) return { hint: 'Your marks are hidden. Press the eye button to show them.', target: 'hide' };
  return null;
}
const ICONS = { play: <Play size={15} />, annotate: <Crosshair size={15} />, back: <ChevronLeft size={15} />, forward: <ChevronRight size={15} /> };

export function Walkthrough({ state, player, links, openPractice, setTarget, shift, openHelp, undo, onClose }: {
  state: WalkState; player: React.RefObject<Player | null>; links: Record<string, string>; openPractice: () => unknown; setTarget: (t: string | null) => void;
  /** Moves the card aside while the help panel is open. */
  shift: boolean; openHelp: (p: string) => void; undo: (u: Undo) => void; onClose: () => void;
}) {
  const [i, setI] = useState(() => state.practice ? 1 : 0);
  const [missed, setMissed] = useState(false);   // the video ran past the first run
  const [start, setStart] = useState(state);     // when this step began
  const ready = useRef(!STEPS[i].done?.(state, state));   // finishing the step moves on; not if it was finished when we arrived
  const at = reached(state);
  const seen = useRef(at);                       // marks that were there when the step began do not move on
  const [party, setParty] = useState(false);
  const step = STEPS[i], last = i === STEPS.length - 1;
  const go = (to: number, back = false) => {
    const next = STEPS[to];
    setI(to); setStart(state); setMissed(false);
    seen.current = at;
    if (to === RUN_DONE && at === RUN_DONE && !back) setParty(true);
    ready.current = !next.done?.(state, state) || (!!next.instant && !back);
    if (next.frame !== undefined) player.current?.show(next.frame);
  };
  const done = !!step.done?.(state, start);
  useEffect(() => {
    if (!done) ready.current = true;
    seen.current = Math.min(seen.current, at);
    const to = at > i && at > seen.current ? at : done && ready.current && !last ? i + 1 : null;
    if (to === null) return;
    const id = setTimeout(() => go(to), step.instant && to === i + 1 ? 0 : 500);
    return () => clearTimeout(id);
  }, [done, i, at]);
  const late = i === 1 && state.practice && state.t >= MISSED_SEC;
  useEffect(() => {
    if (!late) return;
    setMissed(true);
    if (state.playing) player.current?.pause();
  }, [late, state.playing]);

  const now: Card = { title: step.title, text: step.text, target: step.target, ...(strayed(i, state) ?? step.now?.(state, missed)) };
  const lost = i > 0 && i <= RUN_DONE + 1 && !state.practice;   // another video was opened
  useEffect(() => { setTarget(now.target ?? null); }, [now.target]);
  const takeBack = (u: Undo) => {
    undo(u);
    if (u !== 'end' && i >= MARK_START - 1) player.current?.show(FIRST.frame); else player.current?.pause();
  };
  const say = (s: string) => rich(s, { go: openHelp, hover: () => {}, links, icons: ICONS });
  return (<>
    {party && <Confetti />}
    <aside className={shift ? 'walk shift' : 'walk'} aria-label="Walkthrough" aria-live="polite">
      <div className="walk-head"><span className="muted">Step {i + 1} of {STEPS.length}</span><button className="icon" aria-label="Close walkthrough" onClick={onClose}><X size={16} /></button></div>
      <h2>{now.title}</h2>
      {now.text.split('\n\n').map((t, k) => <p key={k}>{say(t)}</p>)}
      {now.hint && <p className="warn">{say(now.hint)}</p>}
      <div className="row">
        {i === 0 && !state.practice && <button className="primary" onClick={openPractice}>Open practice video</button>}
        {lost && <button className="primary" onClick={() => { go(0); openPractice(); }}>Open practice video</button>}
        {now.show !== undefined && <button className="primary" onClick={() => player.current?.show(now.show!)}>Go to frame {now.show}</button>}
        {now.undo && <button className="primary" onClick={() => takeBack(now.undo!)}>Undo this mark</button>}
        {i > 0 && <button onClick={() => go(i - 1, true)}>Back</button>}
        {last ? <button className="primary" onClick={onClose}>Finish</button>
          : !lost && (!step.must || at > i || (done && (i === 0 || !ready.current))) && <button className={step.done && !done ? '' : 'primary'} onClick={() => go(i + 1)}>{step.done && !done ? 'Skip' : 'Next'}</button>}
      </div>
    </aside>
  </>);
}
