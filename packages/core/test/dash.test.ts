import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DT, RULES, World, insertion, speedOf, type Snake } from '../src/index.ts';
import { flank, method, present, put, quiet, steps, until } from './helpers.ts';

const hold = (s: Snake, w: World, dash = true, button = 0): void => w.control(s, { dir: s.want, button, dash });

describe('рывок', () => {
  it('во столько раз быстрее, сколько в правилах, а поворот в секунду прежний', () => {
    const run = (head: number, dash: boolean): Snake => {
      const w = quiet(), s = put(w, 0, 0, 0, [head, 90, 90]);
      w.control(s, { dir: 3, button: 0, dash });
      steps(w, 6);
      return s;
    };
    for (const head of [5, 60, 99]) {
      const slow = run(head, false), fast = run(head, true);
      expect(fast.dist - slow.dist).toBeCloseTo(speedOf(head, RULES) * (RULES.dash - 1) * DT * 6);
      expect(speedOf(head, RULES, true)).toBeCloseTo(speedOf(head, RULES) * RULES.dash);
      expect(fast.dir).toBeCloseTo(slow.dir);
    }
  });

  it('съедает хвост целыми клетками: 40 хватает на две секунды, 5 на четверть', () => {
    const w = quiet(), s = put(w, 0, 0, 0, [9, 7, 5, 40]);
    hold(s, w);
    w.step();
    expect(s.body).toEqual([9, 7, 5]);
    steps(w, 59);
    expect(s.body).toEqual([9, 7, 5]); // ровно две секунды
    w.step();
    expect(s.body).toEqual([9, 7]);
    steps(w, 7);
    expect(s.body).toEqual([9, 7]);
    w.step();
    expect(s.body).toEqual([9]);
    expect(w.takeEvents().map((e) => e.type === 'burn' && e.v)).toEqual([40, 5, 7]);
  });

  it('съеденное сгорает, а не падает на поле', () => {
    const w = quiet(), s = put(w, 0, 0, 0, [9, 30, 5]);
    hold(s, w);
    steps(w, 20);
    expect(w.food).toEqual([]);
    expect(w.burned).toBe(35);
    expect(present(w)).toBe(w.came - w.burned);
  });

  it('голову не ест: одной клетке рваться нечем', () => {
    const w = quiet(), s = put(w, 0, 0, 0, [9, 5]);
    hold(s, w);
    steps(w, 30);
    expect(s.body).toEqual([9]);
    expect(s.dashing).toBe(false);
    const { dist } = s;
    w.step();
    expect(s.dist - dist).toBeCloseTo(speedOf(9, RULES) * DT);
    expect(s.dashLeft(w.rules)).toBe(0);
  });

  it('отпустил раньше: остаток клетки ждёт следующего рывка', () => {
    const w = quiet(), s = put(w, 0, 0, 0, [9, 7, 40]);
    expect(s.dashLeft(w.rules)).toBeCloseTo(47 / RULES.dashBurn);
    hold(s, w);
    steps(w, 30);
    expect(s.dashLeft(w.rules)).toBeCloseTo(47 / RULES.dashBurn - 1);
    hold(s, w, false);
    steps(w, 100);
    expect([s.dashing, s.body]).toEqual([false, [9, 7]]);
    hold(s, w);
    steps(w, 30);
    expect(s.body).toEqual([9, 7]);
    w.step();
    expect(s.body).toEqual([9]);
  });

  it('новая жизнь начинается без рывка и без остатка', () => {
    const w = quiet(), s = put(w, 0, 0, 0, [9, 7, 40]);
    hold(s, w);
    steps(w, 3);
    w.place(s, 0, 0, 0, [9, 7]);
    expect([s.wantDash, s.dashing, s.fuel]).toEqual([false, false, 0]);
  });

  it('роняет работающий метод, и новый на рывке не запустить', () => {
    const w = quiet(), s = put(w, 0, 0, 0, [5, 9, 7, 40]);
    hold(s, w, false, 2);
    steps(w, 2);
    expect(s.run).not.toBe(null);
    const ends = (): unknown[] => w.takeEvents().flatMap((e) => (e.type === 'run' ? [e.end] : []));
    ends();
    hold(s, w);
    w.step();
    expect([s.run, ends()]).toEqual([null, ['crash']]);
    hold(s, w, true, 2);
    w.step();
    expect([s.run, ends()]).toEqual([null, ['crash']]);
    hold(s, w, false, 2);
    steps(w, 2);
    expect([s.run?.method, ends()]).toEqual([insertion, []]);
  });

  it('если рваться нечем, метод не страдает', () => {
    const w = quiet(), s = put(w, 0, 0, 0, [5]);
    w.press(s, method(function* () { for (;;) yield [1, 0]; }));
    hold(s, w);
    steps(w, 3);
    expect(s.run).not.toBe(null);
  });

  it('метод может поймать исключение и доработать с настоящим телом', () => {
    const w = quiet({ cpu: 1e4 }), s = put(w, 0, 0, 0, [5, 9, 7, 3]);
    const seen: number[][] = [];
    w.press(s, method(function* (a) {
      for (;;) try {
        for (;;) yield [100, 0];
      } catch { seen.push(a.values.slice()); }
    }));
    hold(s, w);
    w.step();
    expect(seen).toEqual([[5, 9, 7]]);
    expect(s.run).not.toBe(null);
  });

  it('еда, ждавшая метода, прилипает и тоже годится в топливо', () => {
    const w = quiet({ cpu: 1 }), s = put(w, 0, 0, 0, [5, 9, 1]);
    hold(s, w, false, 2);
    w.putFood(10, 0, 8);
    w.step();
    expect(s.pending).toEqual([8]);
    hold(s, w);
    w.step();
    expect([s.body, s.pending]).toEqual([[5, 9, 8], []]);
    steps(w, 2);
    expect(s.body).toEqual([5, 9]);
  });

  it('на рывке кусают и умирают по тем же правилам', () => {
    const { w, a, b } = flank([40, 1, 30], [50, 20, 12, 7, 8], 2);
    hold(a, w);
    until(w, () => b.body.length < 5);
    expect(a.body[0]).toBe(28);
    const next = flank([11, 2, 30], [50, 20, 12, 7], 2);
    hold(next.a, next.w);
    until(next.w, () => !next.a.alive);
    expect(next.a.dashing).toBe(false);
  });

  it('сумма сходится, как бы ни дёргали рывок посреди методов и укусов', async () => {
    await fc.assert(fc.property(fc.integer(), (seed) => {
      const w = new World({ food: 19, space: 310, merge: seed % 2 === 0 }, seed);
      const all = Array.from({ length: 8 }, (_, i) => w.add(String(i)));
      let burns = 0;
      for (let t = 0; t < 400; t++) {
        for (const s of all) {
          if (!s.alive) w.spawn(s);
          if (w.rng() < 0.1) w.control(s, { dir: w.rng() * 6.28, button: Math.floor(w.rng() * 5), dash: w.rng() < 0.5 });
        }
        w.step();
        for (const e of w.takeEvents()) if (e.type === 'burn') burns++;
        // без expect: их тут было бы четверть миллиона
        for (const s of all) if (s.alive && !(s.body.length > 0 && s.ids.length === s.body.length && s.px.length === s.body.length)) throw new Error('плохое тело ' + s.body);
      }
      expect(burns).toBeGreaterThan(0);
      expect(w.came - w.burned).toBe(present(w));
    }), { numRuns: 25 });
  });
});
