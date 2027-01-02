import { WorkingCopy } from './copy.ts';
import { TAU, angleDiff, makeRng, nearestOnPath, type Rng } from './math.ts';
import { MethodError, STARTER, type Method, type Op } from './methods.ts';
import { nextTask, type Task, type Trial } from './trials.ts';
import { DT, EXTRA_FOOD, MAX_CELL, RULES, TOUCH, compareBodies, foodValue, gap, pointsOf, prizeCells, prizeOf, radius, reachOf, shieldFrom, speedOf, sumOf, turnOf, type Rules } from './rules.ts';

/** Летит в метод игрока, когда под ним пропали клетки: откусили тебя, голова сгорела о равную или ты пошёл на рывок. */
export class ConcurrentModificationException extends Error {
  override name = 'ConcurrentModificationException';
}

export interface Food { x: number; y: number; v: number; /** место в списке еды */ at: number }

/** Сетка, по которой ищем еду рядом: столько квадратов на столько же. */
const SIDE = 30;
/** Расстояние между точками следа. При самом крутом повороте срезает меньше точки поля. */
const TRAIL = 14;

/** Управление одинаковое у мыши, бота и игрока по сети: куда ползти, какая кнопка нажата (0 это никакая) и держат ли рывок. */
export interface Input { dir: number; button: number; dash?: boolean }

/** Чужая голова рядом: её число, моя ближайшая к ней клетка, клетка прямо по её курсу (-1, если ползёт мимо) и сколько до меня точек. */
export type Foe = readonly [head: number, near: number, aim: number, dist: number];
/** Код щита. Платит те же такты, что и метод, но тело не меняет, а говорит, к какой клетке ехать щиту. null: стоять на месте. */
export interface Keeper {
  name: string;
  code: string;
  run(body: readonly number[], foes: readonly Foe[]): Iterator<Op, number | null>;
}
/** Один проход кода щита. ticks: сколько он уже стоил. */
interface Pass { it: Iterator<Op, number | null>; op: Op; ticks: number }
/** Какая доля процессора достаётся щиту, пока работает ещё и кнопка. */
const KEEPER_SHARE = 0.5;

export type RunEnd = 'done' | 'stopped' | 'crash' | 'error';

export interface Run {
  method: Method;
  copy: WorkingCopy;
  /**
   * Каким числом метод видит каждую клетку тела. Расходится с телом после своего укуса:
   * голова потрачена, а метод до конца работает со старым числом, иначе сломалась бы любая сортировка.
   */
  seen: number[];
  it: Iterator<Op, void>;
  op: Op;
  budget: number;
  ticks: number;
}

export type Death =
  /** Сгорел последней клеткой о равную. */
  | { why: 'burn'; by: Snake }
  /** head: лоб в лоб, side: укусил клетку крупнее головы. */
  | { why: 'head' | 'side'; by: Snake; mine: number; its: number }
  /** Не набрал порог в событии. */
  | { why: 'trial'; by: null; task: Task; score: number };

export type GameEvent =
  /** Еда уже снята с поля. Крошечная голова хватает её издалека. */
  | { type: 'eat'; snake: Snake; food: Food }
  | { type: 'bite'; by: Snake; victim: Snake; at: number; lost: number }
  /** Удар в щит: голова потрачена, а тело цело. */
  | { type: 'block'; by: Snake; victim: Snake; at: number }
  /** Рывок съел клетку с хвоста, она лежала в точке x, y. */
  | { type: 'burn'; snake: Snake; v: number; x: number; y: number }
  | { type: 'death'; snake: Snake; death: Death; body: number[]; life: number }
  /** Объявлено правило. */
  | { type: 'task'; task: Task }
  /** Суд: сколько змей прошло и сколько умерло. */
  | { type: 'judged'; task: Task; passed: number; died: number }
  /** Награда за пройденное событие: клетки уже на хвосте, а если работает метод, ждут его конца. */
  | { type: 'prize'; snake: Snake; cells: number[] }
  /** line: где метод остановился. error: что сломалось, если end это error. */
  | { type: 'run'; snake: Snake; method: Method; end: RunEnd; ticks: number; line: number; error?: Error };

export class Snake {
  readonly id: number;
  readonly name: string;
  buttons: readonly Method[];
  alive = false;
  /** Клетки, body[0] это голова. */
  body: number[] = [];
  /** Постоянные номера клеток: по ним видно, какая куда перепрыгнула. */
  ids: number[] = [];
  /** Еда, подобранная во время метода. */
  pending: number[] = [];
  run: Run | null = null;
  x = 0;
  y = 0;
  /** Где голова была шаг назад. */
  x0 = 0;
  y0 = 0;
  dir = 0;
  want = 0;
  /** Просят ли рывок и идёт ли он на самом деле: одной голове гореть нечем. */
  wantDash = false;
  dashing = false;
  /** На сколько шагов рывка ещё хватит последней съеденной клетки. Отпустил раньше, остаток ждёт следующего рывка. */
  fuel = 0;
  /** Сколько голова проползла всего и след, по которому за ней идёт тело. */
  dist = 0;
  trailX: number[] = [];
  trailY: number[] = [];
  trailD: number[] = [];
  /** Для каждой клетки: как далеко она за головой и где лежит. */
  slot: number[] = [];
  px: number[] = [];
  py: number[] = [];
  /** Прямоугольник, в котором лежит всё тело. */
  minX = 0;
  maxX = 0;
  minY = 0;
  maxY = 0;
  bornAt = 0;
  diedAt = -Infinity;
  bounceUntil = 0;
  safeFrom = new Map<number, number>();
  /** Кто ставит щит. Без кода щита нет. */
  keeper: Keeper | null = null;
  /** Клетка в середине щита и куда он едет. Между клетками число дробное. */
  shieldAt = 1;
  shieldTo = 1;
  /** Что код щита считает сейчас, null: рядом никого. */
  pass: Pass | null = null;
  passBudget = 0;
  /** Чем кончился прошлый проход: сколько тактов занял и на чём упал. */
  lastPass: { ticks: number; error: Error | null } | null = null;

  constructor(id: number, name: string, buttons: readonly Method[]) {
    this.id = id;
    this.name = name;
    this.buttons = buttons;
  }

  get sum(): number { return sumOf(this.body); }

  /** На сколько секунд рывка хватит хвоста, если сжечь всё до головы. */
  dashLeft(rules: Rules): number {
    return Math.max(0, this.fuel * DT + (this.sum - this.body[0]) / rules.dashBurn);
  }
}

/**
 * Поле без края: оно замкнуто, и кто уполз за правую сторону, появляется слева. Змеи этого не замечают,
 * их координаты растут без конца, а расстояние между двумя точками всегда берётся кратчайшее, через way.
 */
export class World {
  readonly rules: Rules;
  /** На сколько змей рассчитано поле. */
  readonly seats: number;
  /** Через столько точек поле повторяется по каждой оси. */
  readonly side: number;
  readonly rng: Rng;
  readonly trial: Trial;
  /** Своя случайность, чтобы события не меняли еду и места на поле. */
  private readonly trialRng: Rng;
  snakes: Snake[] = [];
  food: Food[] = [];
  events: GameEvent[] = [];
  /** Шагов с начала игры. */
  tick = 0;
  /** Сколько суммы пришло на поле и сколько сгорело. Разница всегда лежит в телах и еде. */
  came = 0;
  burned = 0;
  private grid: Food[][] = [];
  private square: number;
  private nextSnake = 1;
  private nextCell = 1;

  constructor(rules: Partial<Rules> = {}, seed = 1, seats = 8) {
    this.rules = { ...RULES, ...rules };
    this.seats = seats;
    this.side = this.rules.space * Math.sqrt(seats);
    this.rng = makeRng(seed);
    this.trialRng = makeRng(seed ^ 0x3c6ef372);
    this.trial = { task: null, left: this.rules.trialRest, n: 0, last: null };
    this.square = this.side / SIDE;
    for (let i = 0; i < SIDE * SIDE; i++) this.grid.push([]);
  }

  get time(): number { return this.tick * DT; }

  /** Кратчайший путь от одной точки до другой по одной оси, со знаком. */
  way(from: number, to: number): number {
    const d = to - from;
    return d - this.side * Math.round(d / this.side);
  }

  takeEvents(): GameEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  // ------------------------------------------------------------ появление

  add(name: string, buttons: readonly Method[] = STARTER): Snake {
    const s = new Snake(this.nextSnake++, name, buttons);
    this.snakes.push(s);
    return s;
  }

  /** Поставить змею прямой линией, голова в точке x, y. */
  place(s: Snake, x: number, y: number, dir: number, body: readonly number[]): void {
    s.body = body.slice();
    s.ids = body.map(() => this.nextCell++);
    s.pending = [];
    s.run = null;
    s.alive = true;
    s.x = s.x0 = x;
    s.y = s.y0 = y;
    s.dir = s.want = dir;
    s.wantDash = s.dashing = false;
    s.fuel = 0;
    s.bornAt = this.time;
    s.bounceUntil = 0;
    s.safeFrom.clear();
    s.shieldAt = s.shieldTo = 1;
    this.arm(s, s.keeper);
    let length = 60;
    for (let i = 1; i < body.length; i++) length += gap(body[i - 1], body[i]);
    s.dist = length;
    s.trailX = [x - Math.cos(dir) * length, x];
    s.trailY = [y - Math.sin(dir) * length, y];
    s.trailD = [0, length];
    this.came += sumOf(body);
    this.layout(s);
  }

  startBody(): number[] {
    const body: number[] = [];
    let left = Math.round(this.rules.startSum);
    while (left > 0) {
      const v = Math.min(left, 3 + Math.floor(this.rng() * 38));
      body.push(v);
      left -= v;
    }
    return body;
  }

  /** Новая жизнь в самом свободном из случайных мест. */
  spawn(s: Snake): void {
    let bestX = 0, bestY = 0, bestDir = 0, bestD = -1;
    for (let k = 0; k < 24; k++) {
      const x = this.rng() * this.side, y = this.rng() * this.side;
      let d = Infinity;
      for (const e of this.snakes) {
        if (!e.alive) continue;
        for (let i = 0; i < e.px.length; i += 2) d = Math.min(d, Math.hypot(this.way(x, e.px[i]), this.way(y, e.py[i])));
      }
      if (d > bestD) [bestX, bestY, bestDir, bestD] = [x, y, this.rng() * TAU, d];
    }
    this.place(s, bestX, bestY, bestDir, this.startBody());
  }

  putFood(x: number, y: number, v: number): void {
    this.lay(x, y, v);
    this.came += v;
  }

  private line(x: number): number {
    return Math.min(SIDE - 1, Math.floor(x / this.square));
  }

  /** Еда всегда лежит в пределах от 0 до side. */
  private lay(x: number, y: number, v: number): void {
    const { side } = this, f: Food = { x: ((x % side) + side) % side, y: ((y % side) + side) % side, v, at: this.food.length };
    this.food.push(f);
    this.grid[this.line(f.y) * SIDE + this.line(f.x)].push(f);
  }

  private take(f: Food): void {
    const last = this.food.pop()!;
    if (last !== f) {
      this.food[f.at] = last;
      last.at = f.at;
    }
    const box = this.grid[this.line(f.y) * SIDE + this.line(f.x)];
    box[box.indexOf(f)] = box[box.length - 1];
    box.pop();
  }

  /** Вся еда в квадрате вокруг точки. */
  foodNear(x: number, y: number, reach: number): Food[] {
    const out: Food[] = [], { square } = this;
    const x0 = Math.floor((x - reach) / square), nx = Math.min(SIDE, Math.floor((x + reach) / square) - x0 + 1);
    const y0 = Math.floor((y - reach) / square), ny = Math.min(SIDE, Math.floor((y + reach) / square) - y0 + 1);
    const loop = (k: number): number => ((k % SIDE) + SIDE) % SIDE;
    for (let gy = 0; gy < ny; gy++) for (let gx = 0; gx < nx; gx++) {
      for (const f of this.grid[loop(y0 + gy) * SIDE + loop(x0 + gx)]) {
        if (Math.abs(this.way(x, f.x)) <= reach && Math.abs(this.way(y, f.y)) <= reach) out.push(f);
      }
    }
    return out;
  }

  private refillFood(): void {
    const { foodLife } = this.rules, need = this.rules.food * this.seats;
    // целая часть пропадает всегда, дробная с такой вероятностью
    const stale = Math.floor((this.food.length * DT) / foodLife + this.rng());
    const limit = Math.min(need + EXTRA_FOOD * this.seats, this.food.length - stale);
    while (this.food.length > limit) {
      const f = this.food[Math.floor(this.rng() * this.food.length)];
      this.burned += f.v;
      this.take(f);
    }
    while (this.food.length < need) {
      this.putFood(this.rng() * this.side, this.rng() * this.side, foodValue(this.rng(), this.rules));
    }
  }

  /** Клетка тела упала на поле. */
  private shed(x: number, y: number, v: number): void {
    const a = this.rng() * TAU, r = this.rng() * 22;
    this.lay(x + Math.cos(a) * r, y + Math.sin(a) * r, v);
  }

  // ------------------------------------------------------------ методы

  control(s: Snake, input: Input): void {
    if (!s.alive) return;
    if (Number.isFinite(input.dir)) s.want = input.dir;
    s.wantDash = !!input.dash;
    const method = s.buttons[input.button - 1];
    if (method) this.press(s, method);
  }

  /** Та же кнопка прерывает метод, другая прерывает и запускает свой. */
  press(s: Snake, method: Method): void {
    const was = s.run?.method;
    if (s.run) this.endRun(s, 'stopped');
    if (was === method) return;
    const copy = new WorkingCopy(s.body, this.rules.merge);
    s.run = { method, copy, seen: s.body.slice(), it: method.run(copy), op: [0, 0], budget: 0, ticks: 0 };
    this.advance(s, s.run);
  }

  private advance(s: Snake, run: Run, thrown?: Error): void {
    let next: IteratorResult<Op, void>;
    try {
      if (thrown && !run.it.throw) throw thrown;
      next = thrown ? run.it.throw!(thrown) : run.it.next();
    } catch (e) {
      if (e instanceof ConcurrentModificationException) this.endRun(s, 'crash');
      else this.endRun(s, 'error', e as Error);
      return;
    }
    const { copy } = run;
    if (copy.dirty) {
      copy.dirty = false;
      if (copy.matches && copy.length) this.reorder(s, run, copy.values);
    }
    if (!next.done) {
      run.op = next.value;
      return;
    }
    if (!copy.matches && !copy.hasExtra && copy.length) {
      const fallen = new Set<number>();
      for (const v of copy.missing()) {
        // падает последняя из одинаковых, склеенной на месте ещё нет, она падает с хвоста
        let at = run.seen.length - 1;
        while (at >= 0 && (run.seen[at] !== v || fallen.has(at))) at--;
        if (at >= 0) fallen.add(at);
        const from = at < 0 ? s.body.length - 1 : at;
        this.shed(s.px[from], s.py[from], at < 0 ? v : s.body[at]);
      }
      this.reorder(s, run, copy.values, fallen);
    }
    this.endRun(s, 'done');
  }

  /** Тело принимает порядок копии, номера клеток и их настоящие числа переезжают вместе. Клетки из fallen уже упали. */
  private reorder(s: Snake, run: Run, order: readonly number[], fallen?: ReadonlySet<number>): void {
    const { body, ids } = s, { seen } = run, n = order.length;
    const newIds = new Array<number>(n), newBody = order.slice();
    const spare = new Map<number, number[]>();
    let odd = 0;
    for (let i = 0; i < Math.max(n, body.length); i++) {
      const here = i < body.length && !fallen?.has(i);
      if (here && i < n && order[i] === seen[i]) {
        newIds[i] = ids[i];
        newBody[i] = body[i];
        continue;
      }
      if (i < n) { newIds[i] = 0; odd++; }
      if (here) {
        const list = spare.get(seen[i]);
        if (list) list.push(i); else spare.set(seen[i], [i]);
      }
    }
    for (let i = 0; odd && i < n; i++) {
      if (newIds[i]) continue;
      const from = spare.get(order[i])?.shift();
      newIds[i] = from === undefined ? this.nextCell++ : ids[from];
      if (from !== undefined) newBody[i] = body[from];
      odd--;
    }
    const resized = n !== body.length;
    s.body = newBody;
    s.ids = newIds;
    run.seen = order.slice();
    // у каждой клетки всегда есть место на поле, иначе упавшая еда окажется нигде
    if (resized) this.layout(s);
  }

  private endRun(s: Snake, end: RunEnd, error?: Error): void {
    const run = s.run!;
    s.run = null;
    if (s.pending.length) {
      for (const v of s.pending) this.grow(s, v);
      s.pending = [];
      this.layout(s);
    }
    const line = error instanceof MethodError ? error.line : run.op[1];
    this.events.push({ type: 'run', snake: s, method: run.method, end, ticks: run.ticks, line, ...(error && { error }) });
  }

  /** Клетки под методом изменились. Он может поймать исключение и продолжить уже с настоящим телом. */
  private interrupt(s: Snake, run: Run): void {
    run.copy.reset(s.body);
    run.seen = s.body.slice();
    this.advance(s, run, new ConcurrentModificationException());
  }

  private grow(s: Snake, v: number): void {
    s.body.push(v);
    s.ids.push(this.nextCell++);
  }

  /** share: какая доля процессора досталась методу. */
  private compute(s: Snake, share: number): void {
    const run = s.run!;
    run.budget += this.rules.cpu * DT * share;
    while (s.run === run) {
      const cost = Math.max(1, run.op[0]);
      if (run.budget < cost) break;
      run.budget -= cost;
      run.ticks += cost;
      this.advance(s, run);
    }
  }

  // ------------------------------------------------------------ щит

  /** Дать змее код щита. Прошлый бросаем на полуслове: в нём мог быть вечный цикл. */
  arm(s: Snake, keeper: Keeper | null): void {
    s.keeper = keeper;
    s.pass = s.lastPass = null;
    s.passBudget = 0;
  }

  /** Закрыта ли клетка щитом. Голову он не закрывает никогда. */
  covered(s: Snake, i: number): boolean {
    const { shield } = this.rules;
    if (!shield || !s.keeper || i < 1) return false;
    const first = shieldFrom(s.shieldAt, this.rules);
    return i >= first && i < first + shield;
  }

  /** Чужие головы, которые видит код щита. */
  foesOf(s: Snake): Foe[] {
    const { watch } = this.rules, out: Foe[] = [], n = s.body.length;
    // дальше этого от прямоугольника змеи голову можно не мерить: больше самой крупной клетки касание не добавит
    const farX = (s.maxX - s.minX) / 2 + watch + 2 * radius(MAX_CELL), farY = (s.maxY - s.minY) / 2 + watch + 2 * radius(MAX_CELL);
    for (const e of this.snakes) {
      if (e === s || !e.alive || Math.abs(this.way(e.x, (s.minX + s.maxX) / 2)) > farX || Math.abs(this.way(e.y, (s.minY + s.maxY) / 2)) > farY) continue;
      const r = radius(e.body[0]), cos = Math.cos(e.dir), sin = Math.sin(e.dir);
      let near = -1, dist = Infinity, aim = -1, first = Infinity;
      for (let i = 1; i < n; i++) {
        const x = this.way(e.x, s.px[i]), y = this.way(e.y, s.py[i]), touch = (r + radius(s.body[i])) * TOUCH;
        const d = Math.hypot(x, y) - touch, along = x * cos + y * sin;
        if (d < dist) [near, dist] = [i, d];
        if (along > 0 && along < first && Math.abs(x * sin - y * cos) < touch) [aim, first] = [i, along];
      }
      if (dist <= watch) out.push([e.body[0], near, aim, Math.max(0, Math.round(dist))]);
    }
    return out;
  }

  /**
   * Код щита крутится, пока рядом есть чужая голова: каждый проход смотрит на поле заново, и за этот взгляд платит такт.
   * Вернёт, занят ли он.
   */
  private guard(s: Snake): boolean {
    const { rules } = this;
    if (!rules.shield || !s.keeper) return false;
    if (!s.pass) this.wake(s);
    const busy = !!s.pass;
    if (busy) s.passBudget += rules.cpu * DT * (s.run ? KEEPER_SHARE : 1);
    while (s.pass) {
      const cost = Math.max(1, s.pass.op[0]);
      if (s.passBudget < cost) break;
      s.passBudget -= cost;
      s.pass.ticks += cost;
      this.consider(s, s.pass);
      if (!s.pass) this.wake(s);
    }
    if (!s.pass) s.passBudget = 0;
    const last = s.body.length - 1, step = rules.slide * DT;
    s.shieldTo = Math.max(1, Math.min(last, s.shieldTo));
    s.shieldAt = Math.min(s.shieldAt, Math.max(1, last));
    s.shieldAt += Math.max(-step, Math.min(step, s.shieldTo - s.shieldAt));
    return busy;
  }

  private wake(s: Snake): void {
    const foes = this.foesOf(s);
    if (foes.length) s.pass = { it: s.keeper!.run(s.body, foes), op: [1, 0], ticks: 0 };
  }

  /** Сделать то, что оплачено. Дошёл до конца, щит поехал. Упал, щит остался, где был. */
  private consider(s: Snake, pass: Pass): void {
    let error: Error | null = null;
    try {
      const r = pass.it.next();
      if (!r.done) {
        pass.op = r.value;
        return;
      }
      if (r.value !== null) s.shieldTo = r.value;
    } catch (e) {
      error = e as Error;
    }
    s.lastPass = { ticks: pass.ticks, error };
    s.pass = null;
  }

  // ------------------------------------------------------------ движение

  /** Рывок ест хвост по целой клетке, голову не трогает. Пока он идёт, метод работать не может. */
  private rush(s: Snake): void {
    let ate = false;
    while (s.wantDash && s.fuel <= 0 && s.body.length > 1) {
      const last = s.body.length - 1, v = s.body.pop()!;
      s.ids.pop();
      s.fuel += v / this.rules.dashBurn / DT;
      this.burned += v;
      this.events.push({ type: 'burn', snake: s, v, x: s.px[last], y: s.py[last] });
      ate = true;
    }
    if (ate) this.layout(s);
    s.dashing = s.wantDash && s.fuel > 0;
    if (!s.dashing) return;
    s.fuel--;
    if (s.run) this.interrupt(s, s.run);
  }

  /** Точка следа на расстоянии behind за головой. */
  pointBehind(s: Snake, behind: number): { x: number; y: number } {
    const { trailX: tx, trailY: ty, trailD: td } = s, d = s.dist - behind;
    let lo = 0, hi = td.length - 1;
    if (d <= td[0]) return { x: tx[0], y: ty[0] };
    if (d >= td[hi]) return { x: tx[hi], y: ty[hi] };
    while (hi - lo > 1) {
      const m = (lo + hi) >> 1;
      if (td[m] <= d) lo = m; else hi = m;
    }
    const k = (d - td[lo]) / (td[hi] - td[lo]);
    return { x: tx[lo] + (tx[hi] - tx[lo]) * k, y: ty[lo] + (ty[hi] - ty[lo]) * k };
  }

  private layout(s: Snake): void {
    const { body, slot, px, py, trailX: tx, trailY: ty, trailD: td } = s, n = body.length;
    slot.length = px.length = py.length = n;
    let k = td.length - 1, at = 0, minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      if (i) at += gap(body[i - 1], body[i]);
      const d = s.dist - at;
      while (k > 1 && td[k - 1] > d) k--;
      const f = Math.max(0, (d - td[k - 1]) / (td[k] - td[k - 1]));
      const x = tx[k - 1] + (tx[k] - tx[k - 1]) * f, y = ty[k - 1] + (ty[k] - ty[k - 1]) * f;
      slot[i] = at;
      px[i] = x;
      py[i] = y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    s.minX = minX;
    s.maxX = maxX;
    s.minY = minY;
    s.maxY = maxY;
  }

  private move(s: Snake): void {
    if (this.time < s.bounceUntil) s.want = s.dir;
    const max = turnOf(s.body[0], this.rules) * DT;
    s.dir += Math.max(-max, Math.min(max, angleDiff(s.want, s.dir)));
    const step = speedOf(s.body[0], this.rules, s.dashing) * DT;
    s.x0 = s.x;
    s.y0 = s.y;
    s.x += Math.cos(s.dir) * step;
    s.y += Math.sin(s.dir) * step;
    s.dist += step;
    // последняя точка следа едет вместе с головой, новая ставится раз в TRAIL
    const last = s.trailD.length - 1, at = s.dist - s.trailD[last - 1] < TRAIL ? last : last + 1;
    s.trailX[at] = s.x;
    s.trailY[at] = s.y;
    s.trailD[at] = s.dist;
    // запас следа за хвостом, чтобы новой еде было куда прилипнуть
    if (s.trailD.length > 100 && s.trailD[60] < s.dist - s.slot[s.slot.length - 1] - 500) {
      s.trailX.splice(0, 60);
      s.trailY.splice(0, 60);
      s.trailD.splice(0, 60);
    }
    this.layout(s);
  }

  // ------------------------------------------------------------ столкновения

  /** Сначала находит все удары по положению на начало, потом применяет. Порядок змей не влияет. */
  private collide(): void {
    const { rules, time } = this;
    const dead = new Map<Snake, Death>();
    const kill = (s: Snake, death: Death): void => { if (!dead.has(s)) dead.set(s, death); };
    const safe = (a: Snake, b: Snake): boolean => (a.safeFrom.get(b.id) ?? 0) > time;

    const live = this.snakes.filter((s) => s.alive);

    const met = new Set<number>();
    const pair = (a: Snake, b: Snake): number => a.id * 100000 + b.id;
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j], ha = a.body[0], hb = b.body[0], reach = (radius(ha) + radius(hb)) * TOUCH;
      const x0 = this.way(b.x0, a.x0), x1 = x0 + (a.x - a.x0) - (b.x - b.x0);
      const y0 = this.way(b.y0, a.y0), y1 = y0 + (a.y - a.y0) - (b.y - b.y0);
      const t = nearestOnPath(x0, y0, x1, y1, 0, 0);
      if (Math.hypot(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t) > reach) continue;
      met.add(pair(a, b)).add(pair(b, a));
      const order = compareBodies(a.body, b.body);
      if (order > 0) kill(b, { why: 'head', by: a, mine: hb, its: ha });
      else if (order < 0) kill(a, { why: 'head', by: b, mine: ha, its: hb });
      else if (!safe(a, b)) for (const [p, q] of [[a, b], [b, a]]) {
        p.dir = Math.atan2(this.way(q.y, p.y), this.way(q.x, p.x));
        p.safeFrom.set(q.id, time + 1.6);
        p.bounceUntil = time + 0.8;
      }
    }

    /** gone: какие клетки выбиты и кто выбил, null: сразу двое. */
    const cuts = new Map<Snake, { gone: Map<number, Snake | null>; by: Snake }>();
    const heads = new Map<Snake, { value: number; victim: Snake }>();
    for (const a of live) {
      const H = a.body[0], ra = radius(H), far = ra + radius(MAX_CELL);
      // дальше этого от головы ни одна клетка её пути не касается
      const farX = far + Math.abs(a.x - a.x0), farY = far + Math.abs(a.y - a.y0);
      let victim: Snake | null = null, at = 0, bestT = Infinity, bestD = Infinity;
      for (const b of live) {
        if (a === b || Math.abs(this.way(a.x0, (b.minX + b.maxX) / 2)) > (b.maxX - b.minX) / 2 + farX) continue;
        if (Math.abs(this.way(a.y0, (b.minY + b.maxY) / 2)) > (b.maxY - b.minY) / 2 + farY) continue;
        if (met.has(pair(a, b)) || safe(a, b)) continue;
        const { px, py, body } = b;
        for (let i = 1; i < px.length; i++) {
          const x = this.way(a.x0, px[i]), y = this.way(a.y0, py[i]);
          if (x > farX || x < -farX || y > farY || y < -farY) continue;
          const t = nearestOnPath(0, 0, a.x - a.x0, a.y - a.y0, x, y);
          const d = Math.hypot((a.x - a.x0) * t - x, (a.y - a.y0) * t - y);
          if (d > (ra + radius(body[i])) * TOUCH) continue;
          if (t < bestT || (t === bestT && d < bestD)) [victim, at, bestT, bestD] = [b, i, t, d];
        }
      }
      if (!victim) continue;
      const c = victim.body[at];
      if (H < c) {
        kill(a, { why: 'side', by: victim, mine: H, its: c });
        continue;
      }
      const cut = cuts.get(victim);
      if (this.covered(victim, at)) this.events.push({ type: 'block', by: a, victim, at });
      else if (cut) cut.gone.set(at, cut.gone.has(at) ? null : a);
      else cuts.set(victim, { gone: new Map([[at, a]]), by: a });
      heads.set(a, { value: H === c ? 0 : Math.max(1, H - Math.round(c * rules.spend)), victim });
    }

    /** Добыча, только в пробе щита: выбитая клетка не сгорает, а достаётся тому, кто выбил. */
    const loot: [Snake, number][] = [];
    for (const [b, { gone, by }] of cuts) {
      const at = Math.min(...gone.keys()), lost = b.body.length - at;
      for (let i = at; i < b.body.length; i++) {
        const who = gone.get(i);
        if (who === undefined) this.shed(b.px[i], b.py[i], b.body[i]);
        else if (rules.shield && who && !dead.has(who)) loot.push([who, b.body[i]]);
        else this.burned += b.body[i];
      }
      b.body.length = b.ids.length = at;
      this.events.push({ type: 'bite', by, victim: b, at, lost });
    }
    for (const [a, { value, victim }] of heads) {
      a.safeFrom.set(victim.id, time + rules.grace);
      this.burned += a.body[0] - value;
      if (value) a.body[0] = value;
      else {
        a.body.shift();
        a.ids.shift();
        if (!a.body.length) kill(a, { why: 'burn', by: victim });
      }
    }
    // под методом клетка ждёт его конца, как еда, а у погибшего вывалится вместе с остальным
    for (const [a, v] of loot) if (a.run || dead.has(a)) a.pending.push(v); else this.grow(a, v);
    for (const s of new Set([...cuts.keys(), ...heads.keys()])) {
      if (dead.has(s)) continue;
      this.layout(s);
      // свой укус метод не роняет, пока клетки те же. Со склейкой старым числам верить нельзя: они сложатся
      if (!s.run || (!cuts.has(s) && heads.get(s)!.value && !this.rules.merge)) continue;
      this.interrupt(s, s.run);
    }
    for (const [s, death] of dead) this.die(s, death);
  }

  private die(s: Snake, death: Death): void {
    for (let i = 0; i < s.body.length; i++) this.shed(s.px[i], s.py[i], s.body[i]);
    for (const v of s.pending) this.shed(s.x, s.y, v);
    this.events.push({ type: 'death', snake: s, death, body: s.body, life: this.time - s.bornAt });
    s.alive = s.dashing = false;
    s.run = null;
    s.pending = [];
    s.diedAt = this.time;
  }

  private eat(s: Snake): void {
    const reach = reachOf(s.body[0], this.rules);
    let grew = false;
    for (const f of this.foodNear(s.x, s.y, reach)) {
      if (Math.hypot(this.way(s.x, f.x), this.way(s.y, f.y)) > reach) continue;
      this.take(f);
      this.events.push({ type: 'eat', snake: s, food: f });
      if (s.run) s.pending.push(f.v);
      else {
        this.grow(s, f.v);
        grew = true;
      }
    }
    if (grew) this.layout(s);
  }

  // ------------------------------------------------------------ события

  /** Остались последние секунды: код уже не пишут, а только запускают. */
  get lastCall(): boolean { return !!this.trial.task && this.trial.left <= this.rules.trialRun; }

  /** Игрок пишет код: поле стоит, а время на событие идёт. Последние секунды так не потратить, они нужны на поле. */
  think(seconds: number): void {
    const { trial, rules } = this;
    if (trial.task && trial.left > rules.trialRun) trial.left = Math.max(rules.trialRun, trial.left - seconds);
  }

  private clock(): void {
    const { trial, rules } = this;
    if (!rules.trialTime) return;
    trial.left -= DT;
    if (trial.left > 1e-6) return;
    if (trial.task) {
      this.judge(trial.task);
      trial.task = null;
      trial.left = rules.trialRest;
    } else {
      trial.task = nextTask(this.trialRng, trial.n++, trial.last?.task.id ?? null);
      trial.left = rules.trialTime;
      this.events.push({ type: 'task', task: trial.task });
    }
  }

  /** Кто не набрал порог, умирает. Родившихся в последние секунды не судят: они не успели бы. */
  private judge(task: Task): void {
    let passed = 0, died = 0;
    for (const s of this.snakes) {
      if (!s.alive || this.time - s.bornAt < this.rules.trialRun) continue;
      const score = task.score(s.body);
      if (score >= task.pass) {
        passed++;
        this.reward(s);
      } else {
        died++;
        this.die(s, { why: 'trial', by: null, task, score });
      }
    }
    this.trial.last = { task, passed, died };
    this.events.push({ type: 'judged', task, passed, died });
  }

  private reward(s: Snake): void {
    const cells = prizeCells(prizeOf(s.body, this.rules), this.trialRng);
    if (!cells.length) return;
    this.came += sumOf(cells);
    if (s.run) s.pending.push(...cells);
    else {
      for (const v of cells) this.grow(s, v);
      this.layout(s);
    }
    this.events.push({ type: 'prize', snake: s, cells });
  }

  step(): void {
    this.tick++;
    this.refillFood();
    for (const s of this.snakes) if (s.alive) this.rush(s);
    for (const s of this.snakes) if (s.alive) {
      const busy = this.guard(s);
      if (s.run) this.compute(s, busy ? 1 - KEEPER_SHARE : 1);
    }
    for (const s of this.snakes) if (s.alive) this.move(s);
    this.collide();
    // перед судом еда не липнет: иначе она ломала бы готовый порядок быстрее, чем метод его собирает
    if (!this.lastCall) for (const s of this.snakes) if (s.alive) this.eat(s);
    this.clock();
  }

  points(s: Snake): number { return pointsOf(s.body, this.rules); }

  /** Места в таблице: по очкам. */
  ranking(): Snake[] {
    return this.snakes.filter((s) => s.alive).sort((a, b) => this.points(b) - this.points(a) || a.id - b.id);
  }
}
