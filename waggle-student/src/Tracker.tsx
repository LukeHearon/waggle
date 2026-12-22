import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, EyeOff, Crosshair, Gauge, Hand, ListVideo, Maximize2, Minus, Pause, Play, Plus, Search, SkipBack, Trash2, X } from 'lucide-react';
import type { Dance, Mark, Run } from '../../shared/types.ts';
import { danceStats, runAngle, runDuration, tiltOf } from '../../shared/math.ts';
import { Splitter, usePanelSize } from '../../shared/Splitter.tsx';
import { frameAt, insideFrame } from './frames.ts';
import { newId, dancerColor, type TiltLine, type VideoSource } from './results.ts';
import { startHold } from './scrub.ts';
import { Timeline } from './Timeline.tsx';
import type { Moment, Player } from './Walkthrough.tsx';

const RATES = [23.976, 24, 25, 29.97, 30, 48, 50, 59.94, 60, 119.88, 120, 240];
const FADED = 0.35;
const HOLD_MS = 250, HOLD_RATE = 0.5;   // Space held longer than this plays slowly until it is released

interface Props {
  video: VideoSource;
  dances: Dance[]; setDances: (f: (d: Dance[]) => Dance[]) => void;
  active: number; setActive: (i: number) => void;
  skew: number; setSkew: (n: number) => void;
  tiltLine: TiltLine | null; setTiltLine: (l: TiltLine | null) => void;
  settings: boolean;   // the camera settings are open
  pending: Mark | null; setPending: (m: Mark | null) => void;
  count: (k: 'plays') => void;
  /** For the walkthrough: it follows the video, and can pause it or show a frame. */
  player: React.RefObject<Player | null>; onMoment?: (m: Moment) => void;
  /** A window is open on top: the keyboard is not for the video. */
  blocked: boolean;
}
/** Runs being played one after another. `phase`: seeking to the start, playing, or resting before the next run. */
interface Playlist { runs: Run[]; i: number; phase: 'seek' | 'play' | 'rest'; armed: boolean; timer?: ReturnType<typeof setTimeout> }

/** A crosshair in the color of the dancer, with a dark edge. */
const crosshair = (color: string) => {
  const d = 'M16 3v10M16 19v10M3 16h10M19 16h10';
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' fill='none' stroke-linecap='round'><path d='${d}' stroke='#0f172a' stroke-width='4.5'/><path d='${d}' stroke='${color}' stroke-width='2'/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 16 16, crosshair`;
};

type Tool = 'mark' | 'zoom' | 'pan';
interface SpaceHold { started: boolean; held: boolean; timer?: ReturnType<typeof setTimeout> }
interface Box { x0: number; y0: number; x1: number; y1: number }

export function Tracker(p: Props) {
  const { video, dances, active, pending, skew, count } = p;
  const el = useRef<HTMLVideoElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const frameBox = useRef<HTMLDivElement>(null);
  const target = useRef<number | null>(null);   // where the last seek should end up
  const asked = useRef<number | null>(null);    // where the seek under way is going
  const shown = useRef(0);                      // time of the frame on screen
  const list = useRef<Playlist | null>(null);
  const [dim, setDim] = useState<{ w: number; h: number; dur: number } | null>(null);
  const [room, setRoom] = useState({ w: 800, h: 500 });
  const [view, setView] = useState({ z: 1, x: 0, y: 0 });
  const [tool, setTool] = useState<Tool>('mark');
  const [box, setBox] = useState<Box | null>(null);   // drawn with the zoom tool, in stage pixels
  const [hover, setHover] = useState<{ dancer: number; run?: string } | null>(null);   // row under the mouse in the list
  const [t, setT] = useState(0);
  const [fps, setFps] = useState(30);
  const [playing, setPlaying] = useState(false);
  const [playingRun, setPlayingRun] = useState<string | null>(null);
  const [rate, setRate] = useState(1);
  const [hide, setHide] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const [tiltMode, setTiltMode] = useState<null | 'bottom' | Mark>(null);
  const [error, setError] = useState('');
  const [endRefused, setEndRefused] = useState(false);   // the last click was not after the start of the run
  const [side, setSide] = usePanelSize('waggle.side', 400, 330, 640);

  const times = useMemo(() => video.times
    ?? Array.from({ length: Math.max(2, Math.round((dim?.dur ?? 1) * fps)) }, (_, i) => i / fps), [video, dim, fps]);
  const now = frameAt(times, t);
  const latestTimes = useRef(times);
  latestTimes.current = times;

  // --- time -------------------------------------------------------------------------------------
  const seek = useCallback((to: number) => {
    const v = el.current;
    if (!v || !v.duration) return;
    target.current = Math.min(Math.max(to, 0), v.duration - 0.001);
    if (!v.seeking) v.currentTime = asked.current = target.current;   // else onSeeked catches up, so fast scrolling does not queue seeks
  }, []);
  const stopList = useCallback(() => {
    if (list.current) clearTimeout(list.current.timer);
    list.current = null; setPlayingRun(null);
  }, []);
  const beginRun = useCallback(() => {
    const q = list.current!, r = q.runs[q.i], ts = latestTimes.current;
    q.phase = 'seek'; q.armed = false;
    setPlayingRun(r.id);
    el.current!.pause();
    seek(insideFrame(ts, frameAt(ts, r.start.t)));
  }, [seek]);
  const playRuns = (runs: Run[]) => { stopList(); p.setPending(null); list.current = { runs, i: 0, phase: 'seek', armed: false }; beginRun(); count('plays'); };
  const onSeeked = () => {
    const v = el.current!;
    if (target.current !== null) {
      // Compare with what was asked, not with currentTime: that moves on while the video plays.
      if (asked.current !== target.current) { v.currentTime = asked.current = target.current; return; }
      target.current = null;
    }
    if (list.current?.phase === 'seek') { list.current.phase = 'play'; v.play().catch(stopList); }
  };
  /** Stops a run on its exact last frame, then goes on to the next run. */
  const watchRun = useCallback((time: number) => {
    const q = list.current;
    if (!q || q.phase !== 'play') return;
    const ts = latestTimes.current, r = q.runs[q.i], f = frameAt(ts, time), end = frameAt(ts, r.end.t);
    if (f < end) q.armed = true;                  // the picture from before the seek can still arrive: wait for one inside the run
    else if (q.armed || f > end + 2) {
      q.phase = 'rest';
      el.current!.pause();
      seek(insideFrame(ts, end));
      if (q.i + 1 < q.runs.length) q.timer = setTimeout(() => { q.i++; beginRun(); }, 600);
      else stopList();
    }
  }, [seek, beginRun, stopList]);

  const goTo = useCallback((frame: number) => { stopList(); el.current?.pause(); seek(insideFrame(latestTimes.current, frame)); }, [seek, stopList]);
  /** Goes to a frame without starting or stopping playback. */
  const jump = useCallback((frame: number) => {
    const v = el.current;
    if (!v) return;
    const running = !v.paused || !!list.current;
    stopList();
    seek(insideFrame(latestTimes.current, frame));
    if (running && v.paused) v.play().catch(() => {});
  }, [seek, stopList]);
  const step = useCallback((n: number) => {
    goTo(frameAt(latestTimes.current, target.current ?? shown.current) + n);
  }, [goTo]);
  const toggle = useCallback(() => {
    const v = el.current;
    if (!v) return;
    const wasRunning = !v.paused || list.current;
    stopList();
    if (wasRunning) v.pause(); else { target.current = null; void v.play(); }
  }, [stopList]);

  // Space: a tap plays or pauses, a hold plays slowly until it is released.
  const latestRate = useRef(rate);
  latestRate.current = rate;
  const space = useRef<SpaceHold | null>(null);
  const spaceDown = useCallback(() => {
    const v = el.current;
    if (!v || space.current) return;
    const slow = () => { v.playbackRate = HOLD_RATE; v.play().catch(() => {}); };
    const s: SpaceHold = { started: v.paused && !list.current, held: false };
    s.timer = setTimeout(() => { s.held = true; if (!s.started) { stopList(); slow(); } }, HOLD_MS);
    space.current = s;
    if (s.started) { target.current = null; slow(); }   // at once, so that a hold has no delay
  }, [stopList]);
  const spaceUp = useCallback((pause = false) => {
    const s = space.current, v = el.current;
    if (!s) return;
    clearTimeout(s.timer);
    space.current = null;
    if (!v) return;
    v.playbackRate = latestRate.current;
    if (s.held || pause) { stopList(); v.pause(); } else if (!s.started) toggle();
  }, [stopList, toggle]);
  useEffect(() => {
    const f = () => spaceUp(true);
    window.addEventListener('blur', f);
    return () => { f(); window.removeEventListener('blur', f); };
  }, [spaceUp]);

  const hold = useRef<(() => void) | null>(null);
  const release = useCallback(() => { hold.current?.(); hold.current = null; }, []);
  const press = useCallback((n: 1 | -1) => {
    release();
    hold.current = startHold(() => step(n), () => !el.current?.seeking && target.current === null);
  }, [step, release]);
  useEffect(() => {
    p.player.current = { pause: () => { stopList(); el.current?.pause(); }, show: frame => { release(); goTo(frame); } };
    return () => { p.player.current = null; };
  }, [stopList, release, goTo]);
  useEffect(() => { p.onMoment?.({ frame: now, t: times[now], playing, tool, tilting: !!tiltMode, hidden: hide }); }, [p.onMoment, now, times, playing, tool, tiltMode, hide]);
  useEffect(() => { window.addEventListener('blur', release); return () => { release(); window.removeEventListener('blur', release); }; }, [release]);

  useEffect(() => {
    const v = el.current;
    if (!v) return;
    let stop = false, id = 0;
    const show = (time: number) => { shown.current = time; setT(time); watchRun(time); };
    if ('requestVideoFrameCallback' in v) {
      const cb: VideoFrameRequestCallback = (_, meta) => { if (!stop) { show(meta.mediaTime); id = v.requestVideoFrameCallback(cb); } };
      id = v.requestVideoFrameCallback(cb);
      return () => { stop = true; v.cancelVideoFrameCallback(id); };
    }
    const f = () => show((v as HTMLVideoElement).currentTime);
    const evs = ['timeupdate', 'seeked'];
    evs.forEach(e => (v as HTMLVideoElement).addEventListener(e, f));
    return () => evs.forEach(e => (v as HTMLVideoElement).removeEventListener(e, f));
  }, [video, watchRun]);

  /** For files that do not list their frame times: plays the first moments and reads the gaps between frames. */
  const onLoaded = async () => {
    const v = el.current!;
    setDim({ w: v.videoWidth, h: v.videoHeight, dur: v.duration });
    if (!v.videoWidth) { setError('This file has sound but no picture that the browser can show.'); return; }
    if (video.times || !('requestVideoFrameCallback' in v)) { seek(insideFrame(times, 0)); return; }
    const seen: number[] = [];
    try {
      await v.play();
      await new Promise<void>(done => {
        const end = setTimeout(done, 1200);
        const cb: VideoFrameRequestCallback = (_, m) => {
          seen.push(m.mediaTime);
          if (seen.length > 24) { clearTimeout(end); done(); } else v.requestVideoFrameCallback(cb);
        };
        v.requestVideoFrameCallback(cb);
      });
    } catch { /* playback was blocked: keep 30 */ }
    v.pause();
    const gaps = seen.slice(1).map((x, i) => x - seen[i]).filter(g => g > 0.002).sort((a, b) => a - b);
    if (gaps.length > 5) {
      const f = 1 / gaps[Math.floor(gaps.length / 4)];
      const near = RATES.reduce((a, b) => (Math.abs(b - f) < Math.abs(a - f) ? b : a));
      setFps(Math.abs(near - f) / f < 0.03 ? near : Math.round(f * 100) / 100);
    }
    seek(0);
  };
  useEffect(() => {
    stopList(); release();
    setDim(null); setView({ z: 1, x: 0, y: 0 }); setError(''); setTiltMode(null); setFps(30); setT(0);
    setTool('mark'); setBox(null); setHover(null);
    shown.current = 0; target.current = null; asked.current = null;
  }, [video]);
  useEffect(() => { if (el.current) el.current.playbackRate = rate; }, [rate, video]);

  // --- view -------------------------------------------------------------------------------------
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => { if (e.contentRect.width) setRoom({ w: e.contentRect.width, h: e.contentRect.height }); });
    ro.observe(stage.current!);
    return () => ro.disconnect();
  }, []);
  const fit = dim ? Math.min(room.w / dim.w, room.h / dim.h) : 1;
  const px = fit * view.z;                        // screen pixels per video pixel
  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
    const r = stage.current!.getBoundingClientRect();
    const ox = (cx ?? r.left + r.width / 2) - (r.left + r.width / 2), oy = (cy ?? r.top + r.height / 2) - (r.top + r.height / 2);
    setView(v => {
      const z = Math.min(10, Math.max(1, v.z * factor)), k = z / v.z;
      return z === 1 ? { z, x: 0, y: 0 } : { z, x: ox - (ox - v.x) * k, y: oy - (oy - v.y) * k };
    });
  }, []);
  const zoomToBox = (b: Box) => setView(v => {
    const z = Math.min(10, Math.max(1, v.z * Math.min(room.w / Math.abs(b.x1 - b.x0), room.h / Math.abs(b.y1 - b.y0))));
    const cx = ((b.x0 + b.x1) / 2 - room.w / 2 - v.x) / v.z, cy = ((b.y0 + b.y1) / 2 - room.h / 2 - v.y) / v.z;
    return z === 1 ? { z, x: 0, y: 0 } : { z, x: -cx * z, y: -cy * z };
  });
  useEffect(() => { if (view.z === 1) setTool(k => k === 'pan' ? 'mark' : k); }, [view.z]);   // nothing to move
  // React attaches wheel listeners as passive; this one must block page scroll and browser zoom.
  const wheel = useRef(0);
  useEffect(() => {
    const s = stage.current!;
    const f = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) { zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY); return; }
      wheel.current += e.deltaMode ? e.deltaY * 40 : e.deltaY;
      const n = Math.trunc(wheel.current / 40);
      if (n) { wheel.current -= n * 40; step(n); }
    };
    s.addEventListener('wheel', f, { passive: false });
    return () => s.removeEventListener('wheel', f);
  }, [step, zoomAt]);

  // --- marks ------------------------------------------------------------------------------------
  const at = (e: React.PointerEvent) => {
    const r = frameBox.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * dim!.w, y: ((e.clientY - r.top) / r.height) * dim!.h };
  };
  const place = (pos: { x: number; y: number }) => {
    if (!dim || pos.x < 0 || pos.y < 0 || pos.x > dim.w || pos.y > dim.h) return;
    if (playing || list.current) { stopList(); el.current!.pause(); return; }
    // The exact time of the frame: Firefox reports the time that was asked for, which lies between frames.
    const m: Mark = { ...pos, t: times[frameAt(times, shown.current)] };
    if (tiltMode) {
      if (tiltMode === 'bottom') setTiltMode(m);
      else { p.setSkew(tiltOf(tiltMode, m)); p.setTiltLine({ bottom: tiltMode, top: m }); setTiltMode(null); }
      return;
    }
    setEndRefused(!!pending && m.t <= pending.t);
    if (!pending) { p.setPending(m); return; }
    if (m.t <= pending.t) return;
    p.setDances(ds => ds.map((d, i) => i === active ? { ...d, runs: [...d.runs, { id: newId(), start: pending, end: m }] } : d));
    p.setPending(null);
  };
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);
  const inStage = (cx: number, cy: number) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: Math.min(r.width, Math.max(0, cx - r.left)), y: Math.min(r.height, Math.max(0, cy - r.top)) };
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    (document.activeElement as HTMLElement | null)?.blur();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    if (dim) setCursor(at(e));
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) > 5) d.moved = true;
    if (!d.moved) return;
    if (tool === 'zoom') {
      const a = inStage(d.x, d.y), b = inStage(e.clientX, e.clientY);
      setBox({ x0: a.x, y0: a.y, x1: b.x, y1: b.y });
    } else if (view.z > 1) setView(v => ({ ...v, x: d.vx + dx, y: d.vy + dy }));
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    setBox(null);
    if (!d) return;
    if (tool === 'zoom') { if (box) zoomToBox(box); else zoomAt(1.5, e.clientX, e.clientY); }
    else if (tool === 'mark' && !d.moved) place(at(e));
  };

  const addDance = useCallback(() => {
    // An empty dance is reused, so that repeated clicks do not leave blanks.
    const empty = dances.findIndex(d => !d.runs.length);
    p.setPending(null);
    if (empty >= 0) { p.setActive(empty); return; }
    p.setDances(ds => [...ds, { id: newId(), runs: [] }]);
    p.setActive(dances.length);
  }, [dances]);
  const removeRun = (di: number, id: string) => {
    setHover(null);   // the row goes away without a mouseleave
    if (playingRun) { stopList(); el.current?.pause(); }
    p.setDances(ds => ds.map((d, i) => i === di ? { ...d, runs: d.runs.filter(r => r.id !== id) } : d));
  };
  const removeDance = (di: number) => {
    setHover(null);
    if (playingRun) { stopList(); el.current?.pause(); }
    const left = dances.filter((_, i) => i !== di);
    p.setDances(() => left.length ? left : [{ id: newId(), runs: [] }]);
    p.setActive(Math.max(0, active > di || active === dances.length - 1 ? active - 1 : active));
    if (di === active) p.setPending(null);
  };

  useEffect(() => {
    const dirOf = (k: string) => k === '.' || k === 'ArrowRight' ? 1 : k === ',' || k === 'ArrowLeft' ? -1 : 0;
    let held = '';
    const kd = (e: KeyboardEvent) => {
      if (p.blocked) return;
      const tag = e.target as HTMLElement;
      if (tag.matches('input:not([type=checkbox]),select,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
      const dir = dirOf(e.key);
      if (dir) { if (!e.repeat) { held = e.key; press(dir as 1 | -1); } }
      else if (e.key === ' ') { if (!e.repeat) spaceDown(); }
      else if (e.key === 'Escape') { p.setPending(null); setTiltMode(null); }
      else if (e.key === 'n' || e.key === 'N') addDance();
      else return;
      e.preventDefault();
    };
    const ku = (e: KeyboardEvent) => {
      if (e.key === held) { held = ''; release(); }
      if (e.key === ' ' && space.current) { e.preventDefault(); spaceUp(); }   // Firefox would also click a focused button
    };
    window.addEventListener('keydown', kd); window.addEventListener('keyup', ku);
    return () => { window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku); };
  }, [press, release, spaceDown, spaceUp, addDance, p.blocked]);

  const line = pending && cursor ? { a: pending, b: cursor } : tiltMode && tiltMode !== 'bottom' && cursor ? { a: tiltMode, b: cursor } : null;
  const nextColor = dancerColor(active);
  const warning = !!pending && endRefused;
  const prompt = warning ? 'The end of the waggle run must come after the start! Move the video forward to place the end of the waggle run.'
    : tiltMode === 'bottom' ? 'Find something on the hive that is truly vertical. Click its lower end.' : tiltMode ? 'Now click its upper end.' : '';
  /** The playhead is inside the run. */
  const isOngoing = (r: Run) => frameAt(times, r.start.t) <= now && now <= frameAt(times, r.end.t);
  /** Full color or faded. A run under the mouse goes first. During playback: the runs at the playhead. Else the dancer under the mouse, or the active dancer. */
  const isLit = (dancer: number, r: Run) => hover?.run ? r.id === hover.run
    : playing || playingRun ? isOngoing(r) || r.id === playingRun
    : hover ? dancer === hover.dancer : dancer === active || isOngoing(r);
  const marks = dances.flatMap((d, i) => d.runs.map((r, j) => ({ r, label: `${i + 1}.${j + 1}`, color: dancerColor(i), lit: isLit(i, r) })))
    .sort((a, b) => +a.lit - +b.lit);   // full color on top
  const toolButton = (k: Tool, label: string, icon: React.ReactNode, disabled = false) => (
    <button data-help={k === 'mark' ? 'annotate' : undefined} aria-label={label} title={label} aria-pressed={tool === k} disabled={disabled} onClick={() => setTool(k)}>{icon}</button>
  );
  const stepButton = (n: 1 | -1, label: string, icon: React.ReactNode) => (
    <button className="icon" data-help={n < 0 ? 'back' : undefined} aria-label={label} title={`${label} (${n > 0 ? '.' : ','}). Hold to keep moving.`}
      onPointerDown={e => { if (e.button === 0) press(n); }} onPointerUp={release} onPointerLeave={release} onPointerCancel={release}
      onClick={e => { if (e.detail === 0) step(n); }}>{icon}</button>
  );
  const timeCell = (m: Mark) => {
    const f = frameAt(times, m.t);
    return <td><button className={f === now ? 'cell now' : 'cell'} title={`Go to frame ${f}`} onClick={() => goTo(f)}>{m.t.toFixed(2)}</button></td>;
  };

  return (
    <>
      <main className="viewer">
        <div className={`stage ${tool}`} style={tool === 'mark' ? { cursor: crosshair(tiltMode ? '#ffffff' : nextColor) } : undefined} ref={stage} data-help="video" onPointerDown={down} onPointerMove={move} onPointerUp={up}
          onPointerCancel={() => { drag.current = null; setBox(null); }} onPointerLeave={() => setCursor(null)}>
          <div ref={frameBox} className="frame" style={{
            width: (dim?.w ?? 640) * fit, height: (dim?.h ?? 360) * fit,
            transform: `translate(-50%,-50%) translate(${view.x}px,${view.y}px) scale(${view.z})`,
          }}>
            <video ref={el} src={video.url} playsInline muted preload="auto" onLoadedData={onLoaded} onSeeked={onSeeked}
              onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
              onEnded={() => { const q = list.current; if (q?.phase === 'play') { if (q.i + 1 < q.runs.length) { q.i++; beginRun(); } else stopList(); } }}
              onError={() => setError('This browser cannot play the file. Try Chrome or Safari, or convert the video to MP4 (H.264).')} />
            {dim && <svg viewBox={`0 0 ${dim.w} ${dim.h}`}>
              {!hide && marks.map(({ r, label, color, lit }) => (
                <RunMark key={r.id} a={r.start} b={r.end} px={px} label={label} color={color} lit={lit} />
              ))}
              {/* A dot that moves from start to end while the run lasts. Last, so that no other mark covers it. */}
              {!hide && marks.filter(m => isOngoing(m.r)).map(({ r, color, lit }) => {
                const k = Math.min(1, Math.max(0, (times[now] - r.start.t) / (r.end.t - r.start.t)));
                return <circle key={r.id} className="runner" opacity={lit ? 1 : FADED} r={6.5 / px} fill={color} stroke="#0f172a" strokeWidth={1.5 / px}
                  cx={r.start.x + k * (r.end.x - r.start.x)} cy={r.start.y + k * (r.end.y - r.start.y)} />;
              })}
              {line && <line x1={line.a.x} y1={line.a.y} x2={line.b.x} y2={line.b.y} stroke={tiltMode ? '#fff' : nextColor} strokeWidth={1.5 / px} strokeDasharray={`${5 / px} ${4 / px}`} />}
              {p.settings && !tiltMode && p.tiltLine && <line className="tilt-line" x1={p.tiltLine.bottom.x} y1={p.tiltLine.bottom.y} x2={p.tiltLine.top.x} y2={p.tiltLine.top.y}
                strokeWidth={3 / px} strokeDasharray={`0 ${6 / px}`} style={{ filter: `drop-shadow(0 ${1 / px}px ${2 / px}px #000)` }} />}
              {pending && <Dot m={pending} px={px} color={nextColor} />}
              {tiltMode && tiltMode !== 'bottom' && <Dot m={tiltMode} px={px} color="#fff" />}
            </svg>}
          </div>
          {box && <div className="zoom-box" style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />}
          <div className="messages">
            <div role="status">{prompt && <p className={warning ? 'prompt warn' : 'prompt'}>{prompt}</p>}</div>
            {(pending || tiltMode) && <button onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}
              onClick={() => { p.setPending(null); setTiltMode(null); }}><X size={14} />Cancel</button>}
          </div>
          <div className="overlay" data-help="tools" onPointerDown={e => e.stopPropagation()} onPointerUp={e => e.stopPropagation()}>
            {toolButton('mark', 'Annotate', <Crosshair size={17} />)}
            {toolButton('zoom', 'Zoom: drag a box around the bee', <Search size={17} />)}
            <div className="zoom-steps">
              <button aria-label="Zoom out" title="Zoom out" disabled={view.z === 1} onClick={() => zoomAt(1 / 1.5)}><Minus size={12} /></button>
              <button aria-label="Zoom in" title="Zoom in" onClick={() => zoomAt(1.5)}><Plus size={12} /></button>
            </div>
            {toolButton('pan', 'Move the picture', <Hand size={17} />, view.z === 1)}
            <button aria-label="Fit the video" title="Fit the video" disabled={view.z === 1} onClick={() => setView({ z: 1, x: 0, y: 0 })}><Maximize2 size={17} /></button>
          </div>
          {error && <p className="stage-error" role="alert">{error}</p>}
        </div>

        <div className="transport">
          <span className="steps" data-help="step">
            <button className="icon" data-help="start" aria-label="Go to the start" title="Go to the start" onClick={() => jump(0)}><SkipBack size={18} /></button>
            {stepButton(-1, 'Back 1 frame', <ChevronLeft size={22} />)}
            <button className="play" data-help="play" aria-label={playing ? 'Pause' : 'Play'} title="Space. Hold Space to play at half speed." onClick={toggle}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
            {stepButton(1, 'Forward 1 frame', <ChevronRight size={22} />)}
          </span>
          <span className="readout"><output aria-label="Time">{times[now].toFixed(2)}</output> s</span>
          <span className="readout"><output className="frame-no" aria-label="Frame">{now}</output> of {times.length - 1}</span>
          <label className="pill" data-help="speed" title="Playback speed"><Gauge size={16} /><select aria-label="Playback speed" value={rate} onChange={e => setRate(+e.target.value)}>
            {[0.1, 0.25, 0.5, 1, 2].map(r => <option key={r} value={r}>{r}×</option>)}</select></label>
          <button className="icon" data-help="hide" aria-pressed={hide} aria-label="Hide marks" title={hide ? 'Show marks' : 'Hide marks'} onClick={() => setHide(h => !h)}>{hide ? <EyeOff size={18} /> : <Eye size={18} />}</button>
        </div>
        <Timeline {...{ times, now, dances, isLit, jump }} />
      </main>

      <Splitter dir="v" size={side} setSize={setSide} grow={-1} label="Resize the dancers panel" />
      <aside className="sidebar" style={{ width: side }}>
        <div className="panel-head"><h2>Dancers</h2></div>
        {p.settings && <div className="settings">
          <p>Camera tilt: {skew.toFixed(1)}°</p>
          <button aria-pressed={!!tiltMode} onClick={() => { stopList(); el.current?.pause(); p.setPending(null); setTool('mark'); setTiltMode('bottom'); }}>Set from a vertical line</button>
          {(skew !== 0 || p.tiltLine) && <button onClick={() => { p.setSkew(0); p.setTiltLine(null); }}>Reset</button>}
          {video.times ? <p className="muted">{((times.length - 1) / (times[times.length - 1] - times[0])).toFixed(2)} frames per second</p>
            : <label>Frames per second <input type="number" min={1} max={1000} step="any" value={fps} onChange={e => { if (+e.target.value > 0) setFps(+e.target.value); }} /></label>}
        </div>}
        <div data-help="runs">
          <table className="runs">
            <thead><tr><th>Run</th><th>Start</th><th>End</th><th>Duration</th><th>Angle</th><th /></tr></thead>
            <tbody>{dances.map((d, i) => {
              const s = danceStats(d.runs, skew), on = i === active;
              return <Fragment key={d.id}>
                <tr className={on ? 'dance on' : 'dance'} onMouseEnter={() => setHover({ dancer: i })} onMouseLeave={() => setHover(null)}>
                  <td colSpan={3}><button className="pick" aria-pressed={on} onClick={() => { p.setActive(i); if (!on) p.setPending(null); }}><span className="swatch" style={{ background: dancerColor(i) }} />Dancer {i + 1}</button></td>
                  <td>{s && `${s.mean.toFixed(2)} s`}</td><td>{s && `${s.angle.toFixed(0)}°`}</td>
                  <td className="acts">{s && <>
                    <button className="icon" aria-label={`Play all runs of dancer ${i + 1}`} title="Play all runs" onClick={() => playRuns(d.runs)}><ListVideo size={16} /></button></>}
                    {(dances.length > 1 || s) && <button className="icon" aria-label={`Delete dancer ${i + 1}`} title="Delete dancer" onClick={() => removeDance(i)}><Trash2 size={15} /></button>}</td>
                </tr>
                {d.runs.map((r, j) => (
                  <tr key={r.id} className={r.id === playingRun ? 'run playing' : 'run'}
                    onMouseEnter={() => setHover({ dancer: i, run: r.id })} onMouseLeave={() => setHover(null)}>
                    <td>{i + 1}.{j + 1}</td>{timeCell(r.start)}{timeCell(r.end)}
                    <td>{runDuration(r).toFixed(2)} s</td><td>{runAngle(r, skew).toFixed(0)}°</td>
                    <td className="acts">
                      {r.id === playingRun ? <button className="icon" data-help="play-run" aria-label="Stop" title="Stop" onClick={toggle}><Pause size={15} /></button>
                        : <button className="icon" data-help="play-run" aria-label={`Play run ${i + 1}.${j + 1}`} title="Play this run" onClick={() => playRuns([r])}><Play size={15} /></button>}
                      <button className="icon" aria-label={`Delete run ${i + 1}.${j + 1}`} title="Delete run" onClick={() => removeRun(i, r.id)}><X size={16} /></button></td>
                  </tr>))}
                {!s && on && <tr><td colSpan={6} className="muted">No runs yet. Mark 4 runs of the same bee.</td></tr>}
              </Fragment>;
            })}</tbody>
          </table>
          <button className="new-dancer" data-help="new" title="N" onClick={addDance}><Plus size={15} />New dancer</button>
        </div>
      </aside>
    </>
  );
}

function Dot({ m, px, color }: { m: { x: number; y: number }; px: number; color: string }) {
  return <circle className="dot" cx={m.x} cy={m.y} r={4.5 / px} fill={color} stroke="#0f172a" strokeWidth={1.5 / px} />;
}

/** A run: a dot at the start, and an arrow whose tip is the end. */
function RunMark({ a, b, px, label, color, lit }: { a: Mark; b: Mark; px: number; label: string; color: string; lit: boolean }) {
  const len = Math.hypot(b.x - a.x, b.y - a.y), ang = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
  const h = Math.min(13 / px, len * 0.7), w = h * 0.42;
  return <g className="run-mark" opacity={lit ? 1 : FADED}>
    <g className="shaft" transform={`translate(${b.x} ${b.y}) rotate(${ang})`}>
      <line x1={-len} x2={-h * 0.8} stroke={color} strokeWidth={2 / px} />
      <path className="head" d={`M0 0L${-h} ${-w}L${-h * 0.8} 0L${-h} ${w}Z`} fill={color} stroke="#0f172a" strokeWidth={1 / px} strokeLinejoin="round" /></g>
    <Dot m={a} px={px} color={color} />
    <text x={b.x + 9 / px} y={b.y - 7 / px} fontSize={12 / px} strokeWidth={3 / px} fill={color}>{label}</text>
  </g>;
}
