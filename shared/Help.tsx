import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, X } from 'lucide-react';

/**
 * Markup of the guide text: **bold**, and [term](target@page), where `target` is a data-help name to outline in the
 * app on hover and `page` is a guide page to open on click. Either part can be left out. [text](!name) opens the
 * address `name` from the app's list of links. {Space} is a key of the keyboard, and {icon:name} an icon from the app's list.
 */
export type Block = string | { h: string } | { ul: string[] } | { fig: 'dance' | 'angles' } | { keys: [string, string][] };
/** Pages of one `group` must be next to each other. The group is a heading in the Help menu. */
export interface Page { id: string; title: string; group?: string; blocks: Block[] }
const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').replace(/\{([^}]+)\}/g, '$1');
const textOf = (b: Block): string => typeof b === 'string' ? plain(b) : 'h' in b ? b.h : 'ul' in b ? b.ul.map(plain).join(' ') : 'keys' in b ? b.keys.flat().map(plain).join(' ') : '';

interface Ctx { go: (page: string) => void; hover: (t: string | null) => void; links: Record<string, string>; icons?: Record<string, ReactNode> }

/** Renders the markup described above. */
export function rich(s: string, c: Ctx): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]*\)|\{[^}]+\})/).map((part, i) => {
    if (part.startsWith('**')) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith('{icon:')) return <span key={i} className="inline-icon">{c.icons?.[part.slice(6, -1)]}</span>;
    if (part.startsWith('{')) return <kbd key={i}>{part.slice(1, -1)}</kbd>;
    const m = /^\[([^\]]+)\]\(([^)]*)\)$/.exec(part);
    if (!m) return part;
    if (m[2].startsWith('!')) return <a key={i} href={c.links[m[2].slice(1)]} target="_blank" rel="noreferrer">{m[1]}</a>;
    const [target, page] = m[2].split('@');
    const over = target ? { onMouseEnter: () => c.hover(target), onMouseLeave: () => c.hover(null), onFocus: () => c.hover(target), onBlur: () => c.hover(null) } : {};
    return page ? <button key={i} className={target ? 'link term' : 'link'} {...over} onClick={() => { c.hover(null); c.go(page); }}>{m[1]}</button>
      : <span key={i} className="term" tabIndex={0} {...over}>{m[1]}</span>;
  });
}

export function Help({ guide: GUIDE, page, setPage, setHover, links }: {
  guide: Page[]; page: string; setPage: (p: string | null) => void; setHover: (t: string | null) => void; links: Record<string, string>;
}) {
  const [query, setQuery] = useState('');
  const [back, setBack] = useState<string[]>([]);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => { body.current?.scrollTo({ top: 0 }); setQuery(''); }, [page]);
  useEffect(() => () => setHover(null), []);
  const go = (p: string) => { if (p !== page) setBack(b => [...b, page]); setPage(p); };
  const c: Ctx = { go, hover: setHover, links };
  const q = query.trim().toLowerCase();
  const hits = q ? GUIDE.flatMap(p => {
    const text = p.blocks.map(textOf).join(' '), at = text.toLowerCase().indexOf(q);
    if (at < 0 && !p.title.toLowerCase().includes(q)) return [];
    return [{ p, bit: at < 0 ? '' : `${at > 40 ? '…' : ''}${text.slice(Math.max(0, at - 40), at + 70)}…` }];
  }) : null;
  const cur = GUIDE.find(p => p.id === page) ?? GUIDE[0];

  return (
    <aside className="help" aria-label="Help">
      <div className="help-bar">
        <button className="icon" aria-label="Back" title="Back" disabled={!back.length} onClick={() => { setPage(back[back.length - 1]); setBack(b => b.slice(0, -1)); }}><ChevronLeft size={16} /></button>
        <input type="search" placeholder="Search" aria-label="Search the help" value={query} onChange={e => setQuery(e.target.value)} />
        <button className="icon" aria-label="Close help" title="Close" onClick={() => setPage(null)}><X size={16} /></button>
      </div>
      <div className="help-body" ref={body}>
        {hits ? (hits.length ? hits.map(h => <p key={h.p.id}><button className="link" onClick={() => { setQuery(''); go(h.p.id); }}>{h.p.title}</button><br /><small>{h.bit}</small></p>) : <p>Nothing found.</p>)
          : <>
            <label className="toc">Page <select value={cur.id} onChange={e => go(e.target.value)}>{GUIDE.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></label>
            <h2>{cur.title}</h2>
            {cur.blocks.map((b, i) => <BlockView key={i} b={b} c={c} />)}
          </>}
      </div>
    </aside>
  );
}

function BlockView({ b, c }: { b: Block; c: Ctx }) {
  if (typeof b === 'string') return <p>{rich(b, c)}</p>;
  if ('h' in b) return <h3>{b.h}</h3>;
  if ('ul' in b) return <ul>{b.ul.map((x, i) => <li key={i}>{rich(x, c)}</li>)}</ul>;
  if ('keys' in b) return <table><tbody>{b.keys.map(([k, v]) => <tr key={k}><th>{rich(k, c)}</th><td>{v}</td></tr>)}</tbody></table>;
  return b.fig === 'dance' ? <DanceFigure /> : <AngleFigure />;
}

const Arrow = ({ id, fill }: { id: string; fill: string }) =>
  <marker id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 8 4 0 8z" fill={fill} /></marker>;

function DanceFigure() {
  return <svg className="fig" viewBox="0 0 320 170" role="img" aria-label="A waggle run is the straight zigzag in the middle. The bee returns to its start by the left, then by the right.">
    <defs><Arrow id="d1" fill="#38bdf8" /><Arrow id="d2" fill="#94a3b8" /></defs>
    <path d="M154 30C120 0 60 35 60 85S120 170 154 142" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 4" markerEnd="url(#d2)" />
    <path d="M166 30C200 0 260 35 260 85S200 170 166 142" fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4 4" markerEnd="url(#d2)" />
    <path d="M160 140l-7-8 14-10-14-10 14-10-14-10 14-10-14-10 14-10-7-8V36" fill="none" stroke="#38bdf8" strokeWidth="2.5" markerEnd="url(#d1)" />
    <text x="176" y="82">Waggle run</text><text x="176" y="96" className="dim">mark this</text>
    <text x="4" y="22" className="dim">Return walk</text><text x="258" y="22" className="dim">Return walk</text>
    <text x="172" y="40" className="dim">last waggle</text><text x="172" y="132" className="dim">first waggle</text>
  </svg>;
}

function AngleFigure() {
  // Dance angle 40 deg; azimuth 200 deg; heading 240 deg.
  const pt = (cx: number, deg: number, r: number) => [cx + r * Math.sin(deg * Math.PI / 180), 95 - r * Math.cos(deg * Math.PI / 180)];
  const ray = (cx: number, deg: number, r: number) => { const [x2, y2] = pt(cx, deg, r); return { x1: cx, y1: 95, x2, y2 }; };
  const arc = (cx: number, a: number, b: number, r: number) => { const [x, y] = pt(cx, a, r), [X, Y] = pt(cx, b, r); return `M${x} ${y}A${r} ${r} 0 0 1 ${X} ${Y}`; };
  return <svg className="fig" viewBox="0 0 320 190" role="img" aria-label="Left: on the comb, the dance is 40 degrees right of straight up. Right: outside, the flowers are 40 degrees clockwise from the sun.">
    <defs><Arrow id="a1" fill="#38bdf8" /><Arrow id="a2" fill="#94a3b8" /></defs>
    <text x="75" y="12" textAnchor="middle">On the comb</text><text x="235" y="12" textAnchor="middle">Outside, from above</text>
    <line {...ray(75, 0, 62)} stroke="#94a3b8" strokeWidth="1.5" markerEnd="url(#a2)" /><text x="70" y="42" textAnchor="end" className="dim">up</text>
    <line {...ray(75, 40, 62)} stroke="#38bdf8" strokeWidth="2.5" markerEnd="url(#a1)" /><text x="120" y="50">run</text>
    <path d={arc(75, 0, 40, 34)} fill="none" stroke="#e2e8f0" /><text x="100" y="93">40°</text>
    <circle cx="235" cy="95" r="58" fill="none" stroke="#475569" /><text x="235" y="33" textAnchor="middle" className="dim">N</text>
    <line {...ray(235, 200, 58)} stroke="#94a3b8" strokeWidth="1.5" markerEnd="url(#a2)" /><text x="215" y="168" textAnchor="middle" className="dim">sun, 200°</text>
    <line {...ray(235, 240, 58)} stroke="#38bdf8" strokeWidth="2.5" markerEnd="url(#a1)" /><text x="180" y="139" textAnchor="end">flowers, 240°</text>
    <path d={arc(235, 200, 240, 22)} fill="none" stroke="#e2e8f0" /><text x="207" y="136" textAnchor="middle" fontSize="10">40°</text>
  </svg>;
}
