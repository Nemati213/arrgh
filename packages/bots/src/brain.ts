import { DT, TOUCH, angleDiff, compareBodies, radius, reachOf, speedOf, turnOf, type Input, type Method, type Rng, type Snake, type World } from '@slice/core';
import { LIBRARY, useful, type MethodName } from './methods.ts';
import type { Tactic } from './tactics.ts';

const VIEW = 520;
/** Методы, после которых в голове самая крупная клетка. */
const BRINGS_MAX = new Set<MethodName>(['reload', 'insertion', 'quick']);
/** Думает раз в столько шагов: пять раз в секунду, примерно как человек. */
export const THINK_EVERY = 6;
/** Через сколько секунд бот начинает новую жизнь. */
const REBIRTH = 2;

/** Методы тактики по кнопкам 1–4. */
export function buttonsOf(t: Tactic): Method[] {
  const names = [t.hunt, t.calm, t.flee, t.maxLength < 999 || t.dropBelow ? 'drop' as const : null];
  return [...new Set(names.filter((n): n is MethodName => n !== null))].map((n) => LIBRARY[n]);
}

/** Ход бота перед шагом мира: ожить, если пора, или подумать, если его очередь. */
export function drive(world: World, s: Snake, t: Tactic, rng: Rng): void {
  if (!s.alive) {
    if (world.time - s.diedAt >= REBIRTH) world.spawn(s);
  } else if ((world.tick + s.id) % THINK_EVERY === 0) world.control(s, think(world, s, t, rng));
}

/** Решение бота: ему видно то же, что игроку на экране. */
export function think(world: World, s: Snake, t: Tactic, rng: Rng): Input {
  const { rules } = world, body = s.body, H = body[0], speed = speedOf(H, rules), turn = turnOf(H, rules);

  // какая голова будет, если перед охотой нажать свою кнопку: мелкая видит и ту добычу, что возьмёт после reload
  const power = t.hunt && BRINGS_MAX.has(t.hunt) ? Math.max(...body) : H;

  // ------------------------------------------------ цель
  let bestScore = 0, tx = 0, ty = 0, prey = false;
  // внутрь круга разворота не довернуть, такие цели пропускаем
  const turnR = speed / turn, far = Math.max(0, reachOf(H, rules) - radius(H) - 14);
  const cx = -Math.sin(s.dir) * turnR, cy = Math.cos(s.dir) * turnR;
  const hx = Math.cos(s.dir), hy = Math.sin(s.dir);
  const consider = (weight: number, x: number, y: number, isPrey: boolean): void => {
    const dx = x - s.x, dy = y - s.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d > VIEW) return;
    // еду мелкая голова достаёт издалека, до добычи надо доползти
    const spare = isPrey ? 0 : far;
    const score = weight * (1.3 + (dx * hx + dy * hy) / (d + 1)) / (Math.max(0, d - spare) + 70);
    if (score <= bestScore) return;
    const blind = turnR - 22 - spare;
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
      if (c >= H && dx < 240 && dx > -240 && dy < 240 && dy > -240) threats.push(x, y, (radius(c) + radius(H)) * TOUCH + t.care);
      if (c < power && t.bite && i >= n * t.from && Math.abs(dx) < VIEW && Math.abs(dy) < VIEW) {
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
  if (danger) {
    // у края убегаем вдоль него, а не в стену
    const r = Math.hypot(s.x, s.y), out = (awayX * s.x + awayY * s.y) / (r || 1);
    const push = Math.min(1, Math.max(0, 1 - (rules.arena - r) / 300));
    if (out > 0 && push) {
      awayX -= (s.x / r) * out * push;
      awayY -= (s.y / r) * out * push;
    }
    desired = Math.atan2(awayY, awayX);
  }
  desired += (rng() - 0.5) * 0.15;

  // ------------------------------------------------ руль: проиграть каждый поворот на секунду вперёд
  const edge = rules.arena - 35, hop = speed * DT * 5, maxTurn = turn * DT * 5;
  let dir = desired, best = -Infinity;
  for (let k = 0; k <= 16; k++) {
    const a = desired + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 0.38;
    let score = Math.cos(a - desired);
    let x = s.x, y = s.y, d = s.dir;
    for (let step = 1; step <= 6 && score > best; step++) {
      d += Math.max(-maxTurn, Math.min(maxTurn, angleDiff(a, d)));
      x += Math.cos(d) * hop;
      y += Math.sin(d) * hop;
      // у самого края спасает только поворот внутрь, поэтому такой поворот ударом не считаем
      // стена убивает наверняка, поэтому боимся её сильнее, чем соседства с крупной головой
      const wall = x * x + y * y > edge * edge && x * Math.cos(d) + y * Math.sin(d) > 0;
      let hit = wall;
      for (let i = 0; !hit && i < threats.length; i += 3) {
        const dx = threats[i] - x, dy = threats[i + 1] - y, r = threats[i + 2];
        hit = dx * dx + dy * dy < r * r;
      }
      if (hit) {
        score -= (wall ? 40 : 8) / step;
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
