import { margin, parseArgs, percent } from './cli.ts';
import { GROWTH_AT } from './match.ts';
import { Pool } from './pool.ts';
import { ELDER_MARKS, mixedMatches, report } from './report.ts';

// npm run arena -- --matches 500 [--seed 1] [--seconds 300] [--snakes 8] [--set speed=200,merge=true]
const { options, rules } = parseArgs(process.argv.slice(2), { matches: 200, seed: 1, seconds: 300, snakes: 8 });
const started = performance.now();
const { setups, names } = mixedMatches(options.matches, options.seed, options.seconds, rules, options.snakes);
const pool = new Pool();
const r = report(await pool.run(setups), names);
await pool.close();

const share = (o: Record<string, number>, key: string): string => percent((o[key] ?? 0) / Object.values(o).reduce((a, b) => a + b, 0));
console.log(`Боёв: ${r.matches} по ${options.seconds} с, змей ${options.snakes}, правила: ${JSON.stringify(rules)}, время: ${((performance.now() - started) / 1000).toFixed(0)} с\n`);
console.log('Первое место:');
for (const [name, p] of Object.entries(r.first).sort((a, b) => b[1] - a[1])) {
  console.log(`  ${name.padEnd(12)} ${percent(p).padStart(6)} ± ${percent(margin(p, r.matches))}`);
}
console.log(`\nЛидер живёт ${r.leaderLife.toFixed(0)} с (смертей лидеров ${r.leaderDeaths}), любая змея ${r.meanLife.toFixed(0)} с`);
console.log(`Очки первого ${r.topPoints.toFixed(0)}, длина ${r.topLength.toFixed(0)}, укусов за бой ${r.bites.toFixed(0)}`);
console.log(`Рывок: ${percent(r.dash.time)} времени, за бой сгорает ${r.dash.burned.toFixed(0)}, на рывке укусов ${r.dash.bites.toFixed(1)}, побед лоб в лоб ${r.dash.kills.toFixed(1)}`);
if (r.blocks) console.log(`Щит отбил ${percent(r.blocks / (r.blocks + r.bites))} ударов в бок`);
const judged = r.trials.passed + r.trials.died;
if (judged) console.log(`События: прошли ${percent(r.trials.passed / judged)} из ${judged}, награда в среднем ${(r.trials.prize / Math.max(1, r.trials.passed)).toFixed(0)}`);
console.log('Средняя сумма по времени боя: ' + r.growth.map((v, i) => `${GROWTH_AT[i]} с ${v.toFixed(0)}`).join(', '));
console.log(`Прожившие 3 минуты (${r.elders}) весили в возрасте: ` + r.path.map((v, i) => `${ELDER_MARKS[i]} с ${v.toFixed(0)}`).join(', '));
console.log('Смерти: ' + Object.keys(r.deaths).map((k) => `${k} ${share(r.deaths, k)}`).join(', '));
console.log('Методы: ' + Object.entries(r.runs).sort().map(([k, n]) => `${k} ${(n / r.matches).toFixed(0)}`).join(', '));
