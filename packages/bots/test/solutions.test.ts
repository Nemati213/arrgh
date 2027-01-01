import { describe, expect, it } from 'vitest';
import { DT, RULES, STARTER, TASK_IDS, WorkingCopy, World, foodValue, makeRng, makeTask, numbersOf, sumOf, type Method } from '@slice/core';
import { TACTICS, buttonsOf, drive, solution, trialButton } from '../src/index.ts';

const rng = makeRng(17);
const food = (n: number): number[] => Array.from({ length: n }, () => foodValue(rng(), RULES));

describe('решения событий', () => {
  it('каждое событие решается обычным Python, и числа при этом не берутся из воздуха', () => {
    for (const id of TASK_IDS) for (const k of numbersOf(id)) for (const good of [true, false]) {
      const task = makeTask(id, k);
      let passed = 0;
      for (let i = 0; i < 20; i++) {
        const body = food(40), copy = new WorkingCopy(body), it = solution(task, good).run(copy);
        while (!it.next().done);
        if (task.score(copy.values) >= task.pass) passed++;
        expect(copy.hasExtra).toBe(false);
        expect(sumOf(copy.values)).toBeLessThanOrEqual(sumOf(body));
      }
      // куски собираются жадно, без отката, и крупные лишние не выбрасываются, поэтому изредка их не хватает
      expect(passed, task.title).toBeGreaterThanOrEqual(id === 'packs' ? 16 : 20);
    }
  });

  it('само собой событие почти никогда не проходит', () => {
    for (const id of TASK_IDS) {
      let lucky = 0;
      for (let i = 0; i < 100; i++) if (makeTask(id, numbersOf(id)[i % numbersOf(id).length]).score(food(30)) >= makeTask(id).pass) lucky++;
      expect(lucky, id).toBeLessThan(10);
    }
  });
});

describe('новые правила', () => {
  const after = (method: Method, body: readonly number[]): number[] => {
    const copy = new WorkingCopy(body), it = method.run(copy);
    for (let k = 0; !it.next().done; k++) if (k > 200_000) throw new Error('метод не кончается');
    return copy.values.slice();
  };

  it('готовые кнопки их не решают: надо писать своё', () => {
    const [reload, insertion, reverse, drop] = STARTER;
    for (const id of ['edges', 'guards', 'mean', 'alternate', 'round', 'pendulum', 'contrast', 'cycle', 'scales', 'mirror'] as const) {
      const task = makeTask(id);
      let easy = 0;
      for (let i = 0; i < 100; i++) {
        const body = food(30);
        if ([[reload], [insertion], [reverse], [drop], [insertion, reverse]].some((keys) => task.score(keys.reduce((b, m) => after(m, b), body)) >= task.pass)) easy++;
      }
      expect(easy, id).toBeLessThan(15);
    }
  });

  it('решения кончаются на любой змее, даже на самой неудобной', () => {
    const odd = [[7], [5, 5], Array<number>(12).fill(9), Array<number>(12).fill(99), [1, 1, 1, 1, 1, 99], [2, 4, 6, 8, 10, 12], [3, 6, 9, 12, 15]];
    for (const id of TASK_IDS) for (const good of [true, false]) for (const body of odd) {
      expect(sumOf(after(solution(makeTask(id), good), body)), id).toBeLessThanOrEqual(sumOf(body));
    }
  });
});

describe('бот на событии', () => {
  const rules = { food: 0, foodLife: Infinity, trialRest: 1, trialTime: 20, trialRun: 15 };

  it('в последние секунды жмёт решение и выживает, а без него умирает', () => {
    let lived = 0, slept = 0;
    for (let i = 0; i < 20; i++) {
      const w = new World(rules, 5), t = TACTICS.сборщик;
      for (let k = 0; k < i; k++) w.add('пусто'); // номер змеи решает, проспит ли бот
      const s = w.add('бот', buttonsOf(t));
      w.place(s, 0, 0, 0, [40, 9, 30, 12, 60, 3, 25, 50]);
      for (let k = 0; k < 21.5 / DT; k++) {
        if (w.trial.task) w.trial.task = makeTask('up');
        if (!w.lastCall) expect(trialButton(w, s)).toBe(null);
        drive(w, s, t, w.rng);
        w.step();
      }
      const asleep = !s.buttons.some((m) => m.name === 'solve');
      expect(s.alive).toBe(!asleep);
      if (asleep) slept++; else lived++;
    }
    expect(slept).toBeGreaterThan(0);
    expect(lived).toBeGreaterThan(slept);
  });
});
