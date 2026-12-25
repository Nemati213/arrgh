import { makeRng } from '@slice/core';
import { margin, parseArgs, percent } from './cli.ts';
import { Pool } from './pool.ts';
import { byStrength, evaluate, mutate, randomTactic, type Score } from './search.ts';
import { TACTICS } from './tactics.ts';

// Взломщик: перебирает случайные тактики и подкручивает лучшие, пока не найдёт, чем сломать игру.
// npm run breaker -- --tries 150 --rounds 4 [--seed 1] [--set правило=число]
const { options, rules } = parseArgs(process.argv.slice(2), { tries: 150, rounds: 4, final: 200, seed: 1 });
const started = performance.now(), merge = rules.merge ?? false;
const rng = makeRng(options.seed * 7919);
const pool = new Pool();
const log = (stage: string, list: Score[]): void =>
  console.log(`${((performance.now() - started) / 1000).toFixed(0).padStart(4)} с  ${stage}: лучший первый в ${percent(list[0].first)}, сила ${percent(list[0].strength)}`);

let best = await evaluate(pool, Array.from({ length: options.tries }, () => randomTactic(rng, merge)), 4, 1e6 * options.seed, rules);
best.sort(byStrength);
log('случайные', best);
// наши пять тактик тоже в деле: вдруг их можно докрутить до непобедимых
let parents = [...best.slice(0, 10).map((s) => s.tactic), ...Object.values(TACTICS)];
for (let r = 1; r <= options.rounds; r++) {
  const pack = [...parents, ...parents.flatMap((t) => [mutate(t, rng, merge), mutate(t, rng, merge)])];
  best = (await evaluate(pool, pack, 10, 1e6 * options.seed + 1e4 * r, rules)).sort(byStrength);
  log(`круг ${r}`, best);
  parents = best.slice(0, 10).map((s) => s.tactic);
}
// победителю отбора просто повезло, поэтому честная оценка только на свежих боях
const last = (await evaluate(pool, parents.slice(0, 3), options.final, 1e6 * options.seed + 5e5, rules)).sort(byStrength);
await pool.close();
console.log(`\nСвежие бои, ${options.final} на каждого, один против семерых (при равной силе было бы 12,5%):`);
for (const s of last) {
  const short = Object.fromEntries(Object.entries(s.tactic).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 100) / 100 : v]));
  console.log(`  первый в ${percent(s.first)} ± ${percent(margin(s.first, options.final))}, сила ${percent(s.strength)}\n    ${JSON.stringify(short)}`);
}
