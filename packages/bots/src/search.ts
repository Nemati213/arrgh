import type { Rng, Rules } from '@slice/core';
import type { MatchSetup } from './match.ts';
import { LIBRARY, type MethodName } from './methods.ts';
import type { Pool } from './pool.ts';
import { TACTICS, TACTIC_NAMES, type Character, type Tactic, type TacticName } from './tactics.ts';

/** Границы, в которых взломщик крутит каждое число тактики. */
const RANGE: Record<{ [K in keyof Tactic]: Tactic[K] extends number ? K : never }[keyof Tactic], [number, number]> = {
  food: [0, 4], taste: [0, 1.5], minFood: [0, 60], bite: [0, 4], from: [0, 0.9], thrift: [0, 4], duel: [0, 3],
  fear: [0, 400], care: [0, 30], escape: [0, 400], chase: [0, 600], treat: [0, 120], maxLength: [10, 120], dropBelow: [0, 50],
};
const NUMBERS = Object.keys(RANGE) as (keyof typeof RANGE)[];
const SITUATIONS = ['hunt', 'calm', 'flee'] as const;

function randomMethod(rng: Rng, merge: boolean): MethodName | null {
  const names = (Object.keys(LIBRARY) as MethodName[]).filter((n) => merge || n !== 'compact');
  return names[Math.floor(rng() * (names.length + 1))] ?? null;
}

export function randomTactic(rng: Rng, merge: boolean): Tactic {
  const t = {} as Tactic;
  for (const k of NUMBERS) t[k] = RANGE[k][0] + rng() * (RANGE[k][1] - RANGE[k][0]);
  for (const k of SITUATIONS) t[k] = randomMethod(rng, merge);
  // половине хвост не сбрасываем вовсе, иначе случай почти всегда портит змею
  if (rng() < 0.5) t.maxLength = 999;
  if (rng() < 0.5) t.dropBelow = 0;
  t.keep = 'near';
  return t;
}

/** Немного изменённая тактика: пара чисел сдвинута, иногда сменён метод. */
export function mutate(t: Tactic, rng: Rng, merge: boolean): Tactic {
  const out = { ...t };
  for (let n = 1 + Math.floor(rng() * 3); n > 0; n--) {
    const k = NUMBERS[Math.floor(rng() * NUMBERS.length)], [lo, hi] = RANGE[k];
    out[k] = Math.min(hi, Math.max(lo, Math.min(out[k], hi) + (rng() - 0.5) * 0.6 * (hi - lo)));
  }
  if (rng() < 0.4) out[SITUATIONS[Math.floor(rng() * SITUATIONS.length)]] = randomMethod(rng, merge);
  if (rng() < 0.15) out.maxLength = 999;
  if (rng() < 0.15) out.dropBelow = 0;
  return out;
}

/** Вернуть тактику в границы её характера. */
export function inCharacter(t: Tactic, character: Character): Tactic {
  const out: Record<string, unknown> = { ...t };
  for (const [key, limit] of Object.entries(character)) {
    const now = out[key];
    if (typeof now === 'number') out[key] = Math.min(limit[1] as number, Math.max(limit[0] as number, now));
    else if (!(limit as unknown[]).includes(now)) out[key] = limit[0];
  }
  return out as unknown as Tactic;
}

export interface Score {
  tactic: Tactic;
  /** Доля боёв, где кончил первым. При равной силе на восьмерых вышло бы 12,5%. */
  first: number;
  /** Средняя доля от очков первого: шумит меньше, чем победы, по ней отбираем. */
  strength: number;
  /** Средняя клетка в голове. */
  head: number;
}

/** Каждый кандидат играет один против семерых из field. Бои у всех кандидатов одинаковые. */
export async function evaluate(
  pool: Pool, tactics: Tactic[], matches: number, seed: number, rules: Partial<Rules>, field: Record<TacticName, Tactic> = TACTICS,
): Promise<Score[]> {
  const setups: MatchSetup[] = [];
  for (const t of tactics) for (let m = 0; m < matches; m++) {
    const seats: Tactic[] = Array.from({ length: 8 }, (_, i) => field[TACTIC_NAMES[(i + m * 3) % TACTIC_NAMES.length]]);
    seats[m % 8] = t;
    setups.push({ rules, seed: seed + m, seconds: 300, seats });
  }
  const results = await pool.run(setups);
  return tactics.map((tactic, i) => {
    let first = 0, strength = 0, head = 0;
    for (let m = 0; m < matches; m++) {
      const r = results[i * matches + m];
      if (r.winner === m % 8) first++;
      strength += r.points[m % 8] / Math.max(1, ...r.points);
      head += r.heads[m % 8];
    }
    return { tactic, first: first / matches, strength: strength / matches, head: head / matches };
  });
}

export const byStrength = (a: Score, b: Score): number => b.strength + b.first - a.strength - a.first;
