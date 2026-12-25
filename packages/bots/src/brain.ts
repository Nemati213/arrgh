import { DT, TOUCH, angleDiff, compareBodies, radius, speedOf, type Input, type Method, type Rng, type Snake, type World } from '@slice/core';
import { LIBRARY, useful, type MethodName } from './methods.ts';
import type { Tactic } from './tactics.ts';

const VIEW = 520;
/** Думает раз в столько шагов: пять раз в секунду, примерно как человек. */
export const THINK_EVERY = 6;

/** Методы тактики по кнопкам 1–4. */
export function buttonsOf(t: Tactic): Method[] {
  const names = [t.hunt, t.calm, t.flee, t.maxLength < 999 || t.dropBelow ? 'drop' as const : null];
  return [...new Set(names.filter((n): n is MethodName => n !== null))].map((n) => LIBRARY[n]);
}

/** Решение бота: ему видно то же, что игроку на экране. */
export function think(world: World, s: Snake, t: Tactic, rng: Rng): Input {
  const { rules } = world, body = s.body, H = body[0], speed = speedOf(H, rules);

  // ------------------------------------------------ цель
  let bestScore = 0, tx = 0, ty = 0, prey = false;
  // внутрь круга разворота не довернуть, такие цели пропускаем
  const turnR = speed / rules.turn, blind = turnR - 22;
  const cx = -Math.sin(s.dir) * turnR, cy = Math.cos(s.dir) * turnR;
  const hx = Math.cos(s.dir), hy = Math.sin(s.dir);
  const consider = (weight: number, x: number, y: number, isPrey: boolean): void => {
    const dx = x - s.x, dy = y - s.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d > VIEW) return;
    const score = weight * (1.3 + (dx * hx + dy * hy) / (d + 1)) / (d + 70);
    if (score <= bestScore) return;
    if (Math.hypot(dx - cx, dy - cy) < blind || Math.hypot(dx + cx, dy + cy) < blind) return;
    bestScore = score;
    tx = x;
    ty = y;
    prey = isPrey;
  };
  for (const f of world.foodNear(s.x, s.y, VIEW)) if (f.v >= t.minFood) consider(t.food * Math.pow(f.v, t.taste), f.x, f.y, false);

  // ------------------------------------------------ опасности
  const threats: number[] = [];
  let danger = false, awayX = 0, awayY = 0;
  for (const e of world.snakes) {
    if (e === s || !e.alive) continue;
    const eb = e.body, n = eb.length, dHead = Math.hypot(e.x - s.x, e.y - s.y);
    if (dHead > VIEW + e.slot[n - 1]) continue;
    const eSpeed = speedOf(eb[0], rules);
    if (dHead < VIEW) {
      if (compareBodies(eb, body) >= 0) {
        threats.push(e.x + Math.cos(e.dir) * eSpeed * 0.3, e.y + Math.sin(e.dir) * eSpeed * 0.3, 62 + t.care);
        if (dHead < t.fear) {
          danger = true;
          awayX += (s.x - e.x) / dHead;
          awayY += (s.y - e.y) / dHead;
        }
      } else if (t.duel) consider(t.duel * Math.sqrt(e.sum), e.x + Math.cos(e.dir) * dHead * 0.5, e.y + Math.sin(e.dir) * dHead * 0.5, true);
    }
    let tail = 0;
    for (let i = n - 1; i >= 1; i--) {
      const c = eb[i], x = e.px[i], y = e.py[i], dx = x - s.x, dy = y - s.y;
      if (c >= H) {
        if (dx < 240 && dx > -240 && dy < 240 && dy > -240) threats.push(x, y, (radius(c) + radius(H)) * TOUCH + t.care);
      } else if (t.bite && i >= n * t.from && Math.abs(dx) < VIEW && Math.abs(dy) < VIEW) {
        const gain = tail - t.thrift * c;
        if (gain > 0) {
          // клетка уползает вперёд по телу, целимся туда, где она будет
          const p = world.pointBehind(e, Math.max(0, e.slot[i] - eSpeed * Math.hypot(dx, dy) / speed));
          consider(t.bite * Math.sqrt(gain), p.x, p.y, true);
        }
      }
      tail += c;
    }
  }

  let desired = bestScore ? Math.atan2(ty - s.y, tx - s.x) : s.dir + (rng() - 0.5);
  if (danger) desired = Math.atan2(awayY, awayX);
  desired += (rng() - 0.5) * 0.15;

  // ------------------------------------------------ руль: проиграть каждый поворот на секунду вперёд
  const edge = rules.arena - 35, hop = speed * DT * 5, maxTurn = rules.turn * DT * 5;
  let dir = desired, best = -Infinity;
  for (let k = 0; k <= 16; k++) {
    const a = desired + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 0.38;
    let score = Math.cos(a - desired);
    let x = s.x, y = s.y, d = s.dir;
    for (let step = 1; step <= 6 && score > best; step++) {
      d += Math.max(-maxTurn, Math.min(maxTurn, angleDiff(a, d)));
      x += Math.cos(d) * hop;
      y += Math.sin(d) * hop;
      let hit = x * x + y * y > edge * edge;
      for (let i = 0; !hit && i < threats.length; i += 3) {
        const dx = threats[i] - x, dy = threats[i + 1] - y, r = threats[i + 2];
        hit = dx * dx + dy * dy < r * r;
      }
      if (hit) {
        score -= 8 / step;
        break;
      }
    }
    if (score > best) {
      best = score;
      dir = a;
    }
  }
  return { dir, button: chooseButton(s, t, danger, prey) };
}

function chooseButton(s: Snake, t: Tactic, danger: boolean, prey: boolean): number {
  const press = (name: MethodName): number => 1 + s.buttons.indexOf(LIBRARY[name]);
  const { body } = s;
  if (danger && t.flee && useful(t.flee, body)) {
    // в опасности бросаем долгую сортировку ради быстрого спасения
    return s.run?.method === LIBRARY[t.flee] ? 0 : press(t.flee);
  }
  if (s.run) return 0;
  if (prey && t.hunt && useful(t.hunt, body)) return press(t.hunt);
  if (body.length > t.maxLength) return press('drop');
  if (t.dropBelow && body.length >= 8) {
    const cut = body.length - (body.length >> 2);
    if (body.slice(cut).every((v) => v < t.dropBelow)) return press('drop');
  }
  if (t.calm && useful(t.calm, body)) return press(t.calm);
  return 0;
}
