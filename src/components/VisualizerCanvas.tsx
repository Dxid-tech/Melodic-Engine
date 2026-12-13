import React, { useEffect, useRef } from 'react';
import { audioEngine } from '../lib/audioEngine';

interface VisualizerCanvasProps {
  active: boolean;
  accentColor?: string;
  bars?: number;
  className?: string;
}

export const VisualizerCanvas: React.FC<VisualizerCanvasProps> = ({
  active,
  accentColor = '#f59e0b',
  bars = 36,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const render = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.max(100, Math.floor(rect.width * dpr));
      const h = Math.max(40, Math.floor(rect.height * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.clearRect(0, 0, w, h);
      const data = audioEngine.getFrequencyData(bars);
      const gap = Math.max(2 * dpr, w / (bars * 3.2));
      const barWidth = Math.max(2 * dpr, (w - gap * (bars - 1)) / bars);

      for (let i = 0; i < bars; i++) {
        const amp = active ? data[i] || 0.08 : 0.05;
        const barHeight = Math.max(3 * dpr, amp * (h * 0.85));
        const x = i * (barWidth + gap);
        const y = h - barHeight;
        ctx.fillStyle = accentColor;
        ctx.globalAlpha = active ? 0.25 + amp * 0.65 : 0.14;
        ctx.beginPath();
        ctx.roundRect(x, y, barWidth, barHeight, barWidth / 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [active, accentColor, bars]);

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />;
};
