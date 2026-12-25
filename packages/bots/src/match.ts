import { DT, World, makeRng, type Rules, type Snake } from '@slice/core';
import { THINK_EVERY, buttonsOf, think } from './brain.ts';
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
}

export interface MatchResult {
  /** Место, у которого в конце больше сумма. */
  winner: number;
  sums: number[];
  lengths: number[];
  lives: Life[];
  deaths: Record<string, number>;
  runs: Record<string, number>;
  bites: number;
}

/** Через сколько секунд бот начинает новую жизнь. */
const REBIRTH = 2;

export function runMatch({ rules, seed, seconds, seats }: MatchSetup): MatchResult {
  const world = new World(rules, seed);
  const rng = makeRng(seed ^ 0x5bd1e995);
  const seatOf = new Map<Snake, number>();
  const led = new Float64Array(seats.length);
  seats.forEach((t, i) => seatOf.set(world.add(String(i), buttonsOf(t)), i));
  const out: MatchResult = { winner: -1, sums: [], lengths: [], lives: [], deaths: {}, runs: {}, bites: 0 };
  const count = (o: Record<string, number>, k: string): void => { o[k] = (o[k] ?? 0) + 1; };

  for (const s of world.snakes) world.spawn(s);
  const total = Math.round(seconds / DT);
  for (let k = 0; k < total; k++) {
    for (const s of world.snakes) {
      if (!s.alive) {
        if (world.time - s.diedAt >= REBIRTH) world.spawn(s);
      } else if ((k + s.id) % THINK_EVERY === 0) world.control(s, think(world, s, seats[seatOf.get(s)!], rng));
    }
    world.step();
    for (const e of world.takeEvents()) {
      if (e.type === 'bite') out.bites++;
      else if (e.type === 'run') count(out.runs, e.method.name + ':' + e.end);
      else {
        const seat = seatOf.get(e.snake)!;
        count(out.deaths, e.death.why);
        out.lives.push({ seat, life: e.life, led: led[seat], died: true });
        led[seat] = 0;
      }
    }
    if (k % 15 === 0) {
      let top: Snake | null = null, topSum = 0;
      for (const s of world.snakes) if (s.alive && s.sum > topSum) [top, topSum] = [s, s.sum];
      if (top) led[seatOf.get(top)!] += 15 * DT;
    }
  }
  for (const s of world.snakes) {
    const seat = seatOf.get(s)!;
    if (s.alive) out.lives.push({ seat, life: world.time - s.bornAt, led: led[seat], died: false });
    out.sums[seat] = s.alive ? s.sum : 0;
    out.lengths[seat] = s.alive ? s.body.length : 0;
  }
  const first = world.ranking()[0];
  if (first) out.winner = seatOf.get(first)!;
  return out;
}
