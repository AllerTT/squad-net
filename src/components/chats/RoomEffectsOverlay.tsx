import { useEffect, useRef } from 'react';
import type { RoomEffectId } from '../../types/domain';

export interface RoomEffectsOverlayProps {
  effectId: RoomEffectId | null;
  disabled?: boolean;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  char?: string;
}

const MATRIX_CHARS = '01アイウエオカキクケコサシスセソ$#@%';

export function RoomEffectsOverlay({
  effectId,
  disabled = false,
}: RoomEffectsOverlayProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!effectId || disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      canvas.width = parent.clientWidth;
      canvas.height = parent.clientHeight;
    };
    resize();

    const count = effectId === 'rain' ? 55 : effectId === 'matrix' ? 36 : 32;
    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random() * (canvas.width || 600),
      y: Math.random() * (canvas.height || 400),
      vx:
        effectId === 'autumn' || effectId === 'spring'
          ? (Math.random() - 0.3) * 0.9
          : effectId === 'summer'
            ? (Math.random() - 0.5) * 0.6
            : effectId === 'rain'
              ? -0.8
              : (Math.random() - 0.5) * 0.35,
      vy:
        effectId === 'rain'
          ? 5 + Math.random() * 4
          : effectId === 'matrix'
            ? 2.2 + Math.random() * 2.5
            : effectId === 'summer'
              ? (Math.random() - 0.5) * 0.5
              : 0.7 + Math.random() * 1.1,
      size:
        effectId === 'snow'
          ? 2 + Math.random() * 2.5
          : effectId === 'autumn' || effectId === 'spring'
            ? 3.5 + Math.random() * 2.5
            : effectId === 'summer'
              ? 2 + Math.random() * 2
              : 11,
      alpha: 0.25 + Math.random() * 0.45,
      char: MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)],
    }));

    const render = () => {
      const w = canvas.width;
      const h = canvas.height;
      if (w > 0 && h > 0) {
        ctx.clearRect(0, 0, w, h);

        for (let i = 0; i < particles.length; i += 1) {
          const p = particles[i];
          const sway =
            effectId === 'snow' || effectId === 'autumn' || effectId === 'spring'
              ? Math.sin(p.y * 0.025 + i) * 0.35
              : 0;
          p.x += p.vx + sway;
          p.y += p.vy;

          if (effectId === 'summer') {
            p.alpha += (Math.random() - 0.5) * 0.04;
            p.alpha = Math.max(0.15, Math.min(0.75, p.alpha));
            if (p.x < 0) p.x = w;
            if (p.x > w) p.x = 0;
            if (p.y < 0) p.y = h;
            if (p.y > h) p.y = 0;
          } else {
            if (p.y > h + 10) {
              p.y = -10;
              p.x = Math.random() * w;
            }
            if (p.x > w + 10) p.x = -10;
            if (p.x < -10) p.x = w + 10;
          }

          ctx.save();
          ctx.globalAlpha = p.alpha;

          if (effectId === 'snow') {
            ctx.fillStyle = '#E0F2FE';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          } else if (effectId === 'autumn') {
            ctx.fillStyle = '#FB923C';
            ctx.translate(p.x, p.y);
            ctx.rotate(p.y * 0.03);
            ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
          } else if (effectId === 'spring') {
            ctx.fillStyle = '#F9A8D4';
            ctx.beginPath();
            ctx.ellipse(p.x, p.y, p.size, p.size * 0.55, p.y * 0.04, 0, Math.PI * 2);
            ctx.fill();
          } else if (effectId === 'summer') {
            ctx.fillStyle = '#BEF264';
            ctx.shadowColor = '#84CC16';
            ctx.shadowBlur = 8;
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
            ctx.fill();
          } else if (effectId === 'rain') {
            ctx.strokeStyle = '#7DD3FC';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - 2, p.y + 10);
            ctx.stroke();
          } else if (effectId === 'matrix') {
            ctx.fillStyle = '#84CC16';
            ctx.shadowColor = '#84CC16';
            ctx.shadowBlur = 4;
            ctx.font = '11px monospace';
            ctx.fillText(p.char || '1', p.x, p.y);
            if (Math.random() < 0.05) {
              p.char = MATRIX_CHARS[Math.floor(Math.random() * MATRIX_CHARS.length)];
            }
          }

          ctx.restore();
        }
      }
      animId = requestAnimationFrame(render);
    };

    window.addEventListener('resize', resize);
    animId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', resize);
    };
  }, [effectId, disabled]);

  if (!effectId || disabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-10 h-full w-full"
    />
  );
}
