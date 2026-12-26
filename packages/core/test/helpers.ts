import { expect } from 'vitest';
import { DT, TOUCH, World, radius, speedOf, sumOf, type Method, type Op, type Rules, type Snake, type WorkingCopy } from '../src/index.ts';

export const quiet = (rules: Partial<Rules> = {}, seed = 5): World => new World({ food: 0, foodLife: Infinity, pull: 0, ...rules }, seed);

export function put(w: World, x: number, y: number, dir: number, body: number[], name = 'змея'): Snake {
  const s = w.add(name);
  w.place(s, x, y, dir, body);
  return s;
}

export const steps = (w: World, n: number): void => { for (let i = 0; i < n; i++) w.step(); };

export function until(w: World, done: () => boolean, max = 60): void {
  for (let i = 0; i < max && !done(); i++) w.step();
  expect(done(), 'событие не наступило').toBe(true);
}

export const foodValues = (w: World): number[] => w.food.map((f) => f.v).sort((a, b) => a - b);

/** Вся сумма, которая сейчас лежит на поле. */
export const present = (w: World): number =>
  sumOf(w.food.map((f) => f.v)) + w.snakes.reduce((n, s) => n + (s.alive ? s.sum + sumOf(s.pending) : 0), 0);

export const method = (run: (a: WorkingCopy) => Generator<Op, void>): Method => ({ name: 'проба', code: '', run });

/** Жертва ползёт вправо, нападающий бьёт снизу ровно в клетку at. */
export function flank(attacker: number[], victim: number[], at: number, rules: Partial<Rules> = {}): { w: World; a: Snake; b: Snake } {
  const w = quiet(rules);
  const b = put(w, 0, 0, 0, victim, 'жертва');
  const reach = (radius(attacker[0]) + radius(victim[at])) * TOUCH;
  const a = put(w, b.px[at] + speedOf(victim[0], w.rules) * DT, reach + 2, -Math.PI / 2, attacker, 'нападающий');
  return { w, a, b };
}
