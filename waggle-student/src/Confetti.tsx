import { useEffect, useRef } from 'react';
import { dancerColor } from './results.ts';

const PIECES = 160, LIFE_SEC = 4, GRAVITY = 1100, DRAG = 1.3;

/** One burst from both lower corners of the window. Draws nothing for people who asked for less motion. */
export function Confetti() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current!, g = c.getContext('2d');
    if (!g || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const w = c.width = innerWidth, h = c.height = innerHeight;
    const bits = Array.from({ length: PIECES }, (_, i) => {
      const left = i % 2 === 0, angle = (50 + Math.random() * 35) * Math.PI / 180, speed = Math.sqrt(h) * (30 + Math.random() * 35);
      return { x: left ? 0 : w, y: h, vx: Math.cos(angle) * speed * (left ? 1 : -1), vy: -Math.sin(angle) * speed,
        size: 6 + Math.random() * 6, turn: Math.random() * 6, spin: (Math.random() - 0.5) * 14, color: dancerColor(i) };
    });
    const t0 = performance.now();
    let last = t0, raf = 0;
    const draw = (now: number) => {
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)), age = (now - t0) / 1000;
      last = now;
      g.clearRect(0, 0, w, h);
      if (age > LIFE_SEC) return;
      g.globalAlpha = Math.min(1, LIFE_SEC - age);
      for (const b of bits) {
        b.vx -= b.vx * DRAG * dt; b.vy += (GRAVITY - b.vy * DRAG) * dt;
        b.x += b.vx * dt; b.y += b.vy * dt; b.turn += b.spin * dt;
        g.setTransform(Math.cos(b.turn), Math.sin(b.turn), -Math.sin(b.turn), Math.cos(b.turn), b.x, b.y);
        g.fillStyle = b.color;
        g.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);
  return <canvas className="confetti" ref={canvas} aria-hidden="true" />;
}
