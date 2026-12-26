import type { Death, RunEnd } from '@slice/core';
import type { Over } from './game.ts';

/** Как готовые методы называются на кнопках. */
export const TITLES: Record<string, { title: string; hint: string }> = {
  reload: { title: 'reload', hint: 'самую крупную в голову' },
  insertion: { title: 'вставками', hint: 'сортировка по убыванию' },
  reverse: { title: 'разворот', hint: 'хвост станет головой' },
  drop: { title: 'сброс хвоста', hint: 'минус четверть тела' },
};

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

export const percent = (x: number): string => Math.round(x * 100) + '%';

export const END: Record<RunEnd, string> = { done: 'Готово', stopped: 'Прервано', crash: 'ConcurrentModificationException', error: 'Ошибка в методе' };

export function deathText(d: Death): string {
  if (d.why === 'edge') return 'Ты врезался в край поля.';
  if (d.why === 'burn') return `Ты укусил равную клетку (${d.by.name}) последней своей. Сгорели обе.`;
  if (d.why === 'side') return `Ты укусил клетку ${d.its} (${d.by.name}), а голова у тебя была ${d.mine}. Кусать можно только то, что меньше головы.`;
  if (d.mine === d.its) return `Лоб в лоб (${d.by.name}). Головы равны, обе ${d.mine}, но дальше его тело сильнее.`;
  return `Лоб в лоб (${d.by.name}): голова ${d.its} против твоей ${d.mine}.`;
}

export const lifeText = (o: Over): string =>
  `Сумма ${o.sum}, лучшая за жизнь ${o.best}. Прожил ${seconds(o.life)}, укусов: ${o.bites}, убийств: ${o.kills}.`;
