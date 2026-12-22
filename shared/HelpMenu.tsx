import { Fragment, useEffect, useRef, useState } from 'react';
import { ChevronDown, CircleHelp } from 'lucide-react';
import type { Page } from './Help.tsx';

/** The Help button in the title bar: a menu of the guide pages, under their group headings. */
export function HelpMenu({ guide, page, setPage }: { guide: Page[]; page: string | null; setPage: (p: string) => void }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null), button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!root.current!.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);
  return (
    <div className="help-menu" ref={root}
      onBlur={e => { if (e.relatedTarget && !root.current!.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={e => {
        if (!open) return;
        if (e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current!.focus(); }
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); e.stopPropagation();
          const items = [...root.current!.querySelectorAll<HTMLElement>('.menu button')], at = items.indexOf(document.activeElement as HTMLElement);
          items[e.key === 'ArrowDown' ? Math.min(at + 1, items.length - 1) : Math.max(at - 1, 0)].focus();
        }
      }}>
      <button ref={button} aria-expanded={open} onClick={() => setOpen(o => !o)}><CircleHelp size={16} />Help<ChevronDown size={14} /></button>
      {open && <nav className="menu" aria-label="Help pages">{guide.map((p, i) => (
        <Fragment key={p.id}>
          {p.group && p.group !== guide[i - 1]?.group && <h2>{p.group}</h2>}
          <button aria-current={p.id === page ? 'page' : undefined} onClick={() => { setPage(p.id); setOpen(false); }}>{p.title}</button>
        </Fragment>))}</nav>}
    </div>
  );
}
