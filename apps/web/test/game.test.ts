import { describe, expect, it } from 'vitest';
import { DT, RULES, STARTER, makeTask, sumOf, ticksOf, type Input } from '@slice/core';
import { KEEPERS, TACTIC_NAMES } from '@slice/bots';
import { keeper, python } from '@slice/lang';
import { Game, SEATS, beyond, pathAhead, rulesFrom } from '../src/game.ts';
import { KEEPER, METHODS } from '../src/methods.ts';
import { big, cells, clock, deathText, score, seconds } from '../src/text.ts';
import { timeText, verdict } from '../src/trial.ts';

const still: Input = { dir: 0, button: 0 };

/** Игрок один на пустом поле, ползёт вправо. */
function alone(body: number[], rules = {}): Game {
  const g = new Game(1, { food: 0, foodLife: Infinity, ...rules });
  for (const s of g.world.snakes) {
    s.alive = false;
    s.diedAt = Infinity; // бот больше не оживёт
  }
  g.world.place(g.me, 0, 0, 0, body);
  return g;
}

describe('бой', () => {
  it('на поле игрок и 59 ботов, есть каждая тактика, имена разные', () => {
    for (let seed = 1; seed < 20; seed++) {
      const { world, me } = new Game(seed), names = world.snakes.map((s) => s.name);
      expect(names.length).toBe(SEATS);
      expect(new Set(names).size).toBe(SEATS);
      expect(names).toEqual(expect.arrayContaining(TACTIC_NAMES));
      expect(world.snakes.filter((s) => s.alive).length).toBe(SEATS - 1);
      expect(me.alive).toBe(false);
    }
  });

  it('все начинают с одинаковой суммой', () => {
    const g = new Game(3);
    g.join();
    for (const s of g.world.snakes) expect(s.sum).toBe(RULES.startSum);
  });

  it('одно зерно и те же нажатия дают один и тот же бой', () => {
    const play = (): number[][] => {
      const g = new Game(7);
      g.join();
      for (let k = 0; k < 300; k++) g.step({ dir: k / 40, button: k % 90 === 0 ? 2 : 0 });
      return g.world.snakes.map((s) => [s.x, s.y, ...s.body]);
    };
    expect(play()).toEqual(play());
  });

  it('после смерти виден итог, а новая жизнь начинается с нуля на том же поле', () => {
    const g = alone([20, 5, 5]);
    g.world.place(g.world.add('чужак'), 300, -150, -Math.PI / 2, Array(12).fill(90));
    for (let k = 0; k < 300 && !g.over; k++) g.step(still);
    expect(g.over).toMatchObject({ death: { why: 'side', mine: 20, its: 90 }, points: 31, best: 31, bites: 0, kills: 0 });
    expect(g.over!.life).toBeGreaterThan(2);
    const { tick } = g.world;
    g.join();
    expect(g.me.alive).toBe(true);
    expect(g.over).toBe(null);
    expect(g.world.tick).toBe(tick);
  });

  it('укус и убийство засчитываются игроку', () => {
    const g = alone([90, 1]), prey = g.world.add('чужак'); // не бот: ползёт прямо
    g.world.place(prey, 200, 0, Math.PI, [30, 5]);
    for (let k = 0; k < 60 && prey.alive; k++) g.step(still);
    expect([g.kills, g.bites]).toEqual([1, 0]);
    g.world.place(prey, g.me.x + 100, -60, -Math.PI / 2, [30, 5, 5, 5, 5, 5, 5, 5]);
    for (let k = 0; k < 60 && !g.bites; k++) g.step(still);
    expect(g.bites).toBe(1);
    expect(g.me.alive).toBe(true);
  });
});

describe('методы на кнопках', () => {
  it('подглядывание не меняет ни результат, ни цену', () => {
    const body = [12, 40, 7, 40, 99, 1, 23, 8];
    STARTER.forEach((m, i) => {
      const g = alone(body);
      g.world.press(g.me, g.me.buttons[i]);
      const spied = g.me.run!;
      while (g.me.run === spied) g.step(still);
      const plain = alone(body);
      plain.world.press(plain.me, m);
      while (plain.me.run) plain.world.step();
      expect(g.me.body).toEqual(plain.me.body);
      expect(g.lastRun).toMatchObject({ end: 'done', ticks: ticksOf(m, body) });
    });
  });

  it('кнопки выполняют Python-текст, а вечный метод подсказку на кнопке не вешает', () => {
    expect(METHODS.map((m) => [m.name, m.code])).toEqual(STARTER.map((m) => [m.name, m.code]));
    expect(ticksOf(python('def f(a):\n    while True: pass'), [1, 2], 500)).toBe(500);
    expect(ticksOf(python('def f(a):\n    x = a[9]'), [1, 2])).toBe(1);
  });

  it('ошибка в методе доходит до игрока текстом и строкой', () => {
    const g = alone([5, 9, 3]);
    g.world.press(g.me, python('def f(a):\n    x = 1\n    y = a[9]'));
    for (let k = 0; k < 10; k++) g.step(still);
    expect(g.lastRun).toMatchObject({ end: 'error', line: 2, error: { message: expect.stringContaining('IndexError') } });
    expect(g.me.body).toEqual([5, 9, 3]);
  });

  it('видны все строки цикла и обе сравниваемые клетки', () => {
    const g = alone([50, 40, 30, 20, 10]), lit = new Set<number>();
    g.step({ dir: 0, button: 1 });
    while (g.me.run) {
      for (const id of g.glow.keys()) lit.add(id);
      g.step(still);
    }
    for (const id of g.glow.keys()) lit.add(id);
    expect(lit).toEqual(new Set(g.me.ids));
    // строка 4 (best = i) не выполнялась: первая клетка и так крупнейшая
    expect([0, 1, 2, 3, 4, 5].filter((i) => g.lines[i] !== undefined)).toEqual([1, 2, 3, 5]);
  });

  it('свечение гаснет, когда метод закончился или прерван', () => {
    const g = alone([10, 20, 30, 40, 50, 60]);
    g.step({ dir: 0, button: 2 });
    g.step(still);
    expect(g.glow.size).toBeGreaterThan(0);
    g.step({ dir: 0, button: 2 });
    expect(g.lastRun!.end).toBe('stopped');
    for (let k = 0; k < 12; k++) g.step(still);
    expect(g.glow.size).toBe(0);
  });

  it('чужой укус роняет метод игрока, и это видно', () => {
    const g = alone([50, 4, 30, 20, 10, 5, 6, 7]), enemy = g.world.add('чужак');
    g.step({ dir: 0, button: 2 });
    g.world.place(enemy, g.me.px[4] + 20, 60, -Math.PI / 2, [90, 1]);
    for (let k = 0; k < 40 && g.me.body.length === 8; k++) g.step(still);
    expect(g.lastRun).toMatchObject({ end: 'crash', method: { name: 'insertion' } });
    expect(g.me.alive).toBe(true);
  });
});

describe('стрелки', () => {
  const window = { w: 1400, h: 800 };
  const look = (x: number, y: number, dir: number, body: number[]): ReturnType<typeof beyond> => {
    const g = alone([50, 5]);
    g.world.place(g.world.add('чужак'), x, y, dir, body);
    return beyond(g.world, g.me, window, 1500);
  };

  it('показывают тех, кто за экраном, и молчат о тех, кто на нём или совсем далеко', () => {
    expect(look(300, 100, 0, [9])).toEqual([]);
    expect(look(900, 0, 0, [9])).toMatchObject([{ x: 900, y: 0, far: 900 }]);
    expect(look(0, 500, 0, [9]).length).toBe(1);
    expect(look(1200, 1200, 0, [9])).toEqual([]);
  });

  it('видят через шов и знают, кто сильнее и кто ползёт на тебя', () => {
    const { side } = alone([5]).world;
    expect(look(side - 900, 0, 0, [70, 1])[0]).toMatchObject({ order: -20, coming: true });
    expect(look(side - 900, 0, 0, [70, 1])[0].x).toBeCloseTo(-900);
    expect(look(-900, 0, Math.PI, [20, 1])[0]).toMatchObject({ order: 30, coming: false });
  });

  it('ближние идут первыми, мёртвых нет', () => {
    const g = alone([50, 5]);
    for (const x of [1300, 800, 1000]) g.world.place(g.world.add(String(x)), x, 0, 0, [9]);
    g.world.snakes.at(-1)!.alive = false;
    expect(beyond(g.world, g.me, window, 1500).map((b) => b.snake.name)).toEqual(['800', '1300']);
  });
});

describe('дуга поворота', () => {
  it('совпадает с тем, как змея поползёт на самом деле', () => {
    for (const head of [3, 60, 99]) {
      const g = alone([head, 1]), path = pathAhead(g.me, 2.5, g.world.rules, 1);
      expect(path.length).toBe(Math.round(1 / DT));
      for (const p of path) {
        g.step({ dir: 2.5, button: 0 });
        expect(g.me.x).toBeCloseTo(p.x, 9);
        expect(g.me.y).toBeCloseTo(p.y, 9);
      }
    }
  });
});

describe('правила из адреса', () => {
  it('меняют только то, что есть в правилах и похоже на число', () => {
    const ask = (q: string): unknown => rulesFrom(new URLSearchParams(q));
    expect(ask('?dash=4&speed=120.5&seed=5')).toEqual({ dash: 4, speed: 120.5 });
    expect(ask('?dash=быстро&speed=-3&cpu=0&merge=1&space=Infinity&toString=2')).toEqual({});
    expect(new Game(1, { dash: 4 }).world.rules).toEqual({ ...RULES, dash: 4 });
  });
});

describe('проба щита', () => {
  const shielded = (g: Game): number => g.world.snakes.filter((s) => s.body.some((_, i) => g.world.covered(s, i))).length;

  it('включается только через адрес, тогда щит есть у всех', () => {
    const play = (rules: Partial<typeof RULES>): Game => {
      const g = new Game(5, rules);
      g.join();
      for (let k = 0; k < 90; k++) g.step(still);
      return g;
    };
    const plain = play(rulesFrom(new URLSearchParams(''))), trial = play(rulesFrom(new URLSearchParams('?shield=5')));
    expect([plain.world.rules.shield, shielded(plain)]).toEqual([0, 0]);
    expect(plain.world.snakes.every((s) => !s.pass && !s.lastPass)).toBe(true);
    expect(shielded(trial)).toBe(trial.world.snakes.filter((s) => s.alive).length);
    expect(trial.world.snakes.some((s) => s.lastPass)).toBe(true);
  });

  it('у игрока его код, у ботов свои, и все три встречаются', () => {
    const g = new Game(5, { shield: 5 }), [me, ...bots] = g.world.snakes;
    expect(me.keeper).toBe(KEEPER);
    expect(new Set(bots.map((s) => s.keeper))).toEqual(new Set(Object.values(KEEPERS)));
  });

  it('новый код щита работает сразу, а тот же самый ничего не сбрасывает', () => {
    const g = alone([50, ...Array<number>(12).fill(20)], { shield: 5 }), at = (n: number) => keeper(`def keep(a, foes):\n    return ${n}`);
    g.world.place(g.world.add('чужак'), -150, 200, 0, [45, 1]);
    g.equip(g.methods, at(3));
    for (let k = 0; k < 30; k++) g.step(still);
    expect(g.me.shieldAt).toBe(3);
    const { pass } = g.me;
    g.equip(g.methods, g.me.keeper);
    expect(g.me.pass).toBe(pass);
    g.equip(g.methods, at(2));
    for (let k = 0; k < 30; k++) g.step(still);
    expect(g.me.shieldAt).toBe(2);
  });
});

describe('рывок', () => {
  it('дуга на рывке длиннее, и змея ползёт ровно по ней', () => {
    for (const head of [3, 99]) {
      const g = alone([head, 99, 99]), dash = { dir: 2.5, button: 0, dash: true };
      const calm = pathAhead(g.me, 2.5, g.world.rules, 0.5).at(-1)!;
      g.step(dash);
      const start = { x: g.me.x, y: g.me.y }, path = pathAhead(g.me, 2.5, g.world.rules, 1);
      expect(Math.hypot(path[14].x - start.x, path[14].y - start.y)).toBeGreaterThan(1.5 * Math.hypot(calm.x, calm.y));
      for (const p of path) {
        g.step(dash);
        expect(g.me.x).toBeCloseTo(p.x, 9);
        expect(g.me.y).toBeCloseTo(p.y, 9);
      }
    }
  });

  it('обрывает метод игрока, и панель кода это знает', () => {
    const g = alone([5, 9, 3, 7, 40]);
    g.step({ dir: 0, button: 2 });
    expect(g.me.run).not.toBe(null);
    const events = g.step({ dir: 0, button: 0, dash: true });
    expect(events.map((e) => e.type)).toEqual(['burn', 'run']);
    expect(g.lastRun).toMatchObject({ end: 'crash', method: { name: 'insertion' } });
    expect(g.me.body).toEqual([5, 9, 3, 7]);
  });
});

describe('событие', () => {
  it('не набрал порог, и это видно на экране смерти', () => {
    const g = alone([50, 40, 30, 20, 10], { trialRest: 0.5, trialTime: 1, trialRun: 0.2 });
    for (let k = 0; k < 60 && !g.over; k++) {
      if (g.world.trial.task) g.world.trial.task = makeTask('up');
      g.step(still);
    }
    expect(g.over).toMatchObject({ death: { why: 'trial', score: 0 }, points: 158, kills: 0 });
    expect(deathText(g.over!.death)).toBe('Ты не прошёл событие «По возрастанию»: оценка 0%, а надо 90%.');
  });

  it('прошёл, и награда видна в событиях, а очки выросли', () => {
    const g = alone([10, 20, 30, 40, 50], { trialRest: 0.5, trialTime: 1, trialRun: 0.2, prize: 1 }), before = g.world.points(g.me);
    const seen: string[] = [];
    for (let k = 0; k < 50; k++) {
      if (g.world.trial.task) g.world.trial.task = makeTask('up');
      seen.push(...g.step(still).filter((e) => e.type === 'prize' && e.snake === g.me).map((e) => e.type));
    }
    expect(seen).toEqual(['prize']);
    expect(g.world.points(g.me)).toBeGreaterThan(2 * before);
    expect(g.best).toBe(g.world.points(g.me));
  });

  it('часы показывают сначала время на код, потом до суда', () => {
    const g = alone([10, 20, 30, 40, 50]), { world } = g, wait = (s: number): string => {
      for (let k = 0; k < Math.round(s / DT); k++) g.step(still);
      return timeText(world);
    };
    const { trialRest, trialTime, trialRun } = RULES;
    expect(timeText(world)).toBe('0:20');
    expect(wait(trialRest + 0.1)).toBe('на код 2:00');
    expect(wait(trialTime - trialRun)).toBe('суд через 0:30');
    expect(wait(trialRun)).toBe('0:20');
  });

  it('проверка метода говорит, хватит ли оценки', () => {
    const g = alone([5, 9]);
    expect(verdict(g.world, [1, 2, 3, 4, 5])).toEqual([]);
    g.world.trial.task = makeTask('up');
    expect(verdict(g.world, [1, 2, 3, 4, 5])[0]).toContain('оценка станет 100%, надо 90%. Пройдёшь, награда +');
    expect(verdict(g.world, [1, 2, 3, 5, 4])[0]).toContain('оценка станет 75%, надо 90%. Не хватает');
  });
});

describe('надписи', () => {
  it('время и оценка не врут в свою пользу', () => {
    expect([300, 299.2, 60, 59.01, 0.01, 0, -1].map(clock)).toEqual(['5:00', '5:00', '1:00', '1:00', '0:01', '0:00', '0:00']);
    expect([0.9, 0.899, 1, 0.29].map(score)).toEqual(['90%', '89%', '100%', '29%']);
  });

  it('числа склоняются', () => {
    expect([1, 2, 5, 11, 12, 21, 104, 111].map(cells)).toEqual(
      ['1 клетка', '2 клетки', '5 клеток', '11 клеток', '12 клеток', '21 клетка', '104 клетки', '111 клеток']);
    expect([seconds(0.04), seconds(3.26), seconds(42.4)]).toEqual(['0,0 с', '3,3 с', '42 с']);
  });

  it('большие очки читаются по тысячам', () => {
    expect([0, 999, 1000, 12345, 1234567].map((n) => big(n).replaceAll('\u00a0', ' '))).toEqual(['0', '999', '1 000', '12 345', '1 234 567']);
  });

  it('смерть объясняет, кто и чем убил', () => {
    const by = alone([40, 2]).me;
    expect(deathText({ why: 'side', by, mine: 11, its: 12 })).toContain('клетку 12 (ты), а голова у тебя была 11');
    expect(deathText({ why: 'head', by, mine: 40, its: 40 })).toContain('Головы равны');
    expect(deathText({ why: 'burn', by })).toContain('Сгорели обе');
    expect(sumOf(by.body)).toBe(42);
  });
});
