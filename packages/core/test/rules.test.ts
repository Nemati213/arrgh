import { describe, expect, it } from 'vitest';
import { DT, RULES, World, compareBodies, foodValue, radius, reachOf, speedOf, sumOf, turnOf } from '../src/index.ts';
import { flank, foodValues, present, put, quiet, steps, until } from './helpers.ts';

describe('тело и скорость', () => {
  it('все начинают с одинаковой суммы', () => {
    const w = new World({}, 3);
    for (let i = 0; i < 100; i++) expect(sumOf(w.startBody())).toBe(RULES.startSum);
  });

  it('скорость: 100% при голове до 10, меньше у крупной, на 99 как в правилах', () => {
    expect(speedOf(1, RULES)).toBe(RULES.speed);
    expect(speedOf(10, RULES)).toBe(RULES.speed);
    expect(speedOf(50, RULES)).toBeLessThan(speedOf(30, RULES));
    expect(speedOf(99, RULES)).toBeCloseTo(RULES.speed * RULES.slowAt99);
  });

  it('поворот: полный у мелкой головы, меньше у крупной', () => {
    const rules = { ...RULES, turnAt99: 0.5 };
    expect(turnOf(10, rules)).toBe(RULES.turn);
    expect(turnOf(50, rules)).toBeLessThan(turnOf(30, rules));
    expect(turnOf(99, rules)).toBeCloseTo(RULES.turn / 2);
    const turned = [5, 99].map((head) => {
      const w = quiet({ turnAt99: 0.5 }), s = put(w, 0, 0, 0, [head]);
      w.control(s, { dir: 3, button: 0 });
      steps(w, 5);
      return s.dir;
    });
    expect(turned[0]).toBeCloseTo(RULES.turn * DT * 5);
    expect(turned[1]).toBeCloseTo((RULES.turn * DT * 5) / 2);
  });

  it('мелкая голова подбирает еду издалека, крупная только вплотную', () => {
    const rules = { ...RULES, pull: 60, pullEnd: 21 };
    expect(reachOf(1, rules)).toBeCloseTo(radius(1) + 14 + 60);
    expect(reachOf(11, rules)).toBeCloseTo(radius(11) + 14 + 30);
    for (const v of [21, 50, 99]) expect(reachOf(v, rules)).toBeCloseTo(radius(v) + 14);
    const eaten = [5, 99].map((head) => {
      const w = quiet({ pull: 60, pullEnd: 21 }), s = put(w, 0, 0, 0, [head]);
      w.putFood(0, 70, 1);
      w.step();
      return s.body.length;
    });
    expect(eaten).toEqual([2, 1]);
  });

  it('о съеденном сообщает событие: кто, что и откуда', () => {
    const w = quiet({ pull: 60, pullEnd: 21 }), s = put(w, 0, 0, 0, [5]);
    w.putFood(0, 60, 7);
    w.step();
    expect(w.takeEvents()).toEqual([{ type: 'eat', snake: s, food: expect.objectContaining({ x: 0, y: 60, v: 7 }) }]);
    expect(w.food).toEqual([]);
  });

  it('тела сравниваются как списки в Python', () => {
    expect(compareBodies([5], [4, 99])).toBeGreaterThan(0);
    expect(compareBodies([5, 1], [5, 2])).toBeLessThan(0);
    expect(compareBodies([5, 1], [5])).toBeGreaterThan(0);
    expect(compareBodies([5, 1], [5, 1])).toBe(0);
  });

  it('места в таблице по очкам: сумма, а при похожей сумме выше длинная', () => {
    const w = quiet({ longer: 0.01 });
    const a = put(w, 0, 0, 0, [50]), b = put(w, 0, 500, 0, [20, 20, 20]);
    const c = put(w, 0, 1000, 0, Array(20).fill(5)), d = put(w, 0, 1500, 0, [99, 11]);
    expect([a, b, c, d].map((s) => w.points(s))).toEqual([51, 62, 120, 112]);
    expect(w.ranking()).toEqual([c, d, b, a]);
  });
});

describe('лоб в лоб', () => {
  it('больший живёт и ничего не тратит, меньший рассыпается', () => {
    const w = quiet();
    const a = put(w, -60, 0, 0, [40, 5]), b = put(w, 60, 0, Math.PI, [30, 90, 90]);
    until(w, () => !b.alive);
    expect(a.alive).toBe(true);
    expect(a.body[0]).toBe(40);
    expect(present(w)).toBe(45 + 210);
  });

  it('при равных головах решают следующие клетки', () => {
    const w = quiet();
    const a = put(w, -60, 0, 0, [40, 5]), b = put(w, 60, 0, Math.PI, [40, 6]);
    until(w, () => !a.alive);
    expect(b.alive).toBe(true);
  });

  it('полностью равные отскакивают', () => {
    const w = quiet();
    const a = put(w, -60, 0, 0, [30, 5]), b = put(w, 60, 0, Math.PI, [30, 5]);
    steps(w, 40);
    expect(a.alive && b.alive).toBe(true);
    expect(b.x - a.x).toBeGreaterThan(60);
  });
});

describe('в бок', () => {
  it('H > c: клетка сгорела, хвост стал едой, голова потрачена на c', () => {
    const { w, a, b } = flank([40, 1], [50, 20, 12, 7, 8], 2);
    until(w, () => b.body.length < 5);
    expect(b.body).toEqual([50, 20]);
    expect(a.body[0]).toBe(28);
    expect(sumOf(a.body) + sumOf(foodValues(w))).toBe(28 + 1 + 7 + 8);
    expect(b.alive).toBe(true);
  });

  it('H < c: нападающий умирает, жертва цела', () => {
    const { w, a, b } = flank([11, 2], [50, 20, 12, 7], 2);
    until(w, () => !a.alive);
    expect(b.body).toEqual([50, 20, 12, 7]);
    expect(w.takeEvents()).toContainEqual(expect.objectContaining({ type: 'death', death: { why: 'side', by: b, mine: 11, its: 12 } }));
  });

  it('H = c: сгорают обе, нападающий живёт со следующей клеткой', () => {
    const { w, a, b } = flank([12, 33], [50, 20, 12, 7], 2);
    until(w, () => b.body.length < 4);
    expect(a.alive).toBe(true);
    expect(a.body[0]).toBe(33);
    expect(b.body).toEqual([50, 20]);
  });

  it('H = c последней клеткой: нападающий умирает', () => {
    const { w, a, b } = flank([12], [50, 20, 12, 7], 2);
    until(w, () => !a.alive);
    expect(b.body).toEqual([50, 20]);
    expect(w.takeEvents()).toContainEqual(expect.objectContaining({ type: 'death', death: { why: 'burn', by: b } }));
  });

  it('после укуса та же змея не опасна, а без защиты убивает', () => {
    const bite = (grace: number): boolean => {
      const w = quiet({ grace });
      const b = put(w, 0, 0, 0, [50, 45, 35, 7, 8]);
      // почти догоняет жертву по ходу и задевает 35 с краю, рядом с 45
      const a = put(w, b.px[2] + 14, 32, -0.45, [40, 1]);
      until(w, () => b.body.length < 5);
      expect(b.body).toEqual([50, 45]);
      steps(w, 12);
      return a.alive;
    };
    expect(bite(0.5)).toBe(true);
    expect(bite(0)).toBe(false);
  });
});

describe('движение', () => {
  it('края нет: ползёшь прямо и возвращаешься туда же, живой', () => {
    const w = quiet({ space: 100 }), s = put(w, 10, 20, 0.3, [5, 5, 5]);
    const lap = 40 * w.side;
    while (s.x - 10 < lap) w.step();
    expect(s.alive).toBe(true);
    expect(s.body).toEqual([5, 5, 5]);
    expect(Math.abs(w.way(10, s.x))).toBeLessThan(5);
  });

  it('расстояние всегда кратчайшее, в том числе через шов', () => {
    const w = quiet({ space: 500 }, 5), { side } = w;
    expect(side).toBeCloseTo(500 * Math.sqrt(8));
    expect(w.way(10, 30)).toBeCloseTo(20);
    expect(w.way(10, side - 10)).toBeCloseTo(-20);
    expect(w.way(side * 7 + 5, -5)).toBeCloseTo(-10);
  });

  it('своё тело безопасно', () => {
    const w = quiet();
    const s = put(w, 0, 0, 0, Array(40).fill(99));
    for (let i = 0; i < 300; i++) {
      w.control(s, { dir: s.dir + 1, button: 0 });
      w.step();
    }
    expect(s.alive).toBe(true);
    expect(s.body.length).toBe(40);
  });

  it('быстрая голова не проскакивает сквозь тело между шагами', () => {
    const w = quiet({ speed: 6000 });
    put(w, 0, 0, 0, Array(11).fill(99));
    const a = put(w, -80, 100, -Math.PI / 2, [5]);
    w.step();
    expect(a.y).toBeLessThan(-50);
    expect(a.alive).toBe(false);
  });

  it('соседние клетки касаются, порядок по телу сохраняется', () => {
    const w = quiet();
    const s = put(w, 0, 0, 0, [9, 99, 1, 50, 30]);
    for (let i = 0; i < 60; i++) {
      w.control(s, { dir: Math.sin(i / 9) * 2, button: 0 });
      w.step();
    }
    for (let i = 1; i < 5; i++) {
      const p = w.pointBehind(s, s.slot[i]);
      expect(s.px[i]).toBeCloseTo(p.x);
      expect(s.py[i]).toBeCloseTo(p.y);
    }
  });
});

describe('еда', () => {
  it('через шов подбирается так же, а лежит всегда в пределах поля', () => {
    const w = quiet({ pull: 60, pullEnd: 21 }), s = put(w, 5, 5, 0, [5]);
    w.putFood(-40, -20, 7);
    expect(w.food[0].x).toBeCloseTo(w.side - 40);
    expect(w.food[0].y).toBeCloseTo(w.side - 20);
    w.step();
    expect(s.body).toEqual([5, 7]);
  });

  it('чем больше змей, тем больше поле и еды, а теснота та же', () => {
    const at = [2, 8, 30].map((seats) => {
      const w = new World({}, 1, seats);
      w.step();
      return [w.side ** 2 / seats, w.food.length / seats];
    });
    for (const [space, food] of at) {
      expect(space).toBeCloseTo(RULES.space ** 2);
      expect(food).toBe(RULES.food);
    }
  });

  it('подобранное липнет к хвосту', () => {
    const w = quiet();
    const s = put(w, 0, 0, 0, [20, 5]);
    w.putFood(20, 0, 17);
    w.step();
    expect(s.body).toEqual([20, 5, 17]);
  });

  it('подобранное во время метода ждёт его конца', () => {
    const w = quiet({ cpu: 30 });
    const s = put(w, 0, 0, 0, [5, 20, 17]);
    w.control(s, { dir: 0, button: 2 });
    w.putFood(20, 0, 9);
    w.step();
    expect(s.pending).toEqual([9]);
    expect(s.body.length).toBe(3);
    w.rules.cpu = 3000;
    steps(w, 5);
    expect(s.body).toEqual([20, 17, 5, 9]);
  });

  it('залежавшаяся мелочь сменяется новой едой', () => {
    const w = new World({ food: 25, foodLife: 60 }, 1);
    for (let i = 0; i < 200; i++) w.putFood((i % 20) * 30 - 300, Math.floor(i / 20) * 30 - 150, 1);
    steps(w, 30 * 60);
    const left = w.food.filter((f) => f.v === 1).length;
    // за среднее время жизни уходит примерно две трети, ещё немного единиц приходит заново
    expect(left).toBeGreaterThan(50);
    expect(left).toBeLessThan(120);
    expect(w.food.length).toBe(200);
    expect(w.came - w.burned).toBe(present(w));
  });

  it('новая еда: много разной мелочи и редкая крупная, всё от 1 до 99', () => {
    const rules = { ...RULES, foodMean: 6, foodBig: 0.1 }, n = 20000;
    const all = Array.from({ length: n }, (_, i) => foodValue((i + 0.5) / n, rules));
    const big = all.slice(0, n / 10), small = all.slice(n / 10);
    expect([Math.min(...big), Math.max(...big)]).toEqual([30, 99]);
    expect(sumOf(small) / small.length).toBeCloseTo(6, 1);
    const count = (v: number): number => small.filter((x) => x === v).length;
    for (let v = 1; v < 20; v++) expect(count(v)).toBeGreaterThan(count(v + 1));
    expect(count(1) / small.length).toBeCloseTo(1 / 6, 2);
    // самые края того, что выдаёт генератор случайных чисел
    for (const u of [0, 1 - 2 ** -32]) for (const foodBig of [0, 0.1]) {
      const v = foodValue(u, { ...rules, foodBig });
      expect(Number.isInteger(v) && v >= 1 && v <= 99).toBe(true);
    }
  });

  it('поле держит заданное количество еды', () => {
    const w = new World({ food: 5 }, 1);
    w.step();
    expect(w.food.length).toBe(40);
    for (const f of w.food) expect(f.v >= 1 && f.v <= 99).toBe(true);
  });
});
