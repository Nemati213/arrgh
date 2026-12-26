/** Шаг игры в секундах. */
export const DT = 1 / 30;
export const MAX_CELL = 99;

export interface Rules {
  /** Тактов в секунду, у всех змей одинаково. */
  cpu: number;
  /** Скорость при голове до 10, точек поля в секунду. */
  speed: number;
  /** Доля скорости при голове 99. */
  slowAt99: number;
  /** Поворот при голове до 10, радиан в секунду. */
  turn: number;
  /** Доля поворота при голове 99. */
  turnAt99: number;
  /** На сколько точек дальше обычного подбирает еду голова 1. */
  pull: number;
  /** С какой головы подбор уже обычный, между ними бонус убывает ровно. */
  pullEnd: number;
  /** Какую долю откушенной клетки теряет голова. */
  spend: number;
  /** Сколько секунд после укуса тело той же змеи не опасно голове. */
  grace: number;
  /** Сколько еды держать на поле. */
  food: number;
  /** Средняя клетка мелкой еды. Единица попадается чаще всего, дальше всё реже. */
  foodMean: number;
  /** Доля крупной еды, от 30 до 99 поровну. Без неё змея не растёт: крупные клетки сгорают в укусах, а новых взять негде. */
  foodBig: number;
  /** Сколько секунд в среднем лежит еда, пока не пропадёт. Иначе поле зарастает мелочью, которую никто не ест. */
  foodLife: number;
  /** Сумма тела в начале жизни. */
  startSum: number;
  /** Радиус поля. 750 рассчитано на восьмерых, для другого числа змей площадь на змею держать той же. */
  arena: number;
  /** Разрешены ли a.merge и a.split. */
  merge: boolean;
}

export const RULES: Readonly<Rules> = {
  cpu: 150,
  speed: 190,
  slowAt99: 0.6,
  turn: 4.5,
  turnAt99: 0.4,
  pull: 120,
  pullEnd: 15,
  spend: 1,
  grace: 0.5,
  food: 100,
  foodMean: 5,
  foodBig: 0.25,
  foodLife: 60,
  startSum: 150,
  arena: 750,
  merge: false,
};

/** Сколько лишней еды от погибших терпит поле, дальше случайная пропадает. */
export const EXTRA_FOOD = 700;
/** Насколько круги должны наехать друг на друга, чтобы это был удар. */
export const TOUCH = 0.75;

const RADIUS = Array.from({ length: MAX_CELL + 1 }, (_, v) => 12 + 16 * Math.pow(v / MAX_CELL, 0.7));
export const radius = (v: number): number => RADIUS[v];
/** Расстояние между серединами соседних клеток. */
export const gap = (v: number, w: number): number => 0.85 * (RADIUS[v] + RADIUS[w]);

/** Насколько голова тяжёлая: 0 до десяти, 1 на 99. */
const weight = (head: number): number => Math.min(1, Math.max(0, (head - 10) / (MAX_CELL - 10)));

export const speedOf = (head: number, rules: Rules): number => rules.speed * (1 - weight(head) * (1 - rules.slowAt99));
/** Как быстро голова поворачивает, радиан в секунду. */
export const turnOf = (head: number, rules: Rules): number => rules.turn * (1 - weight(head) * (1 - rules.turnAt99));
/** С какого расстояния голова подбирает еду. */
export const reachOf = (head: number, rules: Rules): number =>
  RADIUS[head] + 14 + rules.pull * Math.max(0, (rules.pullEnd - head) / (rules.pullEnd - 1));

/** Как сравниваются списки в Python: по клеткам с головы, потом по длине. */
export function compareBodies(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

const BIG_FOOD = 30;
/** Число на новой еде, u от 0 до 1. */
export function foodValue(u: number, { foodMean, foodBig }: Rules): number {
  if (u < foodBig) return BIG_FOOD + Math.floor((u / foodBig) * (MAX_CELL + 1 - BIG_FOOD));
  // каждое следующее число реже предыдущего в одно и то же число раз
  return Math.min(MAX_CELL, 1 + Math.floor(Math.log(1 - (u - foodBig) / (1 - foodBig)) / Math.log(1 - 1 / foodMean)));
}

export const sumOf = (body: readonly number[]): number => {
  let sum = 0;
  for (const v of body) sum += v;
  return sum;
};
