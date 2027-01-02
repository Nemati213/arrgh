import { readFileSync, readdirSync } from 'node:fs';
import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ConcurrentModificationException, MethodError, STARTER, World, WorkingCopy, makeRng, type Method } from '@slice/core';
import { KEEPERS, LIBRARY, type KeeperName } from '@slice/bots';
import { keeper, python } from '../src/index.ts';

const here = new URL('.', import.meta.url);
const files = (dir: string): [string, string][] => readdirSync(new URL(dir + '/', here)).map((f) => [f.replace('.py', ''), readFileSync(new URL(`${dir}/${f}`, here), 'utf8')]);

/** Прогнать метод до конца, сложив такты по строкам. */
function drain(m: Method, body: number[], merge = false): { body: unknown[]; ticks: number; lines: number[] } {
  const copy = new WorkingCopy(body, merge), it = m.run(copy), lines: number[] = [];
  let ticks = 0;
  for (let r = it.next(); !r.done; r = it.next()) {
    ticks += r.value[0];
    lines[r.value[1]] = (lines[r.value[1]] ?? 0) + r.value[0];
    if (ticks > 1e6) throw new Error('метод не кончается');
  }
  return { body: copy.values, ticks, lines: Array.from(lines, (n) => n ?? 0) };
}
/** Сколько тактов стоят эти строки внутри функции. */
const cost = (...lines: string[]): number => drain(python(`def f(a):\n${lines.map((l) => '    ' + l).join('\n')}`), [10, 20, 30, 40, 50]).ticks;
const snake = (rng: () => number, n: number): number[] => Array.from({ length: n }, () => 1 + Math.floor(rng() * 99));

describe('цена', () => {
  it('Python-текст каждого готового метода стоит столько же, сколько тот же метод, написанный вручную', () => {
    const rng = makeRng(5);
    for (const hand of [...STARTER, ...Object.values(LIBRARY)]) {
      const mine = python(hand.code);
      expect(mine.name).toBe(hand.name);
      for (let k = 0; k < 60; k++) {
        const body = snake(rng, 1 + Math.floor(rng() * 30)), merge = hand.name === 'compact';
        expect(drain(mine, body, merge), hand.name + ' ' + body).toEqual(drain(hand, body, merge));
      }
    }
  });

  it('чтение 1, запись 2, остальное 1, а то, что копирует, платит за каждую клетку', () => {
    const table: [number, ...string[]][] = [
      [0, 'pass'], [0, 'return'], [1, 'x = 1'], [2, 'x = a[0]'], [2, 'a[0] = 1'], [3, 'a[0] = a[1]'], [6, 'a[0], a[1] = a[1], a[0]'],
      [2, 'x = len(a)'], [3, 'x = 1', 'x += 1'], [4, 'a[0] += 1'], [1, 'x = -1'], [2, 'x = not a'],
      [2, 'a.append(1)'], [1, 'a.pop()'], [13, 'a.pop(0)'], [17, 'a.insert(0, 1)'], [13, 'del a[0]'],
      [16, 'x = a[:]'], [7, 'x = a[1:3]'], [16, 'x = a.copy()'], [16, 'x = list(a)'], [10, 'a[:] = (1, 2, 3, 4, 5)'],
      [7, 'x = [1, 2, 3]'], [11, 'x = [0] * 4'], [21, 'x = [v for v in a]'], [10, 'for x in a:', '    pass'], [6, 'for i in range(3):', '    pass'],
      [7, 'x = 3 in (1, 2, 3)'],
    ];
    for (const [ticks, ...lines] of table) expect(cost(...lines), lines.join('; ')).toBe(ticks);
  });

  it('список, который метод вернул, записывается по две за клетку, а возврат самого a бесплатный', () => {
    expect(cost('return a')).toBe(0);
    expect(cost('return (1, 2)')).toBe(0);
    expect(cost('return a[:]')).toBe(15 + 10);
  });

  it('пример вызова под функцией ничего не стоит, а нужное снаружи работает', () => {
    const sort = 'def f(a):\n    a[0] = MAX\n';
    expect(drain(python(`MAX = 7\n${sort}arr = [3, 1, 2]\nf(arr)\nprint(arr, "%d" % 5)\nimport os\n`), [1]).ticks).toBe(1 + 2);
    expect(drain(python('N = 3\ntable = []\nfor i in range(N):\n    table.append(i)\ndef f(a):\n    a[0] = table[2]\n'), [9, 2]).body).toEqual([2, 2]);
  });
});

describe('сортировки из учебника', () => {
  const bodies = [[7], [2, 1], [1, 2], [5, 5, 5], [9, 8, 7, 6, 5, 4, 3, 2, 1], [1, 2, 3, 4, 5, 6, 7], [99, 1, 99, 1, 50]];
  const rng = makeRng(11);
  for (const n of [12, 33, 60]) bodies.push(snake(rng, n));

  for (const [name, code] of files('textbook')) {
    it(name, () => {
      const method = python(code);
      for (const body of bodies) {
        const w = new World({ food: 0, foodLife: Infinity, pull: 0, cpu: 1e8 }, 1), s = w.add('змея');
        w.place(s, 0, 0, 0, body);
        w.press(s, method);
        w.step();
        expect(w.takeEvents()).toMatchObject([{ type: 'run', end: 'done' }]);
        expect(s.body).toEqual([...body].sort((x, y) => x - y));
        expect(w.food).toEqual([]);
      }
    });
  }
});

describe('как в настоящем Python', () => {
  const expected = JSON.parse(readFileSync(new URL('expected.json', here), 'utf8')) as Record<string, string[]>;
  for (const [name, code] of files('programs')) {
    it(name, () => {
      const out: string[] = [];
      drain(python(code, (text) => out.push(text)), [5, 3, 8, 1, 9, 2]);
      expect(out.join('\n').split('\n')).toEqual(expected[name]);
    });
  }
});

describe('ошибки', () => {
  /** Строка с единицы, как её увидит игрок. */
  const fail = (code: string, body = [3, 1, 2]): [number, string] => {
    try {
      drain(python(code), body);
    } catch (e) {
      if (e instanceof MethodError) return [e.line + 1, e.message];
      throw e;
    }
    return [0, 'ошибки нет'];
  };
  const inside = (...lines: string[]): string => `def f(a):\n${lines.map((l) => '    ' + l).join('\n')}\n`;

  it.each<[string, string, number, string]>([
    ['нет двоеточия', 'def f(a)\n    pass', 1, 'в конце строки с def нужно двоеточие'],
    ['нет двоеточия у while', inside('while a', '    pass'), 2, 'в конце строки с while нужно двоеточие'],
    ['= вместо ==', inside('if a[0] = 3:', '    pass'), 2, 'сравнивают через =='],
    ['нет отступа', 'def f(a):\nx = 1', 2, 'нужна строка с отступом'],
    ['лишний отступ', inside('x = 1', '    y = 2'), 3, 'лишний отступ'],
    ['кривой отступ', 'def f(a):\n    if a:\n        x = 1\n      y = 2', 4, 'отступ не совпадает'],
    ['табы с пробелами', 'def f(a):\n    x = 1\n\ty = 2', 3, 'табы и пробелы'],
    ['скобка', inside('x = (1 + 2', 'y = 3'), 2, 'скобка ( не закрыта'],
    ['лишняя скобка', inside('x = 1 + 2)'), 2, 'лишняя скобка )'],
    ['не та скобка', inside('x = a[0)'), 2, 'скобка [ закрыта скобкой )'],
    ['кавычка', inside('x = "abc'), 2, 'не закрыта кавычкой'],
    ['i++', inside('i = 0', 'i++'), 3, 'пиши i += 1'],
    ['&&', inside('if a && a:', '    pass'), 2, 'пишут and'],
    ['!', inside('if !a:', '    pass'), 2, 'пишут not'],
    ['else if', inside('if a:', '    pass', 'else if a:', '    pass'), 4, 'elif'],
    ['else без if', inside('x = 1', 'else:', '    pass'), 3, 'else без своего if'],
    ['print без скобок', inside('print a'), 2, 'print(x)'],
    ['опечатка в слове', inside('whlie a:', '    pass'), 2, 'Может, while?'],
    ['фигурная скобка', 'def f(a) {\n    x = 1\n}', 1, 'вместо { после def ставят двоеточие'],
    ['return снаружи', 'return 1', 1, 'только внутри функции'],
    ['break снаружи', inside('break'), 2, 'только внутри цикла'],
    ['нет значения', inside('x ='), 2, 'нужно число, переменная или выражение'],
    ['присвоить вызову', inside('len(a) = 3'), 2, 'слева от ='],
    ['нет функции', 'x = 1', 1, 'нужна функция'],
    ['много аргументов', 'def g(a):\n    pass\n'.replace('g(a)', 'g(a, lo, hi)'), 1, 'def start(a): g(a, 0, len(a) - 1)'],
    ['нет имени', inside('x = 1', 'y = z'), 3, 'нет имени «z»'],
    ['русская буква', inside('x = а[0]'), 2, 'русская буква'],
    ['sorted', inside('a = sorted(a)'), 2, 'sorted отключена, пиши сам'],
    ['.sort()', inside('a.sort()'), 2, '.sort() отключён, пиши сам'],
    ['max', inside('x = 1', 'x = max(a)'), 3, 'max отключена, пиши сам'],
    ['import', inside('import random'), 2, 'библиотек в игре нет'],
    ['class', 'class A:\n    pass', 1, 'классов здесь нет'],
    ['словарь', inside('x = {}'), 2, 'словарей и множеств здесь нет'],
    ['lambda', inside('f = lambda x: x'), 2, 'lambda здесь нет'],
    ['f-строка', inside('print(f"{a}")'), 2, 'f-строк здесь нет'],
    ['нет метода', inside('a.push(1)'), 2, 'нет метода .push()'],
    ['за край', inside('x = 1', 'x = a[7]'), 3, 'IndexError: клетки 7 нет, в списке их 3'],
    ['дробный номер', inside('x = a[len(a) / 2]'), 2, 'дели через //'],
    ['дробный range', inside('for i in range(len(a) / 2):', '    pass'), 2, 'range ждёт целые числа'],
    ['ноль', inside('x = 1 // 0'), 2, 'ZeroDivisionError'],
    ['сравнить разное', inside('x = a < 3'), 2, 'TypeError'],
    ['не присвоено', inside('x += 1'), 2, 'ещё ничего не присвоено'],
    ['аргументы', 'def g(x, y):\n    pass\ndef f(a):\n    g(1)', 4, 'не хватает аргумента y'],
    ['внутри вызова', 'def g(x):\n    return x[9]\ndef f(a):\n    g(a)', 2, 'IndexError'],
    ['многострочное', inside('x = [1,', '     2,', '     a[9]]'), 4, 'IndexError'],
    ['raise', inside('raise ValueError("стоп")'), 2, 'ValueError: стоп'],
    ['merge выключен', inside('a.merge(0)'), 2, 'выключен'],
  ])('%s', (_, code, line, text) => {
    const [at, message] = fail(code);
    expect(message).toContain(text);
    expect(at, message).toBe(line);
  });

  it('в игре ошибка приходит событием со строкой и текстом, а тело остаётся в последнем верном порядке', () => {
    const w = new World({ food: 0, cpu: 1e6 }, 1), s = w.add('змея');
    w.place(s, 0, 0, 0, [1, 2, 3]);
    w.press(s, python(inside('a[0], a[2] = a[2], a[0]', 'a[0] = 999', 'x = a[50]')));
    w.step();
    const [run] = w.takeEvents();
    expect(run).toMatchObject({ type: 'run', end: 'error', line: 3, error: { message: expect.stringContaining('IndexError') } });
    expect(s.body).toEqual([3, 2, 1]);
  });

  it('любой текст либо разбирается, либо даёт ошибку со строкой', async () => {
    const all = [...files('textbook'), ...files('programs')].map(([, code]) => code);
    const junk = fc.constantFrom('', ' ', '\n', '\t', '    ', '(', ')', '[', ']', ':', ',', '=', '==', '"', "'", '#', '\\', 'if', 'def', 'for ', ' in ', 'else', 'not ', '1', '.', '..', '*', '-', 'x', 'ё', '🐍', '\0', '"""');
    await fc.assert(fc.property(fc.constantFrom(...all), fc.nat(), fc.nat(40), junk, (code, at, cut, put) => {
      const from = at % code.length, broken = code.slice(0, from) + put + code.slice(from + cut);
      try {
        python(broken);
      } catch (e) {
        if (!(e instanceof MethodError)) throw e;
        expect(e.line).toBeGreaterThanOrEqual(0);
        expect(e.line).toBeLessThan(broken.split('\n').length);
      }
    }), { numRuns: 3000 });
  });
});

describe('игру не повесить', () => {
  const steps = (code: string, max = 20_000): string => {
    const it = python(code).run(new WorkingCopy([3, 1, 2]));
    for (let k = 0; k < max; k++) {
      const r = it.next();
      if (r.done) return 'кончился';
      expect(r.value[0]).toBeGreaterThan(0);
    }
    return 'идёт';
  };

  it.each([
    'while True: pass', 'while 1:\n        while 0: pass', 'while True:\n        continue', 'while True:\n        try:\n            x = y_\n        except: pass\n        y_ = 1; del y_',
    'while True:\n        for i in []: pass', 'while True:\n        try: continue\n        finally: pass',
  ])('вечный цикл платит тактами: %s', (line) => expect(steps(`def f(a):\n    ${line}`)).toBe('идёт'));

  it('пустой круг стоит такт, а не пустой лишнего не платит', () => {
    const it2 = python('def f(a):\n    while True: pass').run(new WorkingCopy([1]));
    expect([it2.next().value, it2.next().value]).toEqual([[1, 1], [1, 1]]);
    expect(cost('i = 3', 'while i:', '    i -= 1')).toBe(1 + 3 * 2);
    expect(cost('while True:', '    while False: pass', '    break')).toBe(0);
  });

  it.each([
    ['бесконечная рекурсия', 'def f(a):\n    f(a)', 'RecursionError'],
    ['огромный список', 'def f(a):\n    x = [0] * 10 ** 9', 'MemoryError'],
    ['список растёт вдвое', 'def f(a):\n    x = [0]\n    while True: x = x + x', 'MemoryError'],
    ['строка растёт вдвое', 'def f(a):\n    x = "ab"\n    while True: x += x', 'MemoryError'],
    ['тело растёт', 'def f(a):\n    while True: a.append(1)', 'MemoryError'],
    ['огромный range', 'def f(a):\n    x = list(range(10 ** 12))', 'MemoryError'],
    ['огромные числа', 'def f(a):\n    x = 3\n    while True: x = x * x', 'OverflowError'],
    ['список внутри себя', 'def f(a):\n    x = []\n    x.append(x)\n    print(x == [x], x)', 'RecursionError'],
  ])('%s', (_, code, text) => expect(() => steps(code)).toThrow(text));

  it('глубокие скобки и блоки не роняют разбор', () => {
    for (const code of ['x = ' + '('.repeat(5000) + '1' + ')'.repeat(5000), 'x = ' + 'not '.repeat(5000) + '1', 'x = ' + '-'.repeat(5000) + 'a', 'x = 1' + ' + 1'.repeat(20000), 'x = a' + '[0]'.repeat(20000)]) {
      expect(() => python(`def f(a):\n    ${code}`)).toThrow(MethodError);
    }
  });
});

describe('укус посреди метода', () => {
  const bitten = (code: string, at: number, body = [5, 3, 8, 1, 9, 2], left = [5, 3]): { copy: WorkingCopy; out: string[]; end: string } => {
    const copy = new WorkingCopy(body), out: string[] = [], it = python(code, (t) => out.push(t)).run(copy);
    let r = it.next();
    for (let k = 0; k < at && !r.done; k++) r = it.next();
    if (r.done) return { copy, out, end: 'успел' };
    copy.reset(left);
    try {
      r = it.throw!(new ConcurrentModificationException());
      while (!r.done) r = it.next();
      return { copy, out, end: 'поймал' };
    } catch (e) {
      return { copy, out, end: e instanceof ConcurrentModificationException ? 'упал' : String(e) };
    }
  };

  it('без try метод падает тем же исключением, что бросило ядро', () => {
    for (const [name, code] of files('textbook')) for (const at of [0, 1, 7, 30]) expect(bitten(code, at).end, name).toMatch(/^(упал|успел)$/);
  });

  it('try ловит его, и в a снова настоящее тело', () => {
    const code = 'def f(a):\n    try:\n        while True: a[0], a[1] = a[1], a[0]\n    except ConcurrentModificationException as e:\n        print(len(a), a[0])\n        a[0], a[1] = a[1], a[0]\n';
    for (const at of [0, 1, 2, 3, 4, 5]) {
      const { copy, out, end } = bitten(code, at);
      expect([end, out, copy.values]).toEqual(['поймал', ['2 5'], [3, 5]]);
    }
  });

  it('его ловит и Exception, но не чужое имя', () => {
    const code = (name: string): string => `def f(a):\n    try:\n        while True: pass\n    except ${name}:\n        pass`;
    expect(bitten(code('Exception'), 3).end).toBe('поймал');
    expect(bitten(code('IndexError'), 3).end).toBe('упал');
  });

  it('в какой бы миг ни укусили, клетки не теряются и не появляются', async () => {
    const all = files('textbook');
    await fc.assert(fc.property(fc.constantFrom(...all), fc.array(fc.integer({ min: 1, max: 99 }), { minLength: 2, maxLength: 14 }), fc.integer({ min: 1, max: 60 }), ([, code], body, when) => {
      const w = new World({ food: 0, foodLife: Infinity, pull: 0, cpu: 200 }, 1), s = w.add('змея'), bite = Math.floor(body.length / 2);
      w.place(s, 0, 0, 0, [...body]);
      const method = python(code), sum = (l: number[]): number => l.reduce((x, y) => x + y, 0);
      w.press(s, method);
      const enemy = w.add('враг');
      for (let k = 0; k < when; k++) w.step();
      if (s.body.length > bite) w.place(enemy, s.px[bite], s.py[bite] + 45, -Math.PI / 2, [99]);
      for (let k = 0; k < 200; k++) w.step();
      const lying = sum(w.food.map((f) => f.v)) + w.snakes.reduce((n, x) => n + (x.alive ? x.sum + sum(x.pending) : 0), 0);
      expect(lying + w.burned).toBe(w.came);
      for (const e of w.takeEvents()) if (e.type === 'run') expect(['done', 'crash']).toContain(e.end);
    }), { numRuns: 200 });
  });
});

describe('код щита', () => {
  const body = [50, 20, 30, 40, 10, 60], foes = [[45, 2, 4, 120], [20, 5, -1, 60]] as const;
  const ask = (code: string): { at: number | null; ticks: number } => {
    const it = keeper(code).run(body, foes);
    for (let ticks = 0; ;) {
      const r = it.next();
      if (r.done) return { at: r.value, ticks };
      ticks += r.value[0];
    }
  };

  it('получает тело и чужие головы, возвращает номер клетки и платит как обычно', () => {
    expect(ask('def keep(a, foes):\n    return 3')).toEqual({ at: 3, ticks: 0 });
    expect(ask('def keep(a, foes):\n    return foes[1][1]')).toEqual({ at: 5, ticks: 2 });
    expect(ask('def keep(a, foes):\n    return len(a) - len(foes)')).toEqual({ at: 4, ticks: 3 });
    expect(ask('def keep(a, foes):\n    for head, near, aim, dist in foes:\n        if aim < 0:\n            return near').at).toBe(5);
    expect(ask('def keep(a, foes):\n    pass').at).toBe(null);
  });

  it('коды ботов: ближняя голова, её курс и поправка на движение', () => {
    const far = (k: KeeperName, head: readonly (readonly [number, number, number, number])[]): number | null => {
      const it = KEEPERS[k].run(body, head);
      for (let r = it.next(); ; r = it.next()) if (r.done) return r.value;
    };
    const names = Object.keys(KEEPERS) as KeeperName[];
    expect(names.map((k) => far(k, foes))).toEqual([5, 5, 5]); // ближняя ползёт мимо
    expect(names.map((k) => far(k, foes.slice(0, 1)))).toEqual([2, 4, 8]);
    for (const k of names) expect(KEEPERS[k].name).toBe(k);
  });

  it('не то вернул, нет функции или не те аргументы: сказано, что не так', () => {
    expect(() => ask('def keep(a, foes):\n    x = 1\n    return [x]')).toThrow('щит ждёт номер клетки, а keep вернула список');
    expect(() => ask('def keep(a, foes):\n    return 5 / 2')).toThrow('дробное число');
    expect(() => ask('def keep(a, foes):\n    return foes[7]')).toThrow('IndexError');
    for (const bad of ['', 'def keep(a):\n    return 1', 'def keep(a, b, c):\n    return 1']) expect(() => keeper(bad)).toThrow('def keep(a, foes)');
    expect(() => python('def keep(a, foes):\n    return 1')).toThrow('кнопка передаёт один аргумент');
  });

  it('тело не меняет, что бы ни написал', () => {
    const mine = body.slice();
    const it = keeper('def keep(a, foes):\n    a[0], a[1] = a[1], a[0]\n    a.pop()\n    return 1').run(mine, foes);
    while (!it.next().done);
    expect(mine).toEqual(body);
  });
});
