import { DT, World, makeRng, sumOf, type Rules, type Snake } from '@slice/core';
import { buttonsOf, drive } from './brain.ts';
import { KEEPERS } from './keepers.ts';
import type { Tactic } from './tactics.ts';

export interface MatchSetup {
  rules: Partial<Rules>;
  seed: number;
  seconds: number;
  /** Кто играет, по одному боту на место. */
  seats: Tactic[];
}

export interface Life {
  seat: number;
  /** Сколько прожила змея и сколько из этого была первой, в секундах. */
  life: number;
  led: number;
  /** false, если дожила до конца замера. */
  died: boolean;
  /** Сумма в возрасте GROWTH_AT, пока жива. */
  weights: number[];
}

export interface MatchResult {
  /** Место, у которого в конце больше очков. */
  winner: number;
  points: number[];
  lengths: number[];
  /** Какая клетка у каждого места в среднем была в голове. */
  heads: number[];
  lives: Life[];
  deaths: Record<string, number>;
  runs: Record<string, number>;
  bites: number;
  /** Сколько ударов в бок отбил щит, в bites их нет. */
  blocks: number;
  /** Доля времени на рывке, сколько суммы на нём сгорело и сколько укусов и убийств сделано прямо на рывке. */
  dash: { time: number; burned: number; bites: number; kills: number };
  /** Сколько змей прошло события, сколько на них умерло и сколько суммы роздано в награду. */
  trials: { passed: number; died: number; prize: number };
  /** Средняя сумма живой змеи на отметках GROWTH_AT. */
  growth: number[];
}

/** На каких секундах боя и жизни смотрим, сколько весит змея. */
export const GROWTH_AT = [10, 30, 60, 120, 180, 240, 300];

export function runMatch({ rules, seed, seconds, seats }: MatchSetup): MatchResult {
  const world = new World(rules, seed, seats.length);
  const rng = makeRng(seed ^ 0x5bd1e995);
  const seatOf = new Map<Snake, number>();
  const led = new Float64Array(seats.length), headSum = new Float64Array(seats.length), headCount = new Float64Array(seats.length);
  seats.forEach((t, i) => seatOf.set(world.add(String(i), buttonsOf(t)), i));
  const out: MatchResult = { winner: -1, points: [], lengths: [], heads: [], lives: [], deaths: {}, runs: {}, bites: 0, blocks: 0, dash: { time: 0, burned: 0, bites: 0, kills: 0 }, trials: { passed: 0, died: 0, prize: 0 }, growth: [] };
  const weights: number[][] = seats.map(() => []);
  const count = (o: Record<string, number>, k: string): void => { o[k] = (o[k] ?? 0) + 1; };

  let alive = 0;

  for (const s of world.snakes) {
    s.keeper = KEEPERS[seats[seatOf.get(s)!].keep];
    world.spawn(s);
  }
  const total = Math.round(seconds / DT);
  for (let k = 0; k < total; k++) {
    for (const s of world.snakes) drive(world, s, seats[seatOf.get(s)!], rng);
    world.step();
    for (const s of world.snakes) if (s.alive) {
      alive++;
      if (s.dashing) out.dash.time++;
    }
    for (const e of world.takeEvents()) {
      if (e.type === 'bite') {
        out.bites++;
        if (e.by.dashing) out.dash.bites++;
      } else if (e.type === 'block') out.blocks++;
      else if (e.type === 'burn') out.dash.burned += e.v;
      else if (e.type === 'judged') {
        out.trials.passed += e.passed;
        out.trials.died += e.died;
      } else if (e.type === 'prize') out.trials.prize += sumOf(e.cells);
      else if (e.type === 'run') count(out.runs, e.method.name + ':' + e.end);
      else if (e.type === 'death') {
        const seat = seatOf.get(e.snake)!;
        count(out.deaths, e.death.why);
        if (e.death.why === 'head' && e.death.by.dashing) out.dash.kills++;
        out.lives.push({ seat, life: e.life, led: led[seat], died: true, weights: weights[seat] });
        led[seat] = 0;
        weights[seat] = [];
      }
    }
    if (k % 15 === 0) {
      const top = world.ranking()[0];
      if (top) led[seatOf.get(top)!] += 15 * DT;
      for (const s of world.snakes) if (s.alive) {
        headSum[seatOf.get(s)!] += s.body[0];
        headCount[seatOf.get(s)!]++;
      }
    }
    for (const s of world.snakes) {
      const known = weights[seatOf.get(s)!];
      if (s.alive && world.time - s.bornAt >= GROWTH_AT[known.length] - DT / 2) known.push(s.sum);
    }
    if (GROWTH_AT.some((t) => k + 1 === Math.round(t / DT))) {
      const live = world.snakes.filter((s) => s.alive);
      out.growth.push(live.reduce((n, s) => n + s.sum, 0) / Math.max(1, live.length));
    }
  }
  for (const s of world.snakes) {
    const seat = seatOf.get(s)!;
    if (s.alive) out.lives.push({ seat, life: world.time - s.bornAt, led: led[seat], died: false, weights: weights[seat] });
    out.points[seat] = s.alive ? world.points(s) : 0;
    out.lengths[seat] = s.alive ? s.body.length : 0;
    out.heads[seat] = headSum[seat] / Math.max(1, headCount[seat]);
  }
  out.dash.time /= Math.max(1, alive);
  const first = world.ranking()[0];
  if (first) out.winner = seatOf.get(first)!;
  return out;
}
