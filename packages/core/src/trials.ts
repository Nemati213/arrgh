import type { Rng } from './math.ts';

/** Короче этого змея событие не проходит, иначе хватало бы сбросить весь хвост. */
export const MIN_CELLS = 5;

export type TaskId =
  | 'up' | 'parity' | 'big' | 'edges' | 'guards' | 'mean'
  | 'mod' | 'saw' | 'hill' | 'unique' | 'alternate' | 'pendulum' | 'contrast' | 'cycle'
  | 'primes' | 'packs' | 'round' | 'scales' | 'mirror';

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

const total = (body: Body): number => body.reduce((n, v) => n + v, 0);
/** Сторож стоит на каждом k-м месте, считая с головы, и мельче этого не бывает. */
const GUARD = 30;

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
  edges: {
    level: 1, ks: [0], pass: 1,
    title: () => 'Великаны по краям',
    text: () => 'Два самых больших числа стоят по краям: одно в голове, другое в хвосте. Какое где, всё равно.',
    example: () => '99 5 12 3 60',
    score: (b) => {
      const [first, second] = [...b].sort((x, y) => y - x), ends = [b[0], b[b.length - 1]].sort((x, y) => y - x);
      return (Number(ends[0] === first) + Number(ends[1] === second)) / 2;
    },
  },
  guards: {
    level: 1, ks: [5], pass: 0.9,
    title: () => 'Часовые',
    text: (k) => `На местах 0, ${k}, ${2 * k}, ${3 * k} и дальше через каждые ${k} стоят числа от ${GUARD} и больше. Остальные любые.`,
    example: () => '40 3 7 1 12 99 5 8',
    score: (b, k) => {
      const posts = b.filter((_, i) => i % k === 0);
      return posts.filter((v) => v >= GUARD).length / posts.length;
    },
  },
  mean: {
    level: 1, ks: [0], pass: 1,
    title: () => 'Средний в голове',
    text: () => 'В голове стоит число, которое ближе всех к среднему: сумма змеи, делённая на её длину.',
    example: () => '20 3 40 12 25',
    // какая доля клеток не ближе к среднему, чем голова. Сравниваем целые числа, иначе равные разойдутся из-за округления
    score: (b) => {
      const sum = total(b), far = (v: number): number => Math.abs(v * b.length - sum);
      return b.filter((v) => far(v) >= far(b[0])).length / b.length;
    },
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
  alternate: {
    level: 2, ks: [0], pass: 0.9,
    title: () => 'Через одного',
    text: () => 'Чётные и нечётные числа чередуются. С какого начать, всё равно. Лишние придётся выбросить.',
    example: () => '7 2 9 4 31 8',
    score: (b) => pairs(b, (x, y) => x % 2 !== y % 2),
  },
  pendulum: {
    level: 2, ks: [0], pass: 0.9,
    title: () => 'Маятник',
    text: () => 'Самое маленькое, самое большое, второе по малости, второе по величине и так до хвоста.',
    example: () => '1 99 5 60 12 40',
    // мелкие на чётных местах растут, крупные на нечётных падают, и каждое мелкое не больше соседей
    score: (b) => pairs(b, (x, y, i) => {
      const z = b[i + 2] ?? y;
      return i % 2 ? x >= y && x >= z : x <= y && x <= z;
    }),
  },
  contrast: {
    level: 2, ks: [3], pass: 0.9,
    title: () => 'Контраст',
    text: (k) => `Любые два соседних числа отличаются хотя бы на ${k}.`,
    example: () => '1 30 5 40 8 12',
    score: (b, k) => pairs(b, (x, y) => Math.abs(x - y) >= k),
  },
  cycle: {
    level: 2, ks: [3], pass: 0.9,
    title: () => 'По кругу',
    text: (k) => `Остатки a[i] % ${k} идут по кругу: 0, 1, 2, 0, 1, 2. С какого начать, всё равно. Лишние придётся выбросить.`,
    example: () => '3 7 5 9 1 8',
    score: (b, k) => pairs(b, (x, y) => (x + 1) % k === y % k),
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
      const most = Math.floor(total(b) / k);
      return most ? packsOf(b, k) / most : 0;
    },
  },
  round: {
    // короткой змее не из чего набрать лишнее: из 10-19 клеток проходит меньше половины
    level: 3, ks: [100], pass: 1,
    title: () => 'Круглая сумма',
    text: (k) => `Сумма всей змеи делится на ${k} без остатка. Лишнее придётся выбросить.`,
    example: () => '60 25 8 5 2',
    score: (b, k) => 1 - (total(b) % k) / k,
  },
  scales: {
    level: 3, ks: [5], pass: 1,
    title: () => 'Весы',
    text: (k) => `Сумма первой половины змеи и сумма второй отличаются не больше чем на ${k}. Вторая начинается с места len(a) // 2.`,
    example: () => '40 3 20 25 30 8',
    score: (b, k) => {
      const sum = total(b), off = Math.abs(sum - 2 * total(b.slice(0, b.length >> 1)));
      return off <= k ? 1 : 1 - off / sum;
    },
  },
  mirror: {
    level: 3, ks: [10], pass: 0.9,
    title: () => 'Зеркало',
    text: (k) => `Первое число похоже на последнее, второе на предпоследнее и так до середины. Похоже значит, что разница не больше ${k}.`,
    example: () => '5 20 60 66 14 9',
    score: (b, k) => {
      const half = b.length >> 1;
      return b.slice(0, half).filter((v, i) => Math.abs(v - b[b.length - 1 - i]) <= k).length / half;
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
