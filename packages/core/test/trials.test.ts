import { describe, expect, it } from 'vitest';
import { DT, MIN_CELLS, RULES, TASK_IDS, World, makeRng, makeTask, nextTask, numbersOf, packsOf, pointsOf, prizeCells, prizeOf, sumOf, type GameEvent } from '../src/index.ts';
import { method, present, put, quiet, steps } from './helpers.ts';

const score = (id: Parameters<typeof makeTask>[0], body: number[], k?: number): number => makeTask(id, k).score(body);

describe('оценка события', () => {
  it('пример из каждого условия проходит сам', () => {
    for (const id of TASK_IDS) for (const k of numbersOf(id)) {
      const task = makeTask(id, k);
      expect(task.score(task.example.split(' ').map(Number)), task.title).toBe(1);
    }
  });

  it('считает долю сделанного', () => {
    expect(score('up', [1, 2, 3, 9, 4])).toBe(0.75);
    expect(score('parity', [2, 4, 1, 3, 6], 0)).toBeCloseTo(2 / 3);
    expect(score('parity', [2, 4, 1, 3, 6], 1)).toBe(0);
    expect(score('big', [10, 9, 50, 60, 70], 10)).toBe(0.8);
    expect(score('mod', [10, 21, 5, 43, 9], 10)).toBe(0.75);
    expect(score('saw', [5, 1, 4, 2, 3])).toBe(1);
    expect(score('saw', [1, 5, 2, 4, 3])).toBe(0);
    expect(score('hill', [1, 5, 9, 4, 2])).toBe(1);
    expect(score('hill', [9, 5, 1, 4, 8])).toBe(0);
    expect(score('unique', [7, 7, 7, 1, 2])).toBe(0.6);
    expect(score('primes', [2, 1, 3, 97, 9])).toBeCloseTo(2 / 3);
    expect(score('packs', [60, 40, 50, 30, 20, 5])).toBe(1);
    expect(score('packs', [60, 30, 10, 40, 60, 3])).toBe(1);
    expect(score('packs', [60, 50, 40, 30, 20, 3])).toBe(0);
  });

  it('считает долю сделанного и в новых правилах', () => {
    expect(score('edges', [60, 5, 12, 3, 99])).toBe(1);
    expect(score('edges', [99, 60, 12, 3, 5])).toBe(0.5);
    expect(score('edges', [7, 7, 3, 1, 7])).toBe(1);
    expect(score('edges', [3, 99, 60, 12, 5])).toBe(0);
    expect(score('guards', [30, 1, 1, 1, 1, 29, 1])).toBe(0.5);
    expect(score('guards', [99, 1, 1, 1, 1])).toBe(1);
    expect(score('mean', [20, 3, 40, 12, 25])).toBe(1);
    expect(score('mean', [3, 20, 40, 12, 25])).toBe(0.4); // дальше или так же далеко только 3 и 40
    expect(score('mean', [1, 3, 1, 3, 2])).toBe(0.8);
    expect(score('alternate', [1, 2, 3, 5, 7])).toBe(0.5);
    expect(score('round', [60, 25, 8, 5, 2])).toBe(1);
    expect(score('round', [60, 25, 8, 5, 39])).toBeCloseTo(0.63);
    expect(score('pendulum', [1, 99, 5, 60, 12])).toBe(1);
    expect(score('pendulum', [99, 1, 60, 5, 12])).toBe(0);
    expect(score('pendulum', [1, 60, 5, 99, 12])).toBe(0.75); // великаны перепутаны
    expect(score('contrast', [1, 4, 6, 9, 9])).toBe(0.5);
    expect(score('cycle', [5, 9, 1, 2, 4])).toBe(0.75);
    expect(score('scales', [10, 20, 5, 10, 10])).toBe(1); // 30 и 25
    expect(score('scales', [10, 21, 5, 10, 10])).toBeCloseTo(1 - 6 / 56);
    expect(score('mirror', [5, 20, 99, 31, 15])).toBe(0.5); // 5 и 15 похожи, 20 и 31 нет
  });

  it('где нужно точное совпадение, почти не считается', () => {
    for (const [id, body] of [['edges', [99, 5, 60, 3, 12]], ['round', [60, 25, 8, 5, 3]], ['scales', [10, 21, 5, 10, 10]], ['mean', [12, 3, 40, 20, 25]]] as const) {
      const task = makeTask(id);
      expect(task.score(body), id).toBeGreaterThan(0);
      expect(task.score(body), id).toBeLessThan(task.pass);
    }
  });

  it('куски не пересекаются, и их выходит как можно больше', () => {
    expect(packsOf([50, 50, 50, 50], 100)).toBe(2);
    expect(packsOf([50, 50, 50], 100)).toBe(1);
    expect(packsOf([30, 70, 30, 70, 30], 100)).toBe(2);
    expect(packsOf([1, 99, 1], 100)).toBe(1);
    expect(packsOf([], 100)).toBe(0);
  });

  it('нечего ставить вперёд, значит, всё на месте, а короткую змею не спасает ничего', () => {
    expect(score('primes', [4, 6, 8, 9, 10])).toBe(1);
    for (const id of TASK_IDS) expect(score(id, Array(MIN_CELLS - 1).fill(50))).toBe(0);
    expect(score('packs', [1, 2, 3, 4, 5])).toBe(0);
  });

  it('сначала простые события, потом труднее, подряд не повторяются', () => {
    for (let seed = 1; seed < 40; seed++) {
      const rng = makeRng(seed), ids: string[] = [];
      let last: ReturnType<typeof nextTask> | null = null;
      for (let n = 0; n < 30; n++) {
        last = nextTask(rng, n, last?.id ?? null);
        expect(numbersOf(last.id)).toContain(last.k);
        expect(last.id).not.toBe(ids.at(-1));
        ids.push(last.id);
      }
      for (const id of ids.slice(0, 2)) expect(['up', 'parity', 'big', 'edges', 'guards', 'mean']).toContain(id);
      for (const id of ids.slice(2, 5)) expect(['mod', 'saw', 'hill', 'unique', 'alternate', 'pendulum', 'contrast', 'cycle']).toContain(id);
    }
  });
});

describe('награда', () => {
  it('доля очков, поэтому из двух змей с одной суммой больше получает длинная', () => {
    const rules = { ...RULES, prize: 0.2, longer: 0.01 };
    const short = Array<number>(5).fill(80), long = Array<number>(40).fill(10);
    expect([pointsOf(short, rules), pointsOf(long, rules)]).toEqual([420, 560]);
    expect([prizeOf(short, rules), prizeOf(long, rules)]).toEqual([84, 112]);
  });

  it('клетки от 1 до 99, вместе ровно награда, мелкой бывает только последняя', () => {
    const rng = makeRng(4);
    for (let prize = 0; prize < 1500; prize++) {
      const cells = prizeCells(prize, rng);
      expect(sumOf(cells)).toBe(prize);
      expect(cells.every((v) => Number.isInteger(v) && v >= 1 && v <= 99)).toBe(true);
      expect(cells.slice(0, -1).every((v) => v >= 30)).toBe(true);
    }
  });
});

describe('ход события', () => {
  const rules = { trialRest: 1, trialTime: 4, trialRun: 1, prize: 0 };
  const seconds = (w: World, s: number): GameEvent[] => {
    steps(w, Math.round(s / DT));
    return w.takeEvents();
  };

  it('перерыв, правило, суд и снова перерыв', () => {
    const w = quiet(rules);
    expect(seconds(w, 0.9)).toEqual([]);
    expect(seconds(w, 0.2).map((e) => e.type)).toEqual(['task']);
    expect(w.trial).toMatchObject({ n: 1, last: null });
    expect(w.lastCall).toBe(false);
    seconds(w, 3);
    expect(w.lastCall).toBe(true);
    const { task } = w.trial;
    expect(seconds(w, 1)).toEqual([{ type: 'judged', task, passed: 0, died: 0 }]);
    expect(w.trial.task).toBe(null);
    expect(w.trial.left).toBeGreaterThan(0.8);
    expect(seconds(w, 1).map((e) => e.type)).toEqual(['task']);
  });

  it('кто не набрал порог, умирает и рассыпается едой, остальные живы', () => {
    const w = quiet(rules);
    const good = put(w, 0, 0, 0, [10, 20, 30, 40, 50]), bad = put(w, 0, 400, 0, [50, 40, 30, 20, 10]);
    seconds(w, 1.1);
    w.trial.task = makeTask('up');
    const events = seconds(w, 4);
    expect([good.alive, bad.alive]).toEqual([true, false]);
    expect(events).toContainEqual(expect.objectContaining({ type: 'death', snake: bad, death: { why: 'trial', by: null, task: expect.objectContaining({ id: 'up' }), score: 0 } }));
    expect(events).toContainEqual(expect.objectContaining({ type: 'judged', passed: 1, died: 1 }));
    expect(w.trial.last).toMatchObject({ passed: 1, died: 1 });
    expect(sumOf(w.food.map((f) => f.v))).toBe(150);
  });

  it('прошёл, и награда прилипла к хвосту, а кто умер, не получает ничего', () => {
    const w = quiet({ ...rules, prize: 1, longer: 0.01 });
    const good = put(w, 0, 0, 0, [10, 20, 30, 40, 50]);
    put(w, 0, 400, 0, [50, 40, 30, 20, 10]);
    seconds(w, 1.1);
    w.trial.task = makeTask('up');
    const prizes = seconds(w, 4).filter((e) => e.type === 'prize');
    expect(prizes).toEqual([{ type: 'prize', snake: good, cells: good.body.slice(5) }]);
    expect(good.body.slice(0, 5)).toEqual([10, 20, 30, 40, 50]);
    expect(good.sum).toBe(150 + 158); // 150 плюс 5%, это 157,5
    expect([good.ids.length, good.px.length]).toEqual([good.body.length, good.body.length]);
    expect(present(w)).toBe(w.came - w.burned);
  });

  it('на суде ещё работает метод: награда ждёт его конца', () => {
    const w = quiet({ ...rules, prize: 1 }), s = put(w, 0, 0, 0, [10, 20, 30, 40, 50]);
    seconds(w, 1.1);
    w.trial.task = makeTask('up');
    const wait = method(function* () { for (;;) yield [1, 0]; });
    w.press(s, wait);
    seconds(w, 4);
    expect(s.body.length).toBe(5);
    expect(s.pending.length).toBeGreaterThan(0);
    w.press(s, wait);
    expect(s.pending).toEqual([]);
    expect(s.sum).toBe(150 + 158);
    expect(present(w)).toBe(w.came - w.burned);
  });

  it('родившегося под самый конец не судят и не награждают', () => {
    const w = quiet({ ...rules, prize: 1 });
    seconds(w, 4.4);
    w.trial.task = makeTask('up');
    const late = put(w, 0, 0, 0, [50, 40, 30, 20, 10]);
    expect(seconds(w, 0.8)).toEqual([expect.objectContaining({ type: 'judged', passed: 0, died: 0 })]);
    expect(late.alive).toBe(true);
  });

  it('пока игрок пишет код, часы идут, но последние секунды остаются для поля', () => {
    const w = quiet(rules);
    w.think(100);
    expect(w.trial.left).toBe(1); // перерыв не тратится
    seconds(w, 1.1);
    const { left } = w.trial;
    w.think(1);
    expect(w.trial.left).toBeCloseTo(left - 1);
    w.think(100);
    expect(w.trial.left).toBe(1);
    expect(w.lastCall).toBe(true);
    w.think(100);
    expect(w.trial.left).toBe(1);
  });

  it('в последние секунды еда не липнет, чтобы не ломать готовый порядок', () => {
    const w = quiet(rules), s = put(w, 0, 0, 0, [10, 20, 30, 40, 50]);
    const feed = (): number => {
      w.putFood(s.x + 5, s.y, 7);
      steps(w, 3);
      return s.body.length;
    };
    seconds(w, 1.5);
    expect(feed()).toBe(6);
    seconds(w, 2.6);
    expect(w.lastCall).toBe(true);
    expect(feed()).toBe(6);
  });

  it('события можно выключить, а до суда они ничего на поле не меняют', () => {
    const play = (trialTime: number): string => {
      const w = new World({ ...rules, trialTime }, 3);
      for (let i = 0; i < 4; i++) w.spawn(w.add(String(i)));
      steps(w, 120);
      expect(!!w.trial.task).toBe(trialTime > 0);
      return JSON.stringify([w.food.map((f) => [f.x, f.y, f.v]), w.snakes.map((s) => [s.x, s.y, s.body])]);
    };
    expect(play(4)).toBe(play(0));
  });
});
