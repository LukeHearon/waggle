import { useState } from 'react';

/** Size of a panel that is resized by dragging its edge. Remembered in this browser. */
export function usePanelSize(key: string, initial: number, min: number, max: number) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const [size, set] = useState(() => { const n = Number(localStorage.getItem(key)); return n ? clamp(n) : initial; });
  return [size, (n: number) => { set(clamp(n)); localStorage.setItem(key, String(clamp(n))); }] as const;
}

/** `grow` is the direction (+1 or -1) of pointer travel that makes the panel larger. */
export function Splitter({ dir, size, setSize, grow, label }: { dir: 'v' | 'h'; size: number; setSize: (n: number) => void; grow: 1 | -1; label: string }) {
  const down = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget, from = dir === 'v' ? e.clientX : e.clientY;
    el.setPointerCapture(e.pointerId);
    el.onpointermove = m => setSize(size + grow * ((dir === 'v' ? m.clientX : m.clientY) - from));
    el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
  };
  return <div className={`splitter ${dir}`} role="separator" aria-label={label} aria-orientation={dir === 'v' ? 'vertical' : 'horizontal'} onPointerDown={down} />;
}
