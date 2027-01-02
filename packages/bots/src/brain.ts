import { DT, TOUCH, angleDiff, compareBodies, radius, reachOf, speedOf, turnOf, type Input, type Method, type Rng, type Snake, type World } from '@slice/core';
import { LIBRARY, useful, type MethodName } from './methods.ts';
import { trialButton } from './solutions.ts';
import type { Tactic } from './tactics.ts';

/** Как далеко бот видит: примерно до края экрана игрока. */
const VIEW = 700;
/** Дорогу вперёд прикидывает шестью отрезками по столько шагов мира, это две секунды. */
const HOP = 10;
/** Методы, после которых в голове самая крупная клетка. */
const BRINGS_MAX = new Set<MethodName>(['reload', 'insertion', 'quick']);
/** Думает раз в столько шагов: пять раз в секунду, примерно как человек. */
export const THINK_EVERY = 6;
/** Чужая голова ползёт на бота, если отклоняется не больше чем на столько радиан. */
const COMING = 0.7;
/** Короче этого ради добычи и еды не рвётся: хвост нужен самому. */
const KEEP = 4;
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
  // перед судом бот занят только порядком: еду не ищет, никого не ловит, а другие кнопки всё бы испортили
  const job = trialButton(world, s), busy = job !== null;
  const { rules } = world, body = s.body, H = body[0], speed = speedOf(H, rules), fast = speedOf(H, rules, true), turn = turnOf(H, rules);

  // какая голова будет, если перед охотой нажать свою кнопку: мелкая видит и ту добычу, что возьмёт после reload
  const power = t.hunt && BRINGS_MAX.has(t.hunt) ? Math.max(...body) : H;

  // ------------------------------------------------ цель
  let bestScore = 0, tx = 0, ty = 0, prey = false, worth = 0;
  // внутрь круга разворота не довернуть, такие цели пропускаем
  const turnR = speed / turn, far = Math.max(0, reachOf(H, rules) - radius(H) - 14);
  const sx = -Math.sin(s.dir), sy = Math.cos(s.dir);
  const inside = (dx: number, dy: number, r: number, blind: number): boolean =>
    Math.hypot(dx - sx * r, dy - sy * r) < blind || Math.hypot(dx + sx * r, dy + sy * r) < blind;
  const hx = Math.cos(s.dir), hy = Math.sin(s.dir);
  const consider = (weight: number, x: number, y: number, food: number): void => {
    const dx = world.way(s.x, x), dy = world.way(s.y, y), d = Math.sqrt(dx * dx + dy * dy);
    if (d > VIEW) return;
    // еду мелкая голова достаёт издалека, до добычи надо доползти
    const spare = food ? far : 0;
    const score = weight * (1.3 + (dx * hx + dy * hy) / (d + 1)) / (Math.max(0, d - spare) + 70);
    if (score <= bestScore) return;
    if (inside(dx, dy, turnR, turnR - 22 - spare)) return;
    bestScore = score;
    tx = dx;
    ty = dy;
    prey = !food;
    worth = food;
  };
  if (!busy) for (const f of world.foodNear(s.x, s.y, VIEW)) if (f.v >= t.minFood) consider(t.food * Math.pow(f.v, t.taste), f.x, f.y, f.v);

  // ------------------------------------------------ опасности
  const threats: number[] = [];
  let danger = false, chased = false, awayX = 0, awayY = 0;
  for (const e of world.snakes) {
    if (e === s || !e.alive) continue;
    const eb = e.body, n = eb.length, ex = world.way(s.x, e.x), ey = world.way(s.y, e.y), dHead = Math.hypot(ex, ey);
    if (dHead > VIEW + e.slot[n - 1]) continue;
    const eSpeed = speedOf(eb[0], rules, e.dashing);
    if (dHead < VIEW) {
      if (compareBodies(eb, body) >= 0) {
        threats.push(ex + Math.cos(e.dir) * eSpeed * 0.6, ey + Math.sin(e.dir) * eSpeed * 0.6, 62 + t.care);
        const coming = dHead < t.escape && Math.abs(angleDiff(Math.atan2(-ey, -ex), e.dir)) < COMING;
        if (coming) chased = true;
        if (coming || dHead < t.fear) {
          danger = true;
          awayX -= ex / dHead;
          awayY -= ey / dHead;
        }
      } else if (t.duel && !busy) consider(t.duel * Math.sqrt(e.sum), e.x + Math.cos(e.dir) * dHead * 0.5, e.y + Math.sin(e.dir) * dHead * 0.5, 0);
    }
    let tail = 0;
    const loot = rules.shield ? 1 : 0; // в пробе щита откушенная клетка достаётся тому, кто укусил
    for (let i = n - 1; i >= 1; i--) {
      const c = eb[i], dx = world.way(s.x, e.px[i]), dy = world.way(s.y, e.py[i]);
      if (c >= H && dx < 240 && dx > -240 && dy < 240 && dy > -240) threats.push(dx, dy, (radius(c) + radius(H)) * TOUCH + t.care);
      if (c < power && t.bite && !busy && !world.covered(e, i) && i >= n * t.from && Math.abs(dx) < VIEW && Math.abs(dy) < VIEW) {
        const gain = tail + (loot - t.thrift) * c;
        if (gain > 0) {
          // клетка уползает вперёд по телу, целимся туда, где она будет
          const d = Math.hypot(dx, dy), p = world.pointBehind(e, Math.max(0, e.slot[i] - eSpeed * d / (d < t.chase ? fast : speed)));
          consider(t.bite * Math.sqrt(gain), p.x, p.y, 0);
        }
      }
      tail += c;
    }
  }

  let desired = bestScore ? Math.atan2(ty, tx) : s.dir + (rng() - 0.5);
  if (danger) desired = Math.atan2(awayY, awayX);
  desired += (rng() - 0.5) * 0.15;

  // ------------------------------------------------ рывок: удрать, а если кнопки не нужны, то догнать
  const button = job ?? chooseButton(s, t, danger, prey);
  let dash = false;
  if (chased) {
    // рывок обронит метод, поэтому сначала спасительная кнопка, и только если её нет, бежать
    dash = !button && !s.run && body.length > 1;
  } else if (bestScore && !danger && !button && !s.run && body.length > KEEP) {
    const fastR = fast / turn, d = Math.hypot(tx, ty);
    // на рывке дуга шире, поэтому сначала развернуться к цели
    dash = (prey ? d < t.chase : worth >= t.treat) && !inside(tx, ty, fastR, fastR - 22 - (prey ? 0 : far));
  }

  // ------------------------------------------------ руль: проиграть каждый поворот на две секунды вперёд
  const hop = (dash ? fast : speed) * DT * HOP, maxTurn = turn * DT * HOP;
  let dir = desired, best = -Infinity;
  for (let k = 0; k <= 16; k++) {
    const a = desired + (k & 1 ? -1 : 1) * Math.ceil(k / 2) * 0.38;
    let score = Math.cos(a - desired);
    let x = 0, y = 0, d = s.dir;
    for (let step = 1; step <= 6 && score > best; step++) {
      d += Math.max(-maxTurn, Math.min(maxTurn, angleDiff(a, d)));
      x += Math.cos(d) * hop;
      y += Math.sin(d) * hop;
      let hit = false;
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
  return { dir, button, dash };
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
