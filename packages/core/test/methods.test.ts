import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { STARTER, TOUCH, WorkingCopy, drop, insertion, radius, reload, reverse, type Method } from '../src/index.ts';
import { flank, foodValues, method, present, put, quiet, steps, until } from './helpers.ts';

function runAll(m: Method, body: number[], merge = false): { body: number[]; food: number[] } {
  const w = quiet({ cpu: 1e7, merge });
  const s = put(w, 0, 0, 0, body);
  w.press(s, m);
  w.step();
  expect(s.run).toBe(null);
  expect(present(w)).toBe(body.reduce((x, y) => x + y, 0));
  expect(s.ids.length).toBe(s.body.length);
  expect(new Set(s.ids).size).toBe(s.ids.length);
  return { body: s.body, food: foodValues(w) };
}

function ticks(m: Method, body: number[]): number {
  const it = m.run(new WorkingCopy(body));
  let sum = 0;
  for (let r = it.next(); !r.done; r = it.next()) sum += r.value[0];
  return sum;
}

describe('готовые методы', () => {
  it('делают то, что написано', () => {
    expect(runAll(reload, [3, 9, 50, 7]).body).toEqual([50, 9, 3, 7]);
    expect(runAll(insertion, [3, 9, 50, 7, 9]).body).toEqual([50, 9, 9, 7, 3]);
    expect(runAll(reverse, [1, 2, 3, 4, 5]).body).toEqual([5, 4, 3, 2, 1]);
    expect(runAll(drop, [9, 8, 7, 6, 5, 4, 3, 2])).toEqual({ body: [9, 8, 7, 6, 5, 4], food: [2, 3] });
    for (const m of STARTER) expect(runAll(m, [9]).body).toEqual([9]);
  });

  it('стоят столько же, сколько тот же код на Python', () => {
    // эталон посчитан отдельной моделью на Python: чтение 1, запись 2, остальное 1
    const bodies = [[5], [3, 9], [9, 3], [12, 40, 7, 40, 99, 1, 23], [50, 40, 30, 20, 10, 45], Array.from({ length: 30 }, (_, i) => i + 1)];
    expect(bodies.map((b) => ticks(reload, b))).toEqual([8, 14, 13, 40, 33, 182]);
    expect(bodies.map((b) => ticks(insertion, b))).toEqual([1, 22, 10, 207, 110, 7106]);
    expect(bodies.map((b) => ticks(reverse, b))).toEqual([5, 16, 16, 38, 38, 170]);
  });
});

describe('рабочая копия и тело', () => {
  it('тело ждёт, пока в копии временно другой набор', () => {
    const w = quiet({ cpu: 30 });
    const s = put(w, 0, 0, 0, [1, 2, 3]);
    w.press(s, method(function* (a) {
      yield [1, 0];
      a.set(0, 3);
      yield [1, 0];
      a.set(2, 1);
      yield [1, 0];
    }));
    w.step();
    expect(s.body).toEqual([1, 2, 3]);
    w.step();
    expect(s.body).toEqual([3, 2, 1]);
  });

  it('клетки сохраняют номера, когда переезжают', () => {
    const w = quiet({ cpu: 1e7 });
    const s = put(w, 0, 0, 0, [7, 5, 7, 9]);
    const was = new Map(s.ids.map((id, i) => [id, s.body[i]]));
    w.press(s, insertion);
    w.step();
    expect(s.body).toEqual([9, 7, 7, 5]);
    s.ids.forEach((id, i) => expect(was.get(id)).toBe(s.body[i]));
  });

  it('a[0] = 999 ничего не даёт, остаётся последний верный порядок', () => {
    const cheat = method(function* (a) {
      yield [1, 0];
      a.swap(0, 2);
      yield [1, 0];
      a.set(0, 999);
    });
    expect(runAll(cheat, [1, 2, 3])).toEqual({ body: [3, 2, 1], food: [] });
  });

  it('дописанные из ниоткуда клетки не появляются', () => {
    const cheat = method(function* (a) {
      yield [1, 0];
      a.append(99);
    });
    expect(runAll(cheat, [1, 2, 3])).toEqual({ body: [1, 2, 3], food: [] });
  });

  it('нельзя выбросить всё тело', () => {
    const quit = method(function* (a) {
      yield [1, 0];
      while (a.length) a.pop();
    });
    expect(runAll(quit, [1, 2, 3])).toEqual({ body: [1, 2, 3], food: [] });
  });

  it('ошибка в методе оставляет тело как было', () => {
    const w = quiet({ cpu: 1e7 });
    const s = put(w, 0, 0, 0, [1, 2, 3]);
    w.press(s, method(function* (a) {
      yield [1, 0];
      a.pop();
      throw new Error('IndexError');
    }));
    w.step();
    expect(s.body).toEqual([1, 2, 3]);
    expect(w.takeEvents()).toContainEqual(expect.objectContaining({ type: 'run', end: 'error' }));
  });
});

describe('склейка и деление', () => {
  const glue = method(function* (a) {
    yield [1, 0];
    a.merge(0);
  });
  const halve = method(function* (a) {
    yield [1, 0];
    a.split(1);
  });

  it('по умолчанию выключены', () => {
    expect(runAll(glue, [40, 50, 3]).body).toEqual([40, 50, 3]);
    expect(runAll(halve, [40, 51, 3]).body).toEqual([40, 51, 3]);
  });

  it('сумма сохраняется, больше 99 не склеить', () => {
    expect(runAll(glue, [40, 50, 3], true).body).toEqual([90, 3]);
    expect(runAll(glue, [50, 50, 3], true).body).toEqual([50, 50, 3]);
    expect(runAll(halve, [40, 51, 3], true).body).toEqual([40, 26, 25, 3]);
  });

  it('нельзя клеить числа, которых в теле нет', () => {
    const cheat = method(function* (a) {
      yield [1, 0];
      a.set(1, 40);
      a.merge(0);
    });
    expect(runAll(cheat, [40, 3, 3], true).body).toEqual([40, 3, 3]);
  });
});

describe('такты и кнопки', () => {
  it('процессор тратит ровно столько, сколько задано', () => {
    const w = quiet({ cpu: 300 });
    const s = put(w, 0, 0, 0, Array.from({ length: 30 }, (_, i) => i + 1));
    w.control(s, { dir: 0, button: 2 });
    steps(w, 30);
    expect(s.run!.ticks).toBeGreaterThan(290);
    expect(s.run!.ticks).toBeLessThanOrEqual(300);
  });

  it('повторное нажатие прерывает и оставляет последний верный порядок', () => {
    const w = quiet();
    const s = put(w, 0, 0, 0, [1, 2, 3, 4, 5, 6, 7, 8]);
    w.control(s, { dir: 0, button: 3 });
    steps(w, 3);
    const mid = s.body.slice();
    expect(mid).not.toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    w.control(s, { dir: 0, button: 3 });
    expect(s.run).toBe(null);
    steps(w, 10);
    expect(s.body).toEqual(mid);
  });

  it('другая кнопка запускает свой метод', () => {
    const w = quiet();
    const s = put(w, 0, 0, 0, [1, 2, 3, 4, 5, 6, 7, 8]);
    w.control(s, { dir: 0, button: 2 });
    w.control(s, { dir: 0, button: 1 });
    expect(s.run!.method).toBe(reload);
  });

  it('сброс хвоста сразу после другого метода роняет еду на поле, а не в никуда', () => {
    const w = quiet({ cpu: 30 });
    const s = put(w, 0, 0, 0, [9, 8, 7, 6, 5]);
    w.control(s, { dir: 0, button: 2 });
    for (let i = 0; i < 12; i++) w.putFood(20 + i, 0, 1);
    w.step();
    expect(s.pending.length).toBeGreaterThan(5);
    w.rules.cpu = 1e7;
    w.control(s, { dir: 0, button: 4 });
    w.step();
    expect(w.food.length).toBeGreaterThan(0);
    for (const f of w.food) expect(Number.isFinite(f.x + f.y)).toBe(true);
  });

  it('бесконечный цикл не вешает игру, даже если он бесплатный', () => {
    const w = quiet();
    const s = put(w, 0, 0, 0, [1, 2]);
    w.press(s, method(function* () { for (;;) yield [0, 0]; }));
    steps(w, 100);
    expect(s.run).not.toBe(null);
  });
});

describe('удар во время метода', () => {
  // сортировка сдвигом из учебника: пока ищет место, вынутое число лежит в переменной, а соседнее записано дважды
  const shifting = method(function* (a) {
    for (let i = 1; i < a.length; i++) {
      yield [2, 0];
      const key = a.get(i);
      let j = i - 1;
      for (; j >= 0 && a.get(j) < key; j--) {
        yield [5, 0];
        a.set(j + 1, a.get(j));
      }
      yield [3, 0];
      a.set(j + 1, key);
    }
  });

  it('откусили тебя: метод падает, твой укус свой метод не роняет', () => {
    const { w, a, b } = flank([40, 1, 2], [50, 20, 12], 2, { cpu: 30 });
    w.press(a, insertion);
    w.press(b, insertion);
    until(w, () => b.body.length < 3);
    expect(b.run).toBe(null);
    expect(a.run).not.toBe(null);
    expect(a.body).toEqual([28, 1, 2]);
    until(w, () => !a.run);
    expect(a.body).toEqual([28, 2, 1]);
    expect(w.takeEvents().filter((e) => e.type === 'run').map((e) => [e.snake, e.end])).toEqual([[b, 'crash'], [a, 'done']]);
  });

  it('метод дорабатывает со старым числом головы, в тело едет потраченная клетка', () => {
    const { w, a, b } = flank([40, 1, 35], [50, 20, 12], 2, { cpu: 30 });
    const id = a.ids[0];
    w.press(a, insertion);
    until(w, () => b.body.length < 3);
    until(w, () => !a.run, 200);
    // для метода это 40, 35, 1, на деле от сорока осталось 28
    expect(a.body).toEqual([28, 35, 1]);
    expect(a.ids[0]).toBe(id);
  });

  it('ничья о равную клетку роняет метод: голова сгорела, клеток стало меньше', () => {
    const { w, a, b } = flank([12, 33, 5, 9], [50, 20, 12, 7], 2, { cpu: 30 });
    w.press(a, insertion);
    until(w, () => b.body.length < 4);
    expect(a.run).toBe(null);
    expect(a.body[0]).toBe(33);
    expect(w.takeEvents()).toContainEqual(expect.objectContaining({ type: 'run', snake: a, end: 'crash' }));
  });

  it('потраченная голова, выброшенная методом, падает едой по настоящему числу', () => {
    const { w, a, b } = flank([40, 1, 2], [50, 20, 12], 2, { cpu: 30 });
    let bitten = false;
    w.press(a, method(function* (c) {
      while (!bitten) yield [1, 0];
      c.swap(0, 2);
      c.pop();
    }));
    until(w, () => b.body.length < 3);
    expect(present(w)).toBe(50 + 20 + 28 + 1 + 2);
    bitten = true;
    until(w, () => !a.run);
    expect(present(w)).toBe(50 + 20 + 28 + 1 + 2);
    expect([...a.body, ...a.pending, ...foodValues(w)].sort((x, y) => x - y)).toEqual([1, 2, 28]);
  });

  it('со склейкой свой укус роняет метод, иначе старые числа сложились бы', () => {
    const { w, a, b } = flank([40, 1, 2], [50, 20, 12, 7, 8], 2, { cpu: 30, merge: true });
    w.press(a, insertion);
    until(w, () => b.body.length < 5);
    expect(a.run).toBe(null);
  });

  it('в какой бы миг ты ни укусил, учебная сортировка доходит до конца и клетки не теряются', async () => {
    const cell = fc.integer({ min: 1, max: 99 });
    const bodyAndBite = fc.tuple(fc.integer({ min: 2, max: 99 }), fc.array(cell, { minLength: 1, maxLength: 9 }), fc.nat())
      .map(([head, tail, n]) => ({ start: [head, ...tail], bite: 1 + (n % (head - 1)) }));
    await fc.assert(fc.property(bodyAndBite, fc.integer({ min: 30, max: 6000 }), fc.boolean(), ({ start, bite }, cpu, shift) => {
      // вплотную за хвостом: укус на первом же шаге, до головы жертвы не достать
      const w = quiet({ cpu, arena: 1e6 }), b = put(w, 0, 0, 0, [99, bite]);
      const a = put(w, b.px[1] - (radius(start[0]) + radius(bite)) * TOUCH + 1, 0, 0, start);
      const was = new Map(a.ids.map((id, i) => [id, start[i]]));
      w.press(a, shift ? shifting : insertion);
      w.step();
      expect(b.body).toEqual([99]);
      w.snakes = [a];
      until(w, () => !a.run, 3000);
      expect(w.takeEvents().flatMap((e) => (e.type === 'run' && e.snake === a ? [e.end] : []))).toEqual(['done']);
      // для метода порядок по убыванию, а на деле ровно одна клетка потратила укус
      const seen = a.ids.map((id) => was.get(id)!);
      expect(seen).toEqual(start.slice().sort((x, y) => y - x));
      expect(a.body.map((v, i) => seen[i] - v).filter((d) => d)).toEqual([bite]);
    }), { numRuns: 300 });
  });

  it('исключение можно поймать, и в копии снова настоящее тело', () => {
    const { w, b } = flank([40, 1], [50, 20, 12, 7, 8], 2, { cpu: 30 });
    const seen: number[][] = [];
    w.press(b, method(function* (a) {
      try {
        for (;;) yield [1, 0];
      } catch {
        seen.push(a.values.slice());
        a.swap(0, 1);
        yield [1, 0];
      }
    }));
    until(w, () => b.body.length < 5);
    steps(w, 3);
    expect(seen).toEqual([[50, 20]]);
    expect(b.body).toEqual([20, 50]);
  });
});
