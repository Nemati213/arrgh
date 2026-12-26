import type { Rng } from './math.ts';

/** Короче этого змея событие не проходит, иначе хватало бы сбросить весь хвост. */
export const MIN_CELLS = 5;

export type TaskId = 'up' | 'parity' | 'big' | 'mod' | 'saw' | 'hill' | 'unique' | 'primes' | 'packs';

/** Правило события: каким должно стать тело и насколько оно уже такое. */
export interface Task {
  id: TaskId;
  /** Число из условия, у каждого события своё. */
  k: number;
  title: string;
  text: string;
  example: string;
  /** С какой оценки змея проходит. */
  pass: number;
  /** Оценка тела от 0 до 1. */
  score(body: readonly number[]): number;
}

type Body = readonly number[];
interface Kind {
  /** 1 хватает одной готовой идеи, 3 надо думать. */
  level: 1 | 2 | 3;
  ks: readonly number[];
  title(k: number): string;
  text(k: number): string;
  example(k: number): string;
  pass: number;
  score(body: Body, k: number): number;
}

/** Доля соседних пар, которые стоят правильно. */
function pairs(body: Body, ok: (x: number, y: number, i: number) => boolean): number {
  let good = 0;
  for (let i = 0; i + 1 < body.length; i++) if (ok(body[i], body[i + 1], i)) good++;
  return good / (body.length - 1);
}
/** Подходящие клетки должны стоять впереди. Какая доля их мест занята ими. */
function front(body: Body, fits: (v: number) => boolean): number {
  const n = body.filter(fits).length;
  return n ? body.slice(0, n).filter(fits).length / n : 1;
}
export function isPrime(v: number): boolean {
  for (let d = 2; d * d <= v; d++) if (v % d === 0) return false;
  return v > 1;
}
/** Сколько кусков подряд с суммой ровно k можно выделить, чтобы они не пересекались. */
export function packsOf(body: Body, k: number): number {
  let from = 0, packs = 0;
  for (let end = 0; end < body.length; end++) {
    let sum = 0;
    for (let i = end; i >= from && sum < k; i--) sum += body[i];
    if (sum !== k) continue;
    packs++;
    from = end + 1;
  }
  return packs;
}

const KINDS: Record<TaskId, Kind> = {
  up: {
    level: 1, ks: [0], pass: 0.9,
    title: () => 'По возрастанию',
    text: () => 'От головы к хвосту числа не уменьшаются.',
    example: () => '1 3 3 8 20',
    score: (b) => pairs(b, (x, y) => x <= y),
  },
  parity: {
    level: 1, ks: [0, 1], pass: 0.9,
    title: (k) => (k ? 'Нечётные вперёд' : 'Чётные вперёд'),
    text: (k) => (k ? 'Сначала все нечётные числа, потом все чётные.' : 'Сначала все чётные числа, потом все нечётные.') + ' Внутри порядок любой.',
    example: (k) => (k ? '7 1 35 8 2' : '8 2 40 7 1'),
    score: (b, k) => front(b, (v) => v % 2 === k),
  },
  big: {
    level: 1, ks: [6, 7, 8, 9, 10, 11, 12], pass: 0.9,
    title: (k) => `Без мелочи до ${k}`,
    text: (k) => `Чисел меньше ${k} почти не осталось. Лишние придётся выбросить.`,
    example: (k) => `${k} 40 ${k + 5} 99 31`,
    score: (b, k) => b.filter((v) => v >= k).length / b.length,
  },
  mod: {
    level: 2, ks: [10, 7, 5, 4, 3], pass: 0.9,
    title: (k) => (k === 10 ? 'По последней цифре' : `По остатку от ${k}`),
    text: (k) => `a[i] % ${k} от головы к хвосту не уменьшается.`,
    example: (k) => `${2 * k} ${k + 1} 1 ${3 * k + 2} ${2 * k - 1}`,
    score: (b, k) => pairs(b, (x, y) => x % k <= y % k),
  },
  saw: {
    level: 2, ks: [0], pass: 0.9,
    title: () => 'Пила',
    text: () => 'Больше, меньше, больше, меньше. a[0] не меньше a[1], a[1] не больше a[2] и так до хвоста.',
    example: () => '9 2 30 5 7 1',
    score: (b) => pairs(b, (x, y, i) => (i % 2 ? x <= y : x >= y)),
  },
  hill: {
    level: 2, ks: [0], pass: 0.9,
    title: () => 'Горка',
    text: () => 'До середины числа растут, после середины падают. Вершина стоит на месте len(a) // 2.',
    example: () => '1 6 20 40 12 3',
    score: (b) => pairs(b, (x, y, i) => (i + 1 <= b.length >> 1 ? x <= y : x >= y)),
  },
  unique: {
    level: 2, ks: [0], pass: 0.9,
    title: () => 'Без повторов',
    text: () => 'Одинаковых чисел почти не осталось. Лишние придётся выбросить.',
    example: () => '5 1 40 8 99',
    score: (b) => new Set(b).size / b.length,
  },
  primes: {
    level: 3, ks: [0], pass: 0.9,
    title: () => 'Простые вперёд',
    text: () => 'Сначала все простые числа, потом остальные. Единица не простое.',
    example: () => '7 2 31 1 8 40',
    score: (b) => front(b, isPrime),
  },
  packs: {
    level: 3, ks: [100], pass: 0.6,
    title: (k) => `Куски по ${k}`,
    text: (k) => `Числа стоят кусками подряд, в каждом сумма ровно ${k}. Оценка: сколько кусков собрано из тех, на которые хватило бы суммы тела.`,
    example: () => '60 40 88 7 5 99 1',
    score: (b, k) => {
      const most = Math.floor(b.reduce((n, v) => n + v, 0) / k);
      return most ? packsOf(b, k) / most : 0;
    },
  },
};
export const TASK_IDS = Object.keys(KINDS) as TaskId[];

export function makeTask(id: TaskId, k: number = KINDS[id].ks[0]): Task {
  const kind = KINDS[id];
  return {
    id, k, pass: kind.pass, title: kind.title(k), text: kind.text(k), example: kind.example(k),
    score: (body) => (body.length < MIN_CELLS ? 0 : kind.score(body, k)),
  };
}

/** Какие числа бывают в условии у этого правила. */
export const numbersOf = (id: TaskId): readonly number[] => KINDS[id].ks;

/** Правило для события номер n, считая с нуля: два простых, три средних, дальше любые. Одно и то же два раза подряд не выпадает. */
export function nextTask(rng: Rng, n: number, last: TaskId | null): Task {
  const level = n < 2 ? 1 : n < 5 ? 2 : 0;
  const ids = TASK_IDS.filter((id) => id !== last && (!level || KINDS[id].level === level));
  const id = ids[Math.floor(rng() * ids.length)], { ks } = KINDS[id];
  return makeTask(id, ks[Math.floor(rng() * ks.length)]);
}

/** Часы событий. task пуст, пока перерыв. */
export interface Trial {
  task: Task | null;
  /** Сколько секунд до суда, а в перерыв до следующего события. */
  left: number;
  /** Сколько событий уже объявлено. */
  n: number;
  /** Чем кончилось прошлое. */
  last: { task: Task; passed: number; died: number } | null;
}
