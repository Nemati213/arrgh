import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { World, type Snake } from '../src/index.ts';
import { method, present, put, quiet } from './helpers.ts';

const cell = fc.integer({ min: 1, max: 99 });
const body = fc.array(cell, { minLength: 1, maxLength: 12 });

const legal = (s: Snake): boolean =>
  s.body.length > 0 && s.ids.length === s.body.length && s.body.every((v) => Number.isInteger(v) && v >= 1 && v <= 99);

describe('случайные проверки', () => {
  it('никакой код не прибавляет сумму', async () => {
    const op = fc.tuple(fc.constantFrom('set', 'swap', 'pop', 'append', 'merge', 'split'), fc.nat(12), fc.nat(12), fc.integer({ min: -5, max: 200 }));
    await fc.assert(fc.property(body, fc.array(op, { maxLength: 25 }), (start, ops) => {
      const w = quiet({ cpu: 1e7, merge: true });
      const s = put(w, 0, 0, 0, start);
      w.press(s, method(function* (a) {
        for (const [name, i, j, v] of ops) {
          yield [1, 0];
          if (name === 'pop') a.pop();
          else if (name === 'append') a.append(v);
          else if (i >= a.length || j >= a.length) continue;
          else if (name === 'set') a.set(i, v);
          else if (name === 'swap') a.swap(i, j);
          else if (name === 'merge') a.merge(i);
          else a.split(i);
        }
      }));
      w.step();
      expect(s.run).toBe(null);
      expect(legal(s)).toBe(true);
      // выпавшее могло тут же прилипнуть обратно, поэтому считаем всё поле
      expect(present(w)).toBe(start.reduce((x, y) => x + y, 0));
    }), { numRuns: 500 });
  });

  it('порядок змей в списке не влияет на исход свалки', async () => {
    const snake = fc.record({ x: fc.integer({ min: -70, max: 70 }), y: fc.integer({ min: -70, max: 70 }), dir: fc.double({ min: -3, max: 3, noNaN: true }), body });
    await fc.assert(fc.property(fc.array(snake, { minLength: 2, maxLength: 5 }), fc.nat(), (list, shift) => {
      const play = (turn: number): unknown => {
        const w = quiet();
        const all = list.map((s, i) => put(w, s.x, s.y, s.dir, s.body, String(i)));
        w.snakes = [...all.slice(turn), ...all.slice(0, turn)];
        if (turn % 2) w.snakes.reverse();
        w.step();
        const eaten = (s: Snake): number[] => (s.alive ? s.body.slice(0, 1) : []);
        return [all.map((s) => [s.alive, eaten(s)]), present(w), w.burned];
      };
      expect(play(1 + (shift % list.length))).toEqual(play(0));
    }), { numRuns: 500 });
  });

  it('через шов бьются так же, как посреди поля', async () => {
    const turns = fc.integer({ min: -3, max: 3 });
    const snake = fc.record({ x: fc.integer({ min: -70, max: 70 }), y: fc.integer({ min: -70, max: 70 }), dir: fc.double({ min: -3, max: 3, noNaN: true }), body, kx: turns, ky: turns });
    await fc.assert(fc.property(fc.array(snake, { minLength: 2, maxLength: 5 }), (list) => {
      const play = (far: number): unknown => {
        const w = quiet({ space: 1024 }, 5);
        const all = list.map((s, i) => put(w, s.x + s.kx * w.side * far, s.y + s.ky * w.side * far, s.dir, s.body, String(i)));
        for (let k = 0; k < 20; k++) w.step();
        return [all.map((s) => [s.alive, s.body]), w.burned];
      };
      expect(play(1)).toEqual(play(0));
    }), { numRuns: 300 });
  });

  it('еда рядом находится вся и только она, где бы ни стоять', async () => {
    const at = fc.integer({ min: -9000, max: 9000 });
    await fc.assert(fc.property(at, at, fc.integer({ min: 1, max: 2500 }), (x, y, reach) => {
      const w = quiet({}, 3);
      for (let i = 0; i < 300; i++) w.putFood(w.rng() * 5000 - 2500, w.rng() * 5000 - 2500, 1);
      const near = w.food.filter((f) => Math.abs(w.way(x, f.x)) <= reach && Math.abs(w.way(y, f.y)) <= reach);
      const found = w.foodNear(x, y, reach);
      expect(found.length).toBe(near.length);
      expect(new Set(found)).toEqual(new Set(near));
    }), { numRuns: 200 });
  });

  it('сумма на поле сходится с тем, что пришло и сгорело', async () => {
    await fc.assert(fc.property(fc.integer(), (seed) => {
      const w = new World({ food: 19, space: 310, merge: seed % 2 === 0 }, seed);
      const all = Array.from({ length: 8 }, (_, i) => w.add(String(i)));
      for (let t = 0; t < 400; t++) {
        for (const s of all) {
          if (!s.alive) w.spawn(s);
          if (w.rng() < 0.1) w.control(s, { dir: w.rng() * 6.28, button: Math.floor(w.rng() * 5) });
        }
        w.step();
        for (const s of all) if (s.alive && !legal(s)) throw new Error('плохое тело ' + s.body);
      }
      expect(w.came - w.burned).toBe(present(w));
    }), { numRuns: 25 });
  });

  it('одно зерно даёт один и тот же бой', () => {
    const play = (seed: number): string => {
      const w = new World({}, seed);
      const all = Array.from({ length: 6 }, (_, i) => w.add(String(i)));
      for (let t = 0; t < 600; t++) {
        for (const s of all) {
          if (!s.alive) w.spawn(s);
          if (t % 10 === 0) w.control(s, { dir: w.rng() * 6.28, button: Math.floor(w.rng() * 5) });
        }
        w.step();
      }
      return JSON.stringify(all.map((s) => [s.x, s.y, s.body]));
    };
    expect(play(7)).toBe(play(7));
    expect(play(7)).not.toBe(play(8));
  });
});
