import { useEffect, useState } from 'react';

/** Outlines the control that carries data-help={target}. Used by the help guide and the walkthrough. */
export function Highlight({ target, pulse }: { target: string | null; pulse?: boolean }) {
  const [box, setBox] = useState<DOMRect | null>(null);
  useEffect(() => {
    if (!target) { setBox(null); return; }
    let raf = 0;
    const tick = () => {
      const r = document.querySelector(`[data-help="${target}"]`)?.getBoundingClientRect() ?? null;
      setBox(b => (b && r && b.x === r.x && b.y === r.y && b.width === r.width && b.height === r.height) || b === r ? b : r);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!box) return null;
  return <div className={pulse ? 'highlight pulse' : 'highlight'} style={{ left: box.x - 3, top: box.y - 3, width: box.width + 6, height: box.height + 6 }} />;
}
