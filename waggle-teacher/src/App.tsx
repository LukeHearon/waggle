import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { ChevronDown, ChevronRight, Eye, EyeOff, Import, LocateFixed, RefreshCw, Sheet, TriangleAlert } from 'lucide-react';
import type { Calibration, Site } from '../../shared/types.ts';
import { distanceOf, gridAt, headingOf, toLatLon, toMetres, type Grid } from '../../shared/math.ts';
import { Help } from '../../shared/Help.tsx';
import { HelpMenu } from '../../shared/HelpMenu.tsx';
import { Highlight } from '../../shared/Highlight.tsx';
import { Splitter, usePanelSize } from '../../shared/Splitter.tsx';
import { groupsOf, rangeOf, regionsOf, select, type Region } from './hives.ts';
import { makeGuide } from './guide.ts';
import { SheetForm } from './SheetForm.tsx';
import { loadSheet, sheetIdOf, type MapDance, type SheetData } from './sheet.ts';

export interface Config { refreshSec: number; calibration: Calibration; map: { extentKm: number; cellM: number } }

/** One-hue ramp from the old QGIS style file (all_dances.qml). */
const RAMP = ['#fee0d3', '#fcbda4', '#fc9677', '#fb7050', '#f14431', '#d32020', '#ac1016', '#67000d'];
const rgb = RAMP.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)));
/** s = 0..1 along the legend. Low values fade out so that the map stays readable. */
function color(s: number): [number, number, number, number] {
  const x = s * (rgb.length - 1), i = Math.min(rgb.length - 2, Math.floor(x)), f = x - i;
  const [r, g, b] = rgb[i].map((c, k) => c + (rgb[i + 1][k] - c) * f);
  return [r, g, b, 255 * Math.min(1, Math.max(0, (s - 0.06) * 5))];
}
/** Square root, so that far dances (spread over many cells) stay visible beside near ones. */
const scale = (p: number, top: number) => (top ? Math.min(1, Math.sqrt(p / top)) : 0);
/** Value at the dark end of the legend. A few squares beside the hive can be far above the rest, so they do not set it. */
function topOf(g: Grid) {
  const v = g.p.filter(p => p > g.max / 1000).sort();
  const top = v[Math.floor(v.length * 0.995)] ?? 0;
  return top < 0.7 * g.max ? top : g.max;
}

const pct = (p: number) => p === 0 ? '0%' : p < 0.00001 ? '< 0.001%' : `${(p * 100).toFixed(p >= 0.1 ? 0 : p >= 0.01 ? 1 : p >= 0.001 ? 2 : 3)}%`;
const km = (m: number) => m < 950 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;


interface Example { name: string; sites: Site[]; dances: MapDance[] }
const OPACITY = 0.8;
const toggled = (s: ReadonlySet<string>, k: string) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; };
const KEY = 'waggle.sheet';
/** The sheet in the address of the page, so that it can be bookmarked, or else the one used last in this browser. */
const savedSheet = () => sheetIdOf(new URLSearchParams(location.search).get('sheet') ?? '') ?? sheetIdOf(localStorage.getItem(KEY) ?? '');
const LINKS = { template: 'class-sheet-template.xlsx', newSheet: 'https://sheets.new', calibration: 'https://arxiv.org/abs/2405.12998' };
const EMPTY: SheetData = { dances: [], sites: [], problems: [], hidden: 0 };

export function App({ cfg }: { cfg: Config }) {
  const [sheet, setSheet] = useState<SheetData | null>(null);
  const [example, setExample] = useState<Example | null>(null);
  const [sheetId, setSheetId] = useState(savedSheet);
  const [fileName, setFileName] = useState('');   // set when the dances come from an Excel file
  const [asking, setAsking] = useState(!sheetId);
  const [updated, setUpdated] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [source, setSource] = useState<'class' | 'example'>('class');
  const [section, setSection] = useState('');
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const anchor = useRef<string | null>(null);     // the row that a Shift selection starts from
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());   // keys of groups that are off the map
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());       // keys of groups whose dances are listed
  const [readout, setReadout] = useState<{ d: number; b: number; p: number; hive: string } | null>(null);
  const [helpPage, setHelpPage] = useState<string | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [side, setSide] = usePanelSize('waggle.teacher.side', 350, 300, 600);
  const guide = useMemo(() => makeGuide(cfg), [cfg]);
  const sheetUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/edit`;

  // --- data -------------------------------------------------------------------------------------
  const current = useRef(sheetId);
  current.current = sheetId;
  const loading = useRef('');
  const last = useRef('');
  const refresh = async () => {
    const id = current.current;
    if (!id || loading.current === id) return;
    loading.current = id; setBusy(true);
    try {
      const d = await loadSheet(id);
      if (current.current !== id) return;               // another sheet was chosen meanwhile
      const key = JSON.stringify(d);
      if (key !== last.current) { last.current = key; setSheet(d); }   // unchanged data must not redraw the map
      setUpdated(new Date()); setError('');
    } catch (e) {
      if (current.current !== id) return;
      setError(e instanceof TypeError ? 'The class sheet could not be read. Check the internet connection, and that the sheet is shared with “Anyone with the link”.' : (e as Error).message);
    }
    loading.current = ''; setBusy(false);
  };
  useEffect(() => {
    void fetch('demo/example.json').then(r => r.json()).then(setExample, () => { /* the example data is optional */ });
  }, []);
  useEffect(() => {
    if (!sheetId) return;
    setFileName('');
    localStorage.setItem(KEY, sheetId);
    history.replaceState(null, '', `?sheet=${sheetId}`);
    last.current = ''; setSheet(null); setUpdated(null); setError('');
    void refresh();
    const id = setInterval(() => { if (!document.hidden) void refresh(); }, cfg.refreshSec * 1000);
    return () => clearInterval(id);
  }, [sheetId]);

  const data = sheet ?? EMPTY;
  const all = source === 'class' ? data.dances : example?.dances ?? [];
  const sites = source === 'class' ? data.sites : example?.sites ?? [];
  const distinct = (f: (d: MapDance) => string) => [...new Set(all.map(f).filter(Boolean))].sort();
  const sections = useMemo(() => distinct(d => d.section), [all]);
  const groups = useMemo(() => groupsOf(all.filter(d => !section || d.section === section), sites), [all, sites, section]);
  const both = !!example && !!(sheetId || fileName);   // class dances and example dances to choose from
  const total = groups.reduce((n, g) => n + g.dances.length, 0);
  const visible = useMemo(() => groups.filter(g => !hidden.has(g.key)), [groups, hidden]);
  const chosen = useMemo(() => visible.flatMap(g => g.dances).filter(d => picked.has(d.id)).length, [visible, picked]);
  // The selected dances, or all of them if none is selected.
  const regions = useMemo(() => regionsOf(chosen ? visible.map(g => ({ ...g, dances: g.dances.filter(d => picked.has(d.id)) })) : visible,
    cfg.calibration, cfg.map.extentKm * 1000, cfg.map.cellM), [visible, chosen, picked]);
  const { top, max } = useMemo(() => ({ top: Math.max(0, ...regions.map(r => topOf(r.grid))), max: Math.max(0, ...regions.map(r => r.grid.max)) }), [regions]);
  const clear = () => { setPicked(new Set()); anchor.current = null; };
  const click = (e: React.MouseEvent, id: string) => {
    const order = visible.filter(g => open.has(g.key)).flatMap(g => g.dances.map(d => d.id));
    setPicked(select(picked, id, order, anchor.current, { add: e.metaKey || e.ctrlKey, range: e.shiftKey }));
    if (!e.shiftKey || anchor.current === null) anchor.current = id;
  };
  const switchTo = (s: 'class' | 'example') => { setSource(s); setSection(''); setHidden(new Set()); setOpen(new Set()); clear(); };

  // --- Leaflet ----------------------------------------------------------------------------------
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  // A hive is on the map unless all its dances are hidden.
  const pinned = sites.filter(s => { const own = groups.filter(g => g.site === s); return !own.length || own.some(g => visible.includes(g)); });
  const latest = useRef<{ regions: Region[]; hives: Site[] }>({ regions, hives: [] });
  latest.current = { regions, hives: pinned };
  useEffect(() => {
    const m = L.map(box.current!, { zoomControl: true }).setView([0, 0], 13);
    const street = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    const photo = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, attribution: 'Imagery © <a href="https://www.esri.com">Esri</a>, Maxar, Earthstar Geographics, and the GIS User Community',
    });
    L.control.layers({ Map: street, Satellite: photo }, undefined, { collapsed: false }).addTo(m);
    L.control.scale({ imperial: true }).addTo(m);
    m.on('mousemove', e => {
      const { lat, lng } = e.latlng;
      const from = latest.current.hives.map(h => { const { east, north } = toMetres(h, lat, lng); return { hive: h.name, east, north, d: Math.hypot(east, north) }; }).sort((a, b) => a.d - b.d)[0];
      if (!from) { setReadout(null); return; }
      const p = latest.current.regions.map(r => { const { east, north } = toMetres(r.origin, lat, lng); return gridAt(r.grid, east, north); });
      setReadout({ hive: from.hive, d: from.d, b: headingOf(Math.atan2(from.east, from.north) * 180 / Math.PI, 0), p: Math.max(0, ...p) });
    });
    m.on('mouseout', () => setReadout(null));
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current!);
    map.current = m;
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  const zoomTo = (gs: { site: Site; dances: MapDance[] }[]) => map.current!.fitBounds(L.latLngBounds(gs.flatMap(g => {
    const r = rangeOf(g.dances, cfg.calibration, cfg.map.extentKm * 1000);
    return [toLatLon(g.site, -r, -r), toLatLon(g.site, r, r)];
  })));
  // Show all hives that have dances, once for each set of hives: the map must not move when dances come in during class.
  const shownFor = useRef('');
  useEffect(() => {
    const key = source + JSON.stringify(sites) + !!all.length;
    if (!sites.length || shownFor.current === key) return;
    shownFor.current = key;
    zoomTo(total ? groups : sites.map(site => ({ site, dances: [] })));
  }, [sites, source, all]);

  const pins = JSON.stringify(pinned);
  useEffect(() => {
    const g = L.layerGroup((JSON.parse(pins) as Site[]).map(site => L.circleMarker([site.lat, site.lon], { radius: 6, color: '#fff', weight: 2, fillColor: '#111', fillOpacity: 1 })
      .bindTooltip(document.createTextNode(site.name) as unknown as HTMLElement))).addTo(map.current!);
    return () => { g.remove(); };
  }, [pins]);

  useEffect(() => {
    const drawn = regions.map(({ grid, origin }) => {
      const c = document.createElement('canvas');
      c.width = grid.nx; c.height = grid.ny;
      const ctx = c.getContext('2d')!, img = ctx.createImageData(grid.nx, grid.ny);
      for (let i = 0; i < grid.p.length; i++) if (grid.p[i] > 0) img.data.set(color(scale(grid.p[i], top)), i * 4);
      ctx.putImageData(img, 0, 0);
      return L.imageOverlay(c.toDataURL(), [toLatLon(origin, grid.west, grid.north - grid.ny * grid.cell), toLatLon(origin, grid.west + grid.nx * grid.cell, grid.north)],
        { opacity: OPACITY, interactive: false }).addTo(map.current!);
    });
    return () => drawn.forEach(o => o.remove());
  }, [regions, top]);

  const ramp = `linear-gradient(to right, ${Array.from({ length: 11 }, (_, i) => { const [r, g, b, a] = color(i / 10); return `rgba(${r | 0},${g | 0},${b | 0},${(a / 255).toFixed(2)})`; }).join(',')})`;

  return (
    <div className="app">
      <header className="titlebar">
        <h1>Waggle Teacher</h1>
        {fileName ? <span className="muted">{fileName}, opened at {updated && clock(updated)}</span> : !sheetId ? <span className="muted">No class sheet chosen</span> : error ? <span className="warn status"><TriangleAlert size={15} />{updated ? `Not updated since ${clock(updated)}` : 'Class sheet not loaded'}</span>
          : <span className="muted">{updated ? `Class sheet read at ${clock(updated)}` : 'Reading the class sheet'}</span>}
        {sheetId && <button className="icon" aria-label="Read the sheet now" title="Read the sheet now" disabled={busy} onClick={() => void refresh()}><RefreshCw size={16} /></button>}
        <div className="right">
          {sheetId && <a className="button" href={sheetUrl} target="_blank" rel="noreferrer"><Sheet size={16} />Open class sheet</a>}
          <button data-help="choose" onClick={() => setAsking(true)}><Import size={16} />Import data</button>
          <HelpMenu guide={guide} page={helpPage} setPage={setHelpPage} />
        </div>
      </header>
      <div className="workspace">
        <aside className="sidebar" style={{ width: side }}>
          {error && <div className="block"><p className="warn" role="alert">{error}</p><button className="link" onClick={() => setHelpPage('sheet')}>How to share the sheet</button></div>}
          {(both || sections.length > 1) && <section className="block filters" data-help="filters">
            {both && <label>Dances<select value={source} onChange={e => switchTo(e.target.value as 'class' | 'example')}>
              <option value="class">This class ({data.dances.length})</option><option value="example">{example.name} ({example.dances.length})</option></select></label>}
            {sections.length > 1 && <label>Section<select value={section} onChange={e => setSection(e.target.value)}><option value="">All</option>{sections.map(s => <option key={s}>{s}</option>)}</select></label>}
          </section>}

          <section data-help="legend">
            <div className="panel-head"><h2>{chosen === 1 ? 'Probability that this dance points here' : 'Probability that at least one dance points here'}</h2></div>
            <div className="block">
              {max > 0 ? <><div className="ramp" style={{ backgroundImage: ramp }} />
                <div className="ticks">{[0, 0.5, 1].map(s => <span key={s}>{pct(top * s * s)}{s === 1 && top < max && ' or more'}</span>)}</div>
                <p className="muted">For each {cfg.map.cellM} m square. <button className="link" onClick={() => setHelpPage('probability')}>How to read this</button></p></>
                : <p className="muted">{source === 'class' && !sheetId && !fileName ? 'Import data to see dances.' : source === 'class' && !data.dances.length ? 'No dances in the class sheet yet.' : total && !visible.some(g => g.dances.length) ? 'All hives with dances are hidden.' : 'No dances match these filters.'}</p>}
            </div>
          </section>

          {source === 'class' && data.problems.length > 0 && <section data-help="problems">
            <div className="panel-head"><h2>To fix ({data.problems.length})</h2></div>
            <ul className="block problems">{data.problems.map((p, k) => <li key={k}><strong>{p.where}:</strong> {p.text}</li>)}</ul>
          </section>}

          <section data-help="list" className="list">
            <div className="panel-head"><h2>{chosen ? `${chosen} of ${total} dances selected` : total === 1 ? '1 dance' : `${total} dances`}</h2>
              <div className="right">{chosen ? <button className="link" onClick={clear}>Show all</button>
                : source === 'class' && data.hidden > 0 && <span className="muted">{data.hidden} {data.hidden === 1 ? 'run' : 'runs'} excluded</span>}</div></div>
            {groups.length > 0 && <table><thead><tr><th>{source === 'class' ? 'Video and dancer' : 'Dance'}</th><th>Duration</th><th>Distance</th><th>Heading</th></tr></thead>
              <tbody>{groups.map(({ key, site, year, dances }) => {
                const off = hidden.has(key), folded = !open.has(key), name = `${site.name}, ${year || 'no year'}`;
                return <Fragment key={key}>
                  <tr className={off ? 'hive off' : 'hive'}><td colSpan={4}><div>
                    <button className="fold" aria-expanded={!folded} onClick={() => setOpen(o => toggled(o, key))}>
                      {folded ? <ChevronRight size={15} /> : <ChevronDown size={15} />}<span className="hive-name">{name}</span><span className="muted">{dances.length}</span></button>
                    <button className="icon" aria-label={`Zoom to ${name}`} title="Zoom to this hive" onClick={() => zoomTo([{ site, dances }])}><LocateFixed size={15} /></button>
                    <button className="icon" aria-label={`${off ? 'Show' : 'Hide'} ${name}`} title={off ? 'Show on the map' : 'Hide from the map'} onClick={() => setHidden(h => toggled(h, key))}>{off ? <EyeOff size={15} /> : <Eye size={15} />}</button>
                  </div></td></tr>
                  {!folded && dances.map((d, k) => {
                    const on = !off && picked.has(d.id);
                    return <tr key={d.id} className={off ? 'dance off' : on ? 'dance on' : 'dance'} onClick={off ? undefined : e => click(e, d.id)}>
                      <td className="which"><button className="cell" aria-pressed={on} disabled={off} title={d.file}>{d.file ? <><span>{d.file}</span> {d.dancer}</> : k + 1}</button></td>
                      <td>{d.duration.toFixed(2)} s</td><td>{km(distanceOf(d.duration, cfg.calibration))}</td><td>{d.heading.toFixed(0)}°</td>
                    </tr>;
                  })}
                </Fragment>;
              })}</tbody></table>}
          </section>
        </aside>
        <Splitter dir="v" size={side} setSize={setSide} grow={1} label="Resize the panel" />
        <main className="map-wrap" data-empty={!sites.length || undefined}>
          <div className="map" ref={box} data-help="map" />
          {readout && <dl className={pinned.length > 1 ? 'readout num with-hive' : 'readout num'}>
            {pinned.length > 1 && <div><dt>Nearest hive</dt><dd>{readout.hive}</dd></div>}
            <div><dt>Distance</dt><dd>{km(readout.d)}</dd></div><div><dt>Heading</dt><dd>{readout.b.toFixed(0)}°</dd></div><div><dt>Probability</dt><dd>{pct(readout.p)}</dd></div>
          </dl>}
        </main>
        {helpPage !== null && <Help guide={guide} page={helpPage} setPage={setHelpPage} setHover={setHover} links={LINKS} />}
      </div>
      {asking && <SheetForm current={sheetId ? sheetUrl : ''} canClose={!!sheetId || !!fileName || source === 'example'} hasExample={!!example}
        onChoose={id => { setSheetId(id); switchTo('class'); setAsking(false); }}
        onFile={(d, name) => {
          // Forget the link, so that the next refresh cannot replace the file.
          setSheetId(null); localStorage.removeItem(KEY); history.replaceState(null, '', location.pathname);
          last.current = ''; setSheet(d); setFileName(name); setUpdated(new Date()); setError(''); switchTo('class'); setAsking(false);
        }}
        onExample={() => { switchTo('example'); setAsking(false); }} onClose={() => setAsking(false)}
        openHelp={() => { setAsking(false); setHelpPage('sheet'); }} />}
      <Highlight target={hover} />
    </div>
  );
}
const clock = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' });
