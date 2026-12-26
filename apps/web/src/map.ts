import { compareBodies } from '@slice/core';
import type { Game } from './game.ts';

/** Маленькая карта: всё поле, в середине ты. Поле повторяется, поэтому у карты нет ни угла, ни края. */
export function drawMap(canvas: HTMLCanvasElement, { world, me }: Game, window: { w: number; h: number }): void {
  const size = canvas.clientWidth, dpr = Math.min(2, devicePixelRatio || 1), g = canvas.getContext('2d')!;
  if (!size) return;
  if (canvas.width !== Math.round(size * dpr)) canvas.width = canvas.height = Math.round(size * dpr);
  const k = size / world.side, dot = (x: number, y: number, r: number): void => g.fillRect(world.way(me.x, x) * k - r / 2, world.way(me.y, y) * k - r / 2, r, r);
  g.setTransform(dpr, 0, 0, dpr, (size / 2) * dpr, (size / 2) * dpr);
  g.clearRect(-size / 2, -size / 2, size, size);
  for (const s of world.snakes) {
    if (!s.alive) continue;
    const order = me.alive ? compareBodies(me.body, s.body) : 0;
    g.fillStyle = s === me ? '#fff' : !me.alive ? '#7f8ba3' : order > 0 ? '#4be08a' : order ? '#ff4650' : '#ffe14b';
    g.globalAlpha = 0.55;
    for (let i = 1; i < s.px.length; i += 2) dot(s.px[i], s.py[i], 1.6);
    g.globalAlpha = 1;
    dot(s.x, s.y, s === me ? 5 : 4);
  }
  if (!me.alive) return;
  g.strokeStyle = 'rgba(255,255,255,.35)';
  g.lineWidth = 1;
  g.strokeRect((-window.w * k) / 2, (-window.h * k) / 2, window.w * k, window.h * k);
}
