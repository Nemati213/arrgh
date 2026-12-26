import { margin, parseArgs, percent } from './cli.ts';
import type { MethodName } from './methods.ts';
import { Pool } from './pool.ts';
import { evaluate } from './search.ts';
import { TACTICS, type Tactic } from './tactics.ts';

// Нужны ли методы и рывок: все наши тактики по очереди играют с одним и тем же набором, один против семерых.
// npm run methods -- --matches 34 [--seed 1] [--set правило=число], боёв на набор вшестеро больше
const { options, rules } = parseArgs(process.argv.slice(2), { matches: 34, seed: 1 });
const SETS: [string, MethodName | null, MethodName | null, MethodName | null][] = [
  // название, что жать рядом с добычей, спокойно, в опасности
  ['никаких', null, null, null],
  ['reload в опасности', null, null, 'reload'],
  ['reload всегда', 'reload', 'reload', 'reload'],
  ['вставками и reload', 'reload', 'insertion', 'reload'],
  ['мелкую вперёд, reload для охоты', 'reload', 'light', 'light'],
  ['быстрая и reload', 'reload', 'quick', 'reload'],
];
/** Те же тактики со своими методами, но рвутся не всегда. */
const NO_ESCAPE = { escape: 0 }, NO_CHASE = { chase: 0, treat: 120 };
const DASHES: [string, Partial<Tactic>][] = [
  ['всё своё', {}],
  ['своё, но без рывка', { ...NO_ESCAPE, ...NO_CHASE }],
  ['своё, рывок только удирать', NO_CHASE],
  ['своё, рывок только догонять', NO_ESCAPE],
];
const pool = new Pool(), each = Object.values(TACTICS) as Tactic[], n = options.matches * each.length;
const packs = SETS.map(([, hunt, calm, flee]) => each.map((t) => ({ ...t, hunt, calm, flee, ...(hunt || calm || flee ? {} : { maxLength: 999, dropBelow: 0 }) })));
packs.push(...DASHES.map(([, change]) => each.map((t) => ({ ...t, ...change }))));
const scores = await evaluate(pool, packs.flat(), options.matches, 7e6 + 1e4 * options.seed, rules);
await pool.close();
console.log(`По ${n} боёв на набор, при равной силе первое место было бы у 12,5%:`);
[...SETS, ...DASHES].forEach(([name], i) => {
  const mine = scores.slice(i * each.length, (i + 1) * each.length), mean = (f: (s: (typeof mine)[0]) => number): number => mine.reduce((k, s) => k + f(s), 0) / mine.length;
  const first = mean((s) => s.first);
  console.log(`  ${name.padEnd(34)} ${percent(first).padStart(6)} ± ${percent(margin(first, n))}, сила ${percent(mean((s) => s.strength))}`);
});
