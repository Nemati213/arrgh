import { describe, expect, it } from 'vitest';
import { RULES, sumOf, ticksOf } from '@slice/core';
import { Game } from '../src/game.ts';
import { LIMIT, METHODS, MyMethods, check, type Store } from '../src/methods.ts';
import { checkText, titleOf } from '../src/text.ts';

const GOOD = 'def mine(a):\n    a[0], a[-1] = a[-1], a[0]';
const BROKEN = 'def mine(a):\n    a[0], a[-1] = a[-1], a[';

/** Хранилище браузера, только в памяти. */
function memory(start?: string): Store & { text: string | null } {
  return {
    text: start ?? null,
    getItem() { return this.text; },
    setItem(_, value) { this.text = value; },
  };
}

describe('методы игрока', () => {
  it('сначала на кнопках готовые, в редакторе их текст', () => {
    const mine = new MyMethods(memory());
    expect(mine.ready).toEqual(METHODS);
    expect(mine.slots.map((s) => s.text)).toEqual(METHODS.map((m) => m.code));
  });

  it('пока в тексте ошибка, на кнопке остаётся то, что работало', () => {
    const mine = new MyMethods(memory());
    expect(mine.edit(1, GOOD)).toMatchObject({ text: GOOD, error: null, method: { name: 'mine', code: GOOD } });
    expect(mine.edit(1, BROKEN)).toMatchObject({ text: BROKEN, error: { line: 1 }, method: { code: GOOD } });
    expect(mine.edit(1, '')).toMatchObject({ error: { message: expect.stringContaining('нужна функция') }, method: { code: GOOD } });
    expect(mine.edit(1, GOOD).error).toBe(null);
    expect(mine.ready.map((m) => m.name)).toEqual(['reload', 'mine', 'reverse', 'drop']);
  });

  it('после перезагрузки страницы на месте и рабочий код, и недописанный', () => {
    const store = memory(), before = new MyMethods(store);
    before.edit(0, GOOD);
    before.edit(3, GOOD);
    before.edit(3, BROKEN);
    const after = new MyMethods(store);
    expect(after.slots[0]).toMatchObject({ text: GOOD, error: null, method: { code: GOOD } });
    expect(after.slots[3]).toMatchObject({ text: BROKEN, error: { line: 1 }, method: { code: GOOD } });
    expect(after.ready[1]).toBe(METHODS[1]);
  });

  it('испорченное или запрещённое хранилище игру не ломает', () => {
    for (const text of ['', '{', 'null', '5', '[null, 5, {"text": 7}, {"works": "def"}]']) {
      expect(new MyMethods(memory(text)).ready).toEqual(METHODS);
    }
    const no = (): never => { throw new Error('запрещено'); };
    const mine = new MyMethods({ getItem: no, setItem: no });
    expect(mine.edit(0, GOOD).method.code).toBe(GOOD);
    expect(new MyMethods(null).edit(0, GOOD).method.code).toBe(GOOD);
  });

  it('свой метод называется по своей функции, даже если имя как у готового', () => {
    const [ready] = METHODS, own = new MyMethods(null).edit(1, 'def insertion(a):\n    pass').method;
    expect([titleOf(ready).title, titleOf(METHODS[1]).title, titleOf(own).title]).toEqual(['reload', 'вставками', 'insertion']);
  });
});

describe('кнопки в бою', () => {
  const alone = (body: number[], methods = METHODS): Game => {
    const g = new Game(1, { food: 0, foodLife: Infinity }, methods);
    for (const s of g.world.snakes) {
      s.alive = false;
      s.diedAt = Infinity;
    }
    g.world.place(g.me, 0, 0, 0, body);
    return g;
  };
  const mine = (...codes: string[]): MyMethods => {
    const m = new MyMethods(null);
    codes.forEach((code, i) => m.edit(i, code));
    return m;
  };

  it('нажатие выполняет код игрока', () => {
    const g = alone([5, 9, 3], mine(GOOD).ready);
    g.step({ dir: 0, button: 1 });
    for (let k = 0; k < 10; k++) g.step({ dir: 0, button: 0 });
    expect(g.me.body).toEqual([3, 9, 5]);
    expect(g.lastRun).toMatchObject({ end: 'done', method: { code: GOOD } });
  });

  it('код меняется посреди боя: новый на кнопке, а запущенный дорабатывает', () => {
    const g = alone([10, 20, 30, 40]), old = g.me.buttons;
    g.step({ dir: 0, button: 2 });
    const { run } = g.me;
    g.equip(mine(GOOD, GOOD).ready);
    expect(g.me.buttons.slice(2)).toEqual(old.slice(2));
    expect(g.me.run).toBe(run);
    for (let k = 0; k < 300 && g.me.run; k++) g.step({ dir: 0, button: 0 });
    expect(g.me.body).toEqual([40, 30, 20, 10]);
    g.step({ dir: 0, button: 2 });
    for (let k = 0; k < 10; k++) g.step({ dir: 0, button: 0 });
    expect(g.me.body).toEqual([10, 30, 20, 40]);
  });

  it('панель кода не показывает метод, которого на кнопках уже нет', () => {
    const g = alone([5, 9, 3]);
    g.step({ dir: 0, button: 1 });
    for (let k = 0; k < 30; k++) g.step({ dir: 0, button: 0 });
    g.equip(g.methods.slice());
    expect(g.lastRun).toMatchObject({ method: { name: 'reload' } });
    g.equip(mine(GOOD).ready);
    expect(g.lastRun).toBe(null);
  });
});

describe('проверка метода', () => {
  const body = [12, 40, 7, 63, 5, 99, 1, 23, 38, 15];

  it('считает такты по строкам, и в сумме выходит цена метода', () => {
    const r = check(METHODS[0].code, body);
    expect(r).toMatchObject({ end: 'done', ticks: 56, body: [99, 40, 7, 63, 5, 12, 1, 23, 38, 15], refused: null, error: null });
    expect([1, 2, 3, 4, 5].map((i) => r.lines[i])).toEqual([1, 19, 27, 3, 6]);
    for (const m of METHODS) {
      const { lines, ticks } = check(m.code, body);
      expect(sumOf(lines.filter(Boolean))).toBe(ticks);
      expect(ticks).toBe(ticksOf(m, body));
    }
  });

  it('срез отбрасывает хвост, и голова его обратно не подбирает', () => {
    expect(check('def f(a):\n    return a[:1]', [9, 2]).body).toEqual([9]);
    expect(check(METHODS[3].code, body).body).toEqual(body.slice(0, 8));
  });

  it('чужие числа и пустое тело не принимаются, об этом сказано', () => {
    const extra = check('def f(a):\n    a[0] = 98', [5, 9]), empty = check('def f(a):\n    a.clear()', [5, 9]);
    expect([extra.refused, extra.body, empty.refused, empty.body]).toEqual(['extra', [5, 9], 'empty', [5, 9]]);
    expect(checkText(extra, [5, 9], true, RULES.cpu)[1]).toContain('появились числа');
    expect(checkText(empty, [5, 9], true, RULES.cpu)[1]).toContain('клеток не осталось');
  });

  it('ошибка во время работы показана со строкой, а сделанное до неё остаётся', () => {
    const r = check('def f(a):\n    a[0], a[1] = a[1], a[0]\n    a[9]', [5, 9]);
    expect(r).toMatchObject({ end: 'error', error: { line: 2 }, body: [9, 5] });
    expect(checkText(r, [5, 9], false, RULES.cpu)[0]).toMatch(/^Строка 3\. IndexError/);
  });

  it('вечный цикл не вешает страницу', () => {
    const r = check('def f(a):\n    while True: pass', [5, 9]);
    expect(r.end).toBe('endless');
    expect(r.ticks).toBeGreaterThan(LIMIT - 5);
    expect(checkText(r, [5, 9], false, RULES.cpu)[0]).toContain('вечный цикл');
  });

  it('print виден, но не бесконечно', () => {
    expect(check('def f(a):\n    print(a[0], len(a))', [5, 9]).said).toEqual(['5 2']);
    expect(check('def f(a):\n    while True: print(1)', [5, 9]).said.length).toBe(50);
  });
});
