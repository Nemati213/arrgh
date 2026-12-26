import { readFileSync } from 'node:fs';
import { MethodError, RULES, WorkingCopy } from '@slice/core';
import { python } from './index.ts';

// Попробовать свой метод без игры: npm run py -- файл.py [клетки через запятую]
const [file, cells] = process.argv.slice(2);
const body = cells ? cells.split(',').map(Number) : [12, 40, 7, 63, 5, 99, 1, 23, 38, 15];
if (!file || body.some((v) => !Number.isInteger(v) || v < 1 || v > 99)) {
  console.log('npm run py -- файл.py [клетки от 1 до 99 через запятую]');
  process.exit(1);
}
/** Дольше пяти минут боя ждать нечего. */
const LIMIT = RULES.cpu * 300;
const code = readFileSync(file, 'utf8'), lines = code.split(/\r?\n/), spent: number[] = [];
let ticks = 0;
try {
  const method = python(code, (text) => console.log(text)), copy = new WorkingCopy(body), run = method.run(copy);
  let step = run.next();
  for (; !step.done && ticks < LIMIT; step = run.next()) {
    ticks += step.value[0];
    spent[step.value[1]] = (spent[step.value[1]] ?? 0) + step.value[0];
  }
  console.log(`\nтакты`);
  lines.forEach((text, i) => console.log(`${String(spent[i] ?? '').padStart(5)}  ${text}`));
  // те же правила, что в бою: чужих чисел тело не примет, а выброшенные клетки отвалятся
  const accepted = !copy.hasExtra && copy.length > 0;
  console.log(`\nбыло   ${body.join(' ')}\nстало  ${copy.values.join(' ')}${accepted ? '' : '\nВ игре тело такое не примет: ' + (copy.length ? 'появились числа, которых в нём не было' : 'клеток не осталось')}`);
  console.log(step.done ? `${method.name}: ${ticks} тактов, в игре это ${(ticks / RULES.cpu).toFixed(1)} с` : `${method.name}: не кончился за ${LIMIT} тактов`);
} catch (e) {
  if (!(e instanceof MethodError)) throw e;
  console.log(`строка ${e.line + 1}: ${lines[e.line]?.trim() ?? ''}\n${e.message}`);
  process.exitCode = 1;
}
