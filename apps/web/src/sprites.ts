import { MAX_CELL, radius } from '@slice/core';

/** Запас чёткости: во сколько раз картинка крупнее круга на поле. */
const SHARP = 3;
/** Цвет по числу: от холодного синего к горячему жёлтому. */
const HEAT = [[1, 38, 70, 140], [25, 104, 62, 160], [50, 196, 56, 92], [75, 240, 118, 46], [99, 255, 216, 74]];

export function heat(v: number, alpha = 1): string {
  let i = 1;
  while (i < HEAT.length - 1 && v > HEAT[i][0]) i++;
  const a = HEAT[i - 1], b = HEAT[i], k = (v - a[0]) / (b[0] - a[0]);
  return `rgba(${[1, 2, 3].map((n) => Math.round(a[n] + (b[n] - a[n]) * k)).join(',')},${alpha})`;
}

/** Круги с числами рисуются один раз, дальше только копируются. */
export function makeSprites(): HTMLCanvasElement[] {
  const out: HTMLCanvasElement[] = [];
  for (let v = 1; v <= MAX_CELL; v++) {
    const r = radius(v), image = document.createElement('canvas'), g = image.getContext('2d')!;
    image.width = image.height = Math.ceil((r + 1) * 2 * SHARP);
    g.scale(SHARP, SHARP);
    g.translate(r + 1, r + 1);
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fillStyle = heat(v);
    g.fill();
    g.fillStyle = v > 72 ? '#1a1208' : '#fff';
    g.font = `700 ${r * (v > 9 ? 1.02 : 1.2)}px "Segoe UI", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(v), 0, r * 0.06);
    out[v] = image;
  }
  return out;
}
