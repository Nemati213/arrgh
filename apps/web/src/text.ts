import { shieldFrom, type Death, type Foe, type Keeper, type Method, type Rules, type RunEnd } from '@slice/core';
import type { Over } from './game.ts';
import { KEEPER, METHODS, type Check, type KeeperCheck } from './methods.ts';

/** Как готовые методы называются на кнопках. */
const TITLES: Record<string, { title: string; hint: string }> = {
  reload: { title: 'reload', hint: 'самую крупную в голову' },
  insertion: { title: 'вставками', hint: 'сортировка по убыванию' },
  reverse: { title: 'разворот', hint: 'хвост станет головой' },
  drop: { title: 'сброс хвоста', hint: 'минус четверть тела' },
  keep: { title: 'ближняя голова', hint: 'щит там, куда ближе всего самой близкой голове' },
};
/** Свой метод называется так, как его функция. */
export const titleOf = (m: Method | Keeper): { title: string; hint: string } =>
  ([...METHODS, KEEPER].some((ready) => ready.code === m.code) ? TITLES[m.name] : { title: m.name, hint: 'твой код' });

/** 1 клетка, 2 клетки, 5 клеток. */
export function plural(n: number, one: string, few: string, many: string): string {
  const d = n % 10, dd = n % 100;
  if (d === 1 && dd !== 11) return `${n} ${one}`;
  return `${n} ${d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? few : many}`;
}
export const cells = (n: number): string => plural(n, 'клетка', 'клетки', 'клеток');
export const ticksText = (n: number): string => plural(n, 'такт', 'такта', 'тактов');

export function seconds(s: number): string {
  return (s < 10 ? s.toFixed(1).replace('.', ',') : String(Math.round(s))) + ' с';
}

/** Сколько осталось: 4:07. */
export function clock(s: number): string {
  const whole = Math.max(0, Math.ceil(s - 1e-6));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** Очки растут до тысяч, поэтому 12 345, а не 12345. */
export const big = (n: number): string => String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
export const percent = (x: number): string => Math.round(x * 100) + '%';
/** Оценка вниз до целого: 89,9 это ещё не 90. */
export const score = (x: number): string => Math.floor(x * 100 + 1e-6) + '%';

export const END: Record<RunEnd, string> = { done: 'Готово', stopped: 'Прервано', crash: 'ConcurrentModificationException', error: 'Ошибка в методе' };

export function deathText(d: Death): string {
  if (d.why === 'trial') return `Ты не прошёл событие «${d.task.title}»: оценка ${score(d.score)}, а надо ${score(d.task.pass)}.`;
  if (d.why === 'burn') return `Ты укусил равную клетку (${d.by.name}) последней своей. Сгорели обе.`;
  if (d.why === 'side') return `Ты укусил клетку ${d.its} (${d.by.name}), а голова у тебя была ${d.mine}. Кусать можно только то, что меньше головы.`;
  if (d.mine === d.its) return `Лоб в лоб (${d.by.name}). Головы равны, обе ${d.mine}, но дальше его тело сильнее.`;
  return `Лоб в лоб (${d.by.name}): голова ${d.its} против твоей ${d.mine}.`;
}

/** Что сказать после проверки метода. mine: проверяли на змее игрока, а не на пробной. */
export function checkText(r: Check, before: readonly number[], mine: boolean, cpu: number): string[] {
  const out = [r.end === 'endless' ? `Не закончился за ${seconds(r.ticks / cpu)}, похоже на вечный цикл`
    : r.error ? `Строка ${r.error.line + 1}. ${r.error.message}`
    : `${ticksText(r.ticks)}, в бою ${r.ticks / cpu < 0.05 ? 'меньше 0,1 с' : seconds(r.ticks / cpu)}`];
  if (r.refused === 'extra') out.push('Тело такое не примет: появились числа, которых в нём не было');
  if (r.refused === 'empty') out.push('Тело такое не примет: клеток не осталось');
  out.push(`${mine ? 'Твоя змея' : 'Пробная змея'}: ${before.join(' ')}`, `Станет: ${r.body.join(' ')}`);
  if (r.said.length) out.push(`print: ${r.said.join('\n')}`);
  return out;
}

/** Что сказать после проверки кода щита. real: головы настоящие, а не выдуманные. */
export function keeperText(r: KeeperCheck, body: readonly number[], foes: readonly Foe[], real: boolean, rules: Rules): string[] {
  const time = seconds(r.ticks / rules.cpu), out: string[] = [];
  if (r.endless) out.push(`Не закончился за ${time}, похоже на вечный цикл`);
  else if (r.error) out.push(`Строка ${r.error.line + 1}. ${r.error.message}`);
  else {
    out.push(`${ticksText(r.ticks)}, решает за ${r.ticks / rules.cpu < 0.05 ? 'меньше 0,1 с' : time}`);
    const last = body.length - 1, at = r.at === null ? null : Math.max(1, Math.min(last, r.at));
    if (at === null) out.push('Щит останется, где стоит');
    else {
      const first = shieldFrom(at, rules), from = Math.max(1, first), to = Math.min(last, first + rules.shield - 1);
      out.push(`Щит поедет к клетке ${at} и закроет ${from === to ? from : `${from}–${to}`}: ${body.slice(from, to + 1).join(' ')}`);
    }
  }
  out.push((real ? 'Рядом с тобой' : 'Рядом никого, поэтому головы выдуманные') + ': '
    + foes.map(([head, near, aim, dist]) => `${head} в ${dist} точках, ближе всего клетка ${near}, ${aim < 0 ? 'ползёт мимо' : `метит в ${aim}`}`).join('; '));
  if (r.said.length) out.push(`print: ${r.said.join('\n')}`);
  return out;
}

export const lifeText = (o: Over): string =>
  `Очки: ${o.points}, лучшие за жизнь: ${o.best}. Прожил ${seconds(o.life)}, укусов: ${o.bites}, убийств: ${o.kills}.`;
