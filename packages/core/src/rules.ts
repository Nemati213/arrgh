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
  /** Во сколько раз быстрее змея на рывке. Поворот в секунду прежний, поэтому дуга шире. */
  dash: number;
  /** Сколько суммы с хвоста сгорает за секунду рывка. */
  dashBurn: number;
  /** На сколько точек дальше обычного подбирает еду голова 1. */
  pull: number;
  /** С какой головы подбор уже обычный, между ними бонус убывает ровно. */
  pullEnd: number;
  /** Какую долю откушенной клетки теряет голова. */
  spend: number;
  /** Сколько секунд после укуса тело той же змеи не опасно голове. */
  grace: number;
  /** Сколько еды держать на поле на каждую змею. */
  food: number;
  /** Средняя клетка мелкой еды. Единица попадается чаще всего, дальше всё реже. */
  foodMean: number;
  /** Доля крупной еды, от 30 до 99 поровну. Без неё змея не растёт: крупные клетки сгорают в укусах, а новых взять негде. */
  foodBig: number;
  /** Сколько секунд в среднем лежит еда, пока не пропадёт. Иначе поле зарастает мелочью, которую никто не ест. */
  foodLife: number;
  /** Сумма тела в начале жизни. */
  startSum: number;
  /** Сторона квадрата, который приходится на одну змею. Поле без края и растёт вместе с числом змей, так что теснота всегда та же. */
  space: number;
  /** Сколько секунд даётся на событие, от правила до суда. 0 выключает события. */
  trialTime: number;
  /** Последние столько секунд код писать нельзя, только запускать, а еда не липнет. */
  trialRun: number;
  /** Перерыв между событиями, с него всё и начинается. */
  trialRest: number;
  /** Какую долю своих очков змея получает клетками, когда проходит событие. */
  prize: number;
  /** Сколько к очкам добавляет каждая клетка длины: 0.01 это плюс 1% к сумме. */
  longer: number;
  /** Разрешены ли a.merge и a.split. */
  merge: boolean;
  /** Проба щита: сколько соседних клеток он закрывает. 0 выключает всю пробу, вместе с добычей за укус. */
  shield: number;
  /** Сколько клеток в секунду щит проезжает по телу. */
  slide: number;
  /** Код щита просыпается, когда чужая голова ближе стольких точек, и видит только такие головы. */
  watch: number;
}

export const RULES: Readonly<Rules> = {
  cpu: 150,
  speed: 95,
  slowAt99: 0.6,
  turn: 2.25,
  turnAt99: 0.4,
  dash: 4,
  dashBurn: 20,
  pull: 60,
  pullEnd: 15,
  spend: 1,
  grace: 1,
  food: 25,
  foodMean: 5,
  foodBig: 0.25,
  foodLife: 120,
  startSum: 150,
  space: 665,
  // пока временно почаще: две минуты на код и полминуты на запуск. Было 300, 30 и 60
  trialTime: 150,
  trialRun: 30,
  trialRest: 20,
  prize: 0.2,
  longer: 0.01,
  merge: false,
  shield: 0,
  slide: 5,
  watch: 300,
};

/** Сколько лишней еды от погибших терпит поле на каждую змею, дальше случайная пропадает. */
export const EXTRA_FOOD = 90;
/** Насколько круги должны наехать друг на друга, чтобы это был удар. */
export const TOUCH = 0.75;

const RADIUS = Array.from({ length: MAX_CELL + 1 }, (_, v) => 12 + 16 * Math.pow(v / MAX_CELL, 0.7));
export const radius = (v: number): number => RADIUS[v];
/** Расстояние между серединами соседних клеток. */
export const gap = (v: number, w: number): number => 0.85 * (RADIUS[v] + RADIUS[w]);

/** Первая клетка щита, если середина в at. Дальше он закрывает подряд столько, сколько велят правила. */
export const shieldFrom = (at: number, { shield }: Rules): number => Math.round(at - (shield - 1) / 2);

/** Насколько голова тяжёлая: 0 до десяти, 1 на 99. */
const weight = (head: number): number => Math.min(1, Math.max(0, (head - 10) / (MAX_CELL - 10)));

export const speedOf = (head: number, rules: Rules, dashing = false): number =>
  rules.speed * (1 - weight(head) * (1 - rules.slowAt99)) * (dashing ? rules.dash : 1);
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

/** Очки, по ним места в таблице: сумма, и чем длиннее змея, тем дороже каждая её клетка. */
export const pointsOf = (body: readonly number[], rules: Rules): number =>
  Math.round(sumOf(body) * (1 + rules.longer * body.length));
/** Сколько суммы змея получит за пройденное событие. */
export const prizeOf = (body: readonly number[], rules: Rules): number => Math.round(pointsOf(body, rules) * rules.prize);
/** Награда приходит крупными клетками, мелкая бывает только последней: сдача. u от 0 до 1 на каждую клетку. */
export function prizeCells(prize: number, u: () => number): number[] {
  const cells: number[] = [];
  let left = prize;
  while (left > MAX_CELL) {
    const v = BIG_FOOD + Math.floor(u() * (MAX_CELL + 1 - BIG_FOOD));
    cells.push(v);
    left -= v;
  }
  if (left > 0) cells.push(left);
  return cells;
}
