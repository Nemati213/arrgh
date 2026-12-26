import { readFileSync } from 'node:fs';
import { makeRng } from '@slice/core';
import { parseArgs, percent } from './cli.ts';
import { Pool } from './pool.ts';
import { byStrength, evaluate, inCharacter, mutate } from './search.ts';
import { CHARACTER, TACTICS, TACTIC_NAMES, type Tactic, type TacticName } from './tactics.ts';

// Усиливает пять тактик по очереди, не меняя их характера: каждая ищет лучший ответ на остальных.
// Слабый бот ничего не говорит о балансе, поэтому перед замером правил тактики надо докрутить.
// npm run tune -- --rounds 5 [--set правило=число] [файл.json с тактиками, которые стоит примерить]
const args = process.argv.slice(2);
const extra: Tactic[] = args.length % 2 ? JSON.parse(readFileSync(args.pop()!, 'utf8')) : [];
const { options, rules } = parseArgs(args, { rounds: 5, seed: 1 });
const merge = rules.merge ?? false, rng = makeRng(options.seed * 104729), started = performance.now();
const pool = new Pool();
const field: Record<TacticName, Tactic> = { ...TACTICS };

for (let r = 1; r <= options.rounds; r++) {
  const seed = 2e6 * options.seed + r * 1000, line: string[] = [];
  const found = {} as Record<TacticName, Tactic>;
  for (const name of TACTIC_NAMES) {
    const now = field[name];
    const tries = Array.from({ length: 13 }, () => mutate(now, rng, merge));
    if (r === 1) tries.push(...extra); else tries.push(...TACTIC_NAMES.filter((n) => n !== name).map((n) => field[n]));
    const fresh = await evaluate(pool, tries.map((t) => inCharacter(t, CHARACTER[name])), 8, seed, rules, field);
    const top = fresh.sort(byStrength).slice(0, 4).map((s) => s.tactic);
    const best = (await evaluate(pool, [now, ...top], 30, seed + 500, rules, field)).sort(byStrength)[0];
    found[name] = best.tactic;
    line.push(`${name} ${percent(best.first)}${best.tactic === now ? '' : ' новая'}`);
  }
  Object.assign(field, found);
  console.log(`${((performance.now() - started) / 1000).toFixed(0).padStart(4)} с  круг ${r}: ${line.join(', ')}`);
}
await pool.close();
const round = (_: string, v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 100) / 100 : v);
for (const name of TACTIC_NAMES) console.log(`  ${name}: ${JSON.stringify(field[name], round)},`);
