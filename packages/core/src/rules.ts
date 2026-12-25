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
  /** Поворот, радиан в секунду. */
  turn: number;
  /** Какую долю откушенной клетки теряет голова. */
  spend: number;
  /** Сколько секунд после укуса тело той же змеи не опасно голове. */
  grace: number;
  /** Сколько еды держать на поле. */
  food: number;
  /** 1 это поровну крупной и мелкой еды, больше значит мельче. */
  foodSkew: number;
  /** Сколько секунд в среднем лежит еда, пока не пропадёт. Иначе поле зарастает мелочью, которую никто не ест. */
  foodLife: number;
  /** Сумма тела в начале жизни. */
  startSum: number;
  /** Радиус поля. 800 рассчитано на восьмерых, для другого числа змей площадь на змею держать той же. */
  arena: number;
  /** Разрешены ли a.merge и a.split. */
  merge: boolean;
}

export const RULES: Readonly<Rules> = {
  cpu: 150,
  speed: 190,
  slowAt99: 0.6,
  turn: 4.5,
  spend: 1,
  grace: 0.5,
  food: 200,
  foodSkew: 2,
  foodLife: 60,
  startSum: 150,
  arena: 800,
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

export function speedOf(head: number, rules: Rules): number {
  const k = Math.min(1, Math.max(0, (head - 10) / (MAX_CELL - 10)));
  return rules.speed * (1 - k * (1 - rules.slowAt99));
}

/** Как сравниваются списки в Python: по клеткам с головы, потом по длине. */
export function compareBodies(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

export const sumOf = (body: readonly number[]): number => {
  let sum = 0;
  for (const v of body) sum += v;
  return sum;
};
