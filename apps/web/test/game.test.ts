import { describe, expect, it } from 'vitest';
import { DT, RULES, STARTER, sumOf, type Input } from '@slice/core';
import { TACTIC_NAMES } from '@slice/bots';
import { Game, pathAhead, ticksOf } from '../src/game.ts';
import { cells, deathText, seconds } from '../src/text.ts';

const still: Input = { dir: 0, button: 0 };

/** Игрок один на пустом поле, голова в середине, ползёт вправо. */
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
  it('на поле игрок и семь ботов, есть каждая тактика, имена разные', () => {
    for (let seed = 1; seed < 20; seed++) {
      const { world, me } = new Game(seed), names = world.snakes.map((s) => s.name);
      expect(names.length).toBe(8);
      expect(new Set(names).size).toBe(8);
      expect(names).toEqual(expect.arrayContaining(TACTIC_NAMES));
      expect(world.snakes.filter((s) => s.alive).length).toBe(7);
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
      for (let k = 0; k < 900; k++) g.step({ dir: k / 40, button: k % 200 === 0 ? 2 : 0 });
      return g.world.snakes.map((s) => [s.x, s.y, ...s.body]);
    };
    expect(play()).toEqual(play());
  });

  it('после смерти виден итог, а новая жизнь начинается с нуля на том же поле', () => {
    const g = alone([20, 5, 5]);
    for (let k = 0; k < 300 && !g.over; k++) g.step(still);
    expect(g.over).toMatchObject({ death: { why: 'edge' }, sum: 30, best: 30, bites: 0, kills: 0 });
    expect(g.over!.life).toBeGreaterThan(3);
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

describe('надписи', () => {
  it('числа склоняются', () => {
    expect([1, 2, 5, 11, 12, 21, 104, 111].map(cells)).toEqual(
      ['1 клетка', '2 клетки', '5 клеток', '11 клеток', '12 клеток', '21 клетка', '104 клетки', '111 клеток']);
    expect([seconds(0.04), seconds(3.26), seconds(42.4)]).toEqual(['0,0 с', '3,3 с', '42 с']);
  });

  it('смерть объясняет, кто и чем убил', () => {
    const by = alone([40, 2]).me;
    expect(deathText({ why: 'side', by, mine: 11, its: 12 })).toContain('клетку 12 (ты), а голова у тебя была 11');
    expect(deathText({ why: 'head', by, mine: 40, its: 40 })).toContain('Головы равны');
    expect(deathText({ why: 'edge' })).toContain('край');
    expect(sumOf(by.body)).toBe(42);
  });
});
