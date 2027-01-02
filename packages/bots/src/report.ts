import { GROWTH_AT, type MatchResult, type MatchSetup } from './match.ts';
import { TACTICS, TACTIC_NAMES, type TacticName } from './tactics.ts';
import type { Rules } from '@slice/core';

/** Бои, обычно на восьмерых: каждая тактика хотя бы одна, лишние меняются по кругу, так что мест у всех поровну. */
export function mixedMatches(matches: number, seed: number, seconds: number, rules: Partial<Rules>, size = 8): { setups: MatchSetup[]; names: TacticName[][] } {
  const setups: MatchSetup[] = [], names: TacticName[][] = [], n = TACTIC_NAMES.length;
  for (let m = 0; m < matches; m++) {
    const seats = Array.from({ length: size }, (_, i) => TACTIC_NAMES[(i < n ? i + m : i - n + m * (size - n)) % n]);
    names.push(seats);
    setups.push({ rules, seed: seed + m, seconds, seats: seats.map((t) => TACTICS[t]) });
  }
  return { setups, names };
}

/** Отметки возраста до трёх минут. */
export const ELDER_MARKS = GROWTH_AT.filter((t) => t <= 180);

export interface Report {
  matches: number;
  /** Доля боёв, где тактика кончила первой. */
  first: Record<string, number>;
  /** Сколько в среднем живёт змея, которая хотя бы 5 секунд была первой. */
  leaderLife: number;
  /** Сколько таких лидеров умерло за замер. */
  leaderDeaths: number;
  meanLife: number;
  topPoints: number;
  topLength: number;
  deaths: Record<string, number>;
  runs: Record<string, number>;
  bites: number;
  blocks: number;
  /** Рывок за один бой, см. MatchResult. */
  dash: MatchResult['dash'];
  /** События за все бои. */
  trials: MatchResult['trials'];
  /** Средняя сумма живой змеи на отметках GROWTH_AT. */
  growth: number[];
  /**
   * Как росли змеи, прожившие три минуты: средняя сумма тех же самых змей в каждом возрасте.
   * Сравнивать всех доживших до 30 с со всеми дожившими до 180 нельзя: до 180 доживают сильные.
   */
  path: number[];
  /** Сколько таких змей. */
  elders: number;
}

// Кто дожил до конца замера, прожил бы ещё. Поэтому делим всё прожитое время на число смертей.
const lifeOf = (lives: { life: number; died: boolean }[]): number =>
  lives.reduce((n, l) => n + l.life, 0) / Math.max(1, lives.filter((l) => l.died).length);

export function report(results: MatchResult[], names: string[][]): Report {
  const first: Record<string, number> = {}, deaths: Record<string, number> = {}, runs: Record<string, number> = {};
  for (const n of names.flat()) first[n] ??= 0;
  const add = (to: Record<string, number>, from: Record<string, number>): void => {
    for (const k in from) to[k] = (to[k] ?? 0) + from[k];
  };
  results.forEach((r, i) => {
    if (r.winner >= 0) first[names[i][r.winner]] += 1 / results.length;
    add(deaths, r.deaths);
    add(runs, r.runs);
  });
  const lives = results.flatMap((r) => r.lives), leaders = lives.filter((l) => l.led >= 5);
  const elders = lives.filter((l) => l.weights.length >= ELDER_MARKS.length);
  const mean = (f: (r: MatchResult) => number): number => results.reduce((n, r) => n + f(r), 0) / results.length;
  return {
    matches: results.length, first, deaths, runs,
    leaderLife: lifeOf(leaders), leaderDeaths: leaders.filter((l) => l.died).length, meanLife: lifeOf(lives),
    topPoints: mean((r) => Math.max(...r.points)), topLength: mean((r) => r.lengths[r.winner] ?? 0), bites: mean((r) => r.bites), blocks: mean((r) => r.blocks),
    dash: { time: mean((r) => r.dash.time), burned: mean((r) => r.dash.burned), bites: mean((r) => r.dash.bites), kills: mean((r) => r.dash.kills) },
    trials: { passed: results.reduce((n, r) => n + r.trials.passed, 0), died: results.reduce((n, r) => n + r.trials.died, 0), prize: results.reduce((n, r) => n + r.trials.prize, 0) },
    growth: (results[0]?.growth ?? []).map((_, i) => mean((r) => r.growth[i])),
    path: ELDER_MARKS.map((_, i) => elders.reduce((n, l) => n + l.weights[i], 0) / Math.max(1, elders.length)), elders: elders.length,
  };
}
