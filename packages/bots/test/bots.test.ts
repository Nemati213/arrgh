import { describe, expect, it } from 'vitest';
import { WorkingCopy, World, makeRng, type Method } from '@slice/core';
import {
  CHARACTER, LIBRARY, TACTICS, TACTIC_NAMES, buttonsOf, inCharacter, mixedMatches, mutate, randomTactic, runMatch, think, useful, type MethodName,
} from '../src/index.ts';
import { parseArgs } from '../src/cli.ts';

function run(m: Method, body: number[], merge = false): { body: number[]; ticks: number } {
  const copy = new WorkingCopy(body, merge), it = m.run(copy);
  let ticks = 0;
  for (let r = it.next(); !r.done; r = it.next()) ticks += r.value[0];
  return { body: copy.values, ticks };
}

describe('методы ботов', () => {
  it('делают то, что написано', () => {
    expect(run(LIBRARY.light, [9, 3, 50, 7]).body).toEqual([3, 9, 50, 7]);
    expect(run(LIBRARY.guard, [9, 50, 3, 7]).body).toEqual([9, 7, 3, 50]);
    expect(run(LIBRARY.quick, [3, 9, 50, 7, 9, 1]).body).toEqual([50, 9, 9, 7, 3, 1]);
    expect(run(LIBRARY.compact, [40, 40, 40, 5, 60], true).body).toEqual([80, 45, 60]);
  });

  it('стоят столько же, сколько тот же код на Python', () => {
    const bodies = [[5], [3, 9], [9, 3], [12, 40, 7, 40, 99, 1, 23], [50, 40, 30, 20, 10, 45], Array.from({ length: 30 }, (_, i) => i + 1)];
    expect(bodies.map((b) => run(LIBRARY.light, b).ticks)).toEqual([8, 13, 14, 40, 37, 153]);
    expect(bodies.map((b) => run(LIBRARY.quick, b).ticks)).toEqual([4, 23, 31, 151, 116, 3859]);
  });

  it('после метода повторный запуск не нужен', () => {
    const rng = makeRng(1);
    for (const name of ['reload', 'light', 'guard', 'insertion', 'quick'] as MethodName[]) for (let k = 0; k < 50; k++) {
      const body = Array.from({ length: 2 + Math.floor(rng() * 20) }, () => 1 + Math.floor(rng() * 99));
      expect(useful(name, run(LIBRARY[name], body).body), name + ' ' + body).toBe(false);
    }
  });
});

describe('тактики', () => {
  it('помещаются на четыре кнопки', () => {
    const rng = makeRng(3);
    for (const t of [...Object.values(TACTICS), ...Array.from({ length: 200 }, () => randomTactic(rng, true))]) {
      expect(buttonsOf(t).length).toBeLessThanOrEqual(4);
    }
  });

  it('сами не выходят за свой характер, и настройка их не выводит', () => {
    const rng = makeRng(4);
    for (const name of TACTIC_NAMES) {
      expect(inCharacter(TACTICS[name], CHARACTER[name]), name).toEqual(TACTICS[name]);
      for (let k = 0; k < 100; k++) {
        const t = inCharacter(mutate(TACTICS[name], rng, false), CHARACTER[name]);
        expect(inCharacter(t, CHARACTER[name])).toEqual(t);
        expect(Object.keys(t).sort()).toEqual(Object.keys(TACTICS[name]).sort());
      }
    }
    expect(Object.keys(CHARACTER)).toEqual(TACTIC_NAMES);
  });

  it('бот сворачивает от края', () => {
    const w = new World({ food: 0, arena: 800 }, 1), s = w.add('бот', buttonsOf(TACTICS.сборщик));
    w.place(s, 600, 0, 0, [20, 5, 5]);
    for (let k = 0; k < 300; k++) {
      if (k % 6 === 0) w.control(s, think(w, s, TACTICS.сборщик, w.rng));
      w.step();
    }
    expect(s.alive).toBe(true);
  });
});

describe('мозг бота под новые правила', () => {
  it('у самого края с тяжёлой головой успевает повернуть внутрь', () => {
    const w = new World({ food: 0, arena: 800 }, 1), s = w.add('бот', buttonsOf(TACTICS.сборщик));
    w.place(s, 770, 0, Math.PI / 2, [90, 5, 5]);
    for (let k = 0; k < 200; k++) {
      if (k % 6 === 0) w.control(s, think(w, s, TACTICS.сборщик, w.rng));
      w.step();
    }
    expect(s.alive).toBe(true);
  });

  it('с мелкой головой видит добычу, которую возьмёт после reload, и жмёт reload', () => {
    const t = { ...TACTICS.охотник, hunt: 'reload', calm: 'light', flee: 'light' } as const;
    const press = (body: number[]): string | undefined => {
      const w = new World({ food: 0, arena: 5000 }, 1), s = w.add('бот', buttonsOf(t)), prey = w.add('добыча');
      w.place(prey, 100, 200, 0, [60, 30, 30, 30, 30, 30, 30, 30]);
      w.place(s, -200, 0, 0, body);
      return s.buttons[think(w, s, t, w.rng).button - 1]?.name;
    };
    expect(press([3, 80, 5])).toBe('reload');
    expect(press([3, 20, 5])).toBe(undefined);
  });
});

describe('бои', () => {
  it('рассадка честная: восемь мест, у всех тактик поровну', () => {
    const { names } = mixedMatches(48, 1, 300, {});
    const seats = new Map<string, number>();
    for (const n of names) {
      expect(n.length).toBe(8);
      expect(new Set(n).size).toBe(TACTIC_NAMES.length);
      for (const x of n) seats.set(x, (seats.get(x) ?? 0) + 1);
    }
    expect([...seats.values()]).toEqual(TACTIC_NAMES.map(() => (48 * 8) / TACTIC_NAMES.length));
  });

  it('одно зерно даёт один и тот же бой, а жизни складываются во всё время', () => {
    const [setup] = mixedMatches(1, 9, 40, {}).setups;
    const a = runMatch(setup);
    expect(runMatch(setup)).toEqual(a);
    for (let seat = 0; seat < 8; seat++) {
      const life = a.lives.filter((l) => l.seat === seat).reduce((n, l) => n + l.life, 0);
      expect(life).toBeGreaterThan(20);
      expect(life).toBeLessThanOrEqual(40.1);
    }
    expect(a.sums[a.winner]).toBe(Math.max(...a.sums));
  });

  it('командная строка понимает правила и ругается на опечатки', () => {
    expect(parseArgs(['--matches', '5', '--set', 'arena=900,merge=true'], { matches: 1 })).toEqual({ options: { matches: 5 }, rules: { arena: 900, merge: true } });
    expect(() => parseArgs(['--set', 'arina=900'], {})).toThrow('нет такого правила');
    expect(() => parseArgs(['--matchs', '5'], { matches: 1 })).toThrow('не знаю');
  });
});
