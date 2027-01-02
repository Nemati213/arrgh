import { describe, expect, it } from 'vitest';
import { WorkingCopy, World, makeRng, sumOf, type Method } from '@slice/core';
import {
  CHARACTER, KEEPERS, LIBRARY, TACTICS, TACTIC_NAMES, buttonsOf, drive, inCharacter, mixedMatches, mutate, randomTactic, runMatch, think, useful, type MethodName,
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

  it('бот видит еду и опасность через шов', () => {
    const w = new World({ food: 0, foodLife: Infinity }, 1), s = w.add('бот', buttonsOf(TACTICS.сборщик));
    w.place(s, 10, 10, Math.PI, [20, 5, 5]);
    w.putFood(-200, 10, 90);
    expect(Math.cos(think(w, s, TACTICS.сборщик, w.rng).dir)).toBeLessThan(-0.9);
    const enemy = w.add('враг');
    w.place(enemy, w.side - 150, 10, 0, [99, 99, 99]);
    expect(Math.cos(think(w, s, TACTICS.сборщик, w.rng).dir)).toBeGreaterThan(0);
  });
});

describe('мозг бота под новые правила', () => {
  it('с мелкой головой видит добычу, которую возьмёт после reload, и жмёт reload', () => {
    const t = { ...TACTICS.охотник, hunt: 'reload', calm: 'light', flee: 'light' } as const;
    const press = (body: number[]): string | undefined => {
      const w = new World({ food: 0 }, 1), s = w.add('бот', buttonsOf(t)), prey = w.add('добыча');
      w.place(prey, 100, 200, 0, [60, 30, 30, 30, 30, 30, 30, 30]);
      w.place(s, -200, 0, 0, body);
      return s.buttons[think(w, s, t, w.rng).button - 1]?.name;
    };
    expect(press([3, 80, 5])).toBe('reload');
    expect(press([3, 20, 5])).toBe(undefined);
  });
});

describe('рывок бота', () => {
  const base = { ...TACTICS.охотник, fear: 0, escape: 0, chase: 0, treat: 100, hunt: null, calm: null, flee: null, maxLength: 999, dropBelow: 0 };
  const ask = (t: Partial<typeof base>, body: number[], enemy: { x: number; dir: number; body: number[] } | null): boolean => {
    const w = new World({ food: 0 }, 1), s = w.add('бот');
    w.place(s, 0, 0, 0, body);
    if (enemy) w.place(w.add('враг'), enemy.x, 0, enemy.dir, enemy.body);
    else w.putFood(300, 0, 80);
    return think(w, s, { ...base, ...t }, w.rng).dash!;
  };

  it('удирает от сильной головы, только если та ползёт на него и близко', () => {
    const body = [20, 5, 5, 5, 5, 5];
    expect(ask({ escape: 250 }, body, { x: 200, dir: Math.PI, body: [90, 5] })).toBe(true);
    expect(ask({ escape: 250 }, body, { x: 200, dir: 0, body: [90, 5] })).toBe(false);
    expect(ask({ escape: 150 }, body, { x: 200, dir: Math.PI, body: [90, 5] })).toBe(false);
    expect(ask({ escape: 250 }, body, { x: 200, dir: Math.PI, body: [10, 5] })).toBe(false);
  });

  it('сначала спасительная кнопка, потом ноги: рывок оборвал бы метод', () => {
    const t = { ...base, escape: 250, flee: 'reload' } as const;
    const ask = (body: number[]): unknown => {
      const w = new World({ food: 0 }, 1), s = w.add('бот', buttonsOf(t));
      w.place(s, 0, 0, 0, body);
      w.place(w.add('враг'), 200, 0, Math.PI, [90, 5]);
      const { button, dash } = think(w, s, t, w.rng), first = [s.buttons[button - 1]?.name, dash];
      w.control(s, { dir: 0, button, dash });
      return [first, s.run && think(w, s, t, w.rng).dash];
    };
    expect(ask([20, 5, 80, 5])).toEqual([['reload', false], false]);
    expect(ask([20, 5, 5, 5])).toEqual([[undefined, true], null]);
  });

  it('догоняет слабую голову и бросается к крупной еде, но не последними клетками', () => {
    const body = [50, 5, 5, 5, 5, 5], weak = { x: 300, dir: 0, body: [10, 5] };
    // встретятся они дальше, чем слабый сейчас: он уползает
    expect(ask({ chase: 500 }, body, weak)).toBe(true);
    expect(ask({ chase: 400 }, body, weak)).toBe(false);
    expect(ask({ chase: 500 }, [50, 5], weak)).toBe(false);
    expect(ask({ treat: 80 }, body, null)).toBe(true);
    expect(ask({ treat: 81 }, body, null)).toBe(false);
  });
});

describe('щит у ботов', () => {
  it('бот целится туда, где чужого щита нет, а если закрыто всё, не целится вовсе', () => {
    const t = { ...TACTICS.хвостоед, from: 0, fear: 0, escape: 0, chase: 0, hunt: null };
    /** Куда бот повернёт, если щит закрыл первые shield клеток после головы. */
    const aim = (shield: number): number => {
      const w = new World({ food: 0, shield }, 1), s = w.add('бот'), prey = w.add('добыча');
      w.place(prey, 300, 250, 0, [30, ...Array<number>(14).fill(10)]);
      w.place(s, prey.px[11], 120, Math.PI / 2, [60, 5, 5]);
      w.arm(prey, KEEPERS.near);
      prey.shieldAt = (shield + 1) / 2;
      return think(w, s, t, () => 0.5).dir;
    };
    expect(aim(12)).toBeGreaterThan(aim(0) + 0.2); // ближе к хвосту
    expect(aim(14)).toBe(Math.PI / 2);
  });

  it('полный бой со щитом: сумма не берётся из воздуха, щит не сходит с тела, коды не падают', () => {
    const w = new World({ shield: 5, trialRest: 5, trialTime: 25, trialRun: 10 }, 4, 8), rng = makeRng(4);
    const tactics = Array.from({ length: 8 }, (_, i) => TACTICS[TACTIC_NAMES[i % TACTIC_NAMES.length]]);
    for (const t of tactics) {
      const s = w.add('бот', buttonsOf(t));
      w.arm(s, KEEPERS[t.keep]);
      w.spawn(s);
    }
    const count = { block: 0, bite: 0 };
    for (let k = 0; k < 30 * 90; k++) {
      w.snakes.forEach((s, i) => drive(w, s, tactics[i], rng));
      w.step();
      for (const e of w.takeEvents()) if (e.type === 'block' || e.type === 'bite') count[e.type]++;
      let all = w.food.reduce((n, f) => n + f.v, 0), fine = true;
      for (const s of w.snakes) if (s.alive) {
        all += s.sum + sumOf(s.pending);
        fine &&= s.ids.length === s.body.length && s.shieldAt >= 1 && !s.lastPass?.error;
      }
      if (!fine || all !== w.came - w.burned) expect.fail(`шаг ${k}: сумма ${all}, должно быть ${w.came - w.burned}, змеи целы: ${fine}`);
    }
    expect(count.block).toBeGreaterThan(0);
    expect(count.bite).toBeGreaterThan(0);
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
    expect(a.points[a.winner]).toBe(Math.max(...a.points));
  });

  it('командная строка понимает правила и ругается на опечатки', () => {
    expect(parseArgs(['--matches', '5', '--set', 'space=900,merge=true'], { matches: 1 })).toEqual({ options: { matches: 5 }, rules: { space: 900, merge: true } });
    expect(() => parseArgs(['--set', 'spase=900'], {})).toThrow('нет такого правила');
    expect(() => parseArgs(['--matchs', '5'], { matches: 1 })).toThrow('не знаю');
  });
});
