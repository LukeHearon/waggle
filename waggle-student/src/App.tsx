import { useEffect, useRef, useState } from 'react';
import { FolderOpen, GraduationCap, Settings2, Table2 } from 'lucide-react';
import type { Dance, Mark } from '../../shared/types.ts';
import { Help } from '../../shared/Help.tsx';
import { HelpMenu } from '../../shared/HelpMenu.tsx';
import { Highlight } from '../../shared/Highlight.tsx';
import { ExportData } from './ExportData.tsx';
import { frameTimes } from './frames.ts';
import { GUIDE } from './guide.ts';
import { loadSession, newId, markRows, saveSession, type TiltLine, type VideoSource } from './results.ts';
import { Tracker } from './Tracker.tsx';
import type { Undo } from './practice.ts';
import { Walkthrough, type Moment, type Player } from './Walkthrough.tsx';

export interface Config { azimuthUrl: string }
const fresh = (): Dance => ({ id: newId(), runs: [] });

export function App({ cfg }: { cfg: Config }) {
  const [video, setVideo] = useState<VideoSource | null>(null);
  const [dances, setDances] = useState<Dance[]>(() => [fresh()]);
  const [active, setActive] = useState(0);
  const [skew, setSkew] = useState(0);
  const [tiltLine, setTiltLine] = useState<TiltLine | null>(null);
  const [settings, setSettings] = useState(false);
  const [pending, setPending] = useState<Mark | null>(null);
  const [counts, setCounts] = useState({ plays: 0, exports: 0 });
  const [exporting, setExporting] = useState(false);
  const exportButton = useRef<HTMLButtonElement>(null);
  const [helpPage, setHelpPage] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [walking, setWalking] = useState(false);
  const [moment, setMoment] = useState<Moment>({ frame: 0, t: 0, playing: false, tool: 'mark', tilting: false, hidden: false });
  const player = useRef<Player | null>(null);
  const [walkTarget, setWalkTarget] = useState<string | null>(null);
  const count = (k: keyof typeof counts) => setCounts(c => ({ ...c, [k]: c[k] + 1 }));

  const openVideo = (v: VideoSource) => {
    if (video) URL.revokeObjectURL(video.url);
    const saved = v.practice ? null : loadSession(`${v.name}.${v.size}`);
    setVideo(v);
    setDances(saved?.dances.length ? saved.dances : [fresh()]);
    setActive(saved?.dances.length ? saved.dances.length - 1 : 0);
    setSkew(saved?.skew ?? 0);
    setTiltLine(saved?.tiltLine ?? null);
    setPending(null);
  };
  const openFile = async (f?: File) => {
    if (f) openVideo({ name: f.name, size: f.size, url: URL.createObjectURL(f), practice: false, times: await frameTimes(f) });
  };
  const openPractice = async () => {
    const blob = await (await fetch('demo/dance.mp4')).blob();
    openVideo({ name: 'Practice video', size: 0, url: URL.createObjectURL(blob), practice: true, times: await frameTimes(blob) });
  };
  useEffect(() => { if (!exporting) exportButton.current?.focus({ preventScroll: true }); }, [exporting]);
  useEffect(() => { if (video && !video.practice) saveSession(`${video.name}.${video.size}`, { dances, skew, tiltLine }); }, [video, dances, skew, tiltLine]);

  const undoMark = (u: Undo) => {
    const run = dances[active]?.runs.at(-1);
    if (u === 'start') { setPending(null); return; }
    if (!run) return;
    setDances(ds => ds.map((d, i) => i === active ? { ...d, runs: d.runs.filter(r => r.id !== run.id) } : d));
    if (u === 'end') setPending(run.start);
  };
  const rows = video ? markRows(video.name, dances, skew) : [];
  const links = { azimuth: cfg.azimuthUrl };
  return (
    <div className="app" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!exporting) void openFile(e.dataTransfer.files[0]); }}>
      <header className="titlebar" inert={exporting}>
        <h1>Waggle Student</h1>
        <label className="button" data-help="open"><FolderOpen size={16} />Open video
          <input type="file" accept="video/*,.mov,.mp4,.m4v,.webm" onChange={e => { void openFile(e.target.files?.[0]); e.target.value = ''; }} /></label>
        <span className="filename muted" title={video?.name}>{video?.name}</span>
        <div className="right">
          <button ref={exportButton} data-help="export" disabled={!rows.length} title={rows.length ? undefined : 'Mark a run first'} onClick={() => setExporting(true)}><Table2 size={16} />Export Data</button>
          <button className="icon" data-help="tilt" aria-label="Camera settings" title="Camera settings" aria-pressed={settings} disabled={!video} onClick={() => setSettings(s => !s)}><Settings2 size={17} /></button>
          <button onClick={() => setWalking(true)}><GraduationCap size={16} />Walkthrough</button>
          <HelpMenu guide={GUIDE} page={helpPage} setPage={setHelpPage} />
        </div>
      </header>
      <div className="workspace" inert={exporting}>
        {video ? <Tracker {...{ video, dances, setDances, active, setActive, skew, setSkew, tiltLine, setTiltLine, settings, pending, setPending, count, player }} blocked={exporting} onMoment={walking ? setMoment : undefined} />
          : <div className="nothing"><p>Open a video of the observation hive, or drop one here.</p></div>}
        {helpPage !== null && <Help guide={GUIDE} page={helpPage} setPage={setHelpPage} setHover={setHover} links={links} />}
      </div>
      {exporting && video && <ExportData rows={rows} video={video.name} onExported={() => count('exports')} onClose={() => setExporting(false)} />}
      {walking && <Walkthrough state={{ ...counts, ...moment, practice: !!video?.practice, pending, exporting, runs: dances[active]?.runs ?? [], allRuns: dances.flatMap(d => d.runs) }}
        player={player} undo={undoMark} links={links} openPractice={openPractice} setTarget={setWalkTarget} openHelp={setHelpPage} shift={helpPage !== null}
        onClose={() => { setWalking(false); setWalkTarget(null); }} />}
      <Highlight target={hover ?? walkTarget} pulse={!hover} />
    </div>
  );
}
