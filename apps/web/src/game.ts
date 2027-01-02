import { KEEPERS, TACTICS, TACTIC_NAMES, buttonsOf, drive, type Tactic } from '@slice/bots';
import {
  DT, RULES, World, angleDiff, compareBodies, makeRng, pointsOf, speedOf, turnOf,
  type Death, type GameEvent, type Input, type Keeper, type Method, type Op, type Rng, type Rules, type RunEnd, type Snake,
} from '@slice/core';
import { KEEPER, METHODS } from './methods.ts';

/** Сколько змей на поле вместе с игроком. Полный круг по такому полю занимает около минуты, на экран влезает его малая часть. */
export const SEATS = 60;
/** Сколько секунд светится клетка, которую тронул метод. */
export const GLOW = 0.25;

export interface LastRun { method: Method; end: RunEnd; ticks: number; line: number; error?: Error }
/** Чем кончилась жизнь игрока. points: очки в последний миг, best: лучшие за жизнь. */
export interface Over { death: Death; points: number; best: number; life: number; bites: number; kills: number }

/** Бой игрока с ботами. Про экран ничего не знает, поэтому проверяется без браузера. */
export class Game {
  readonly world: World;
  readonly me: Snake;
  best = 0;
  bites = 0;
  kills = 0;
  over: Over | null = null;
  lastRun: LastRun | null = null;
  /** Когда метод игрока последний раз был на каждой строке своего кода. */
  lines: number[] = [];
  /** Когда методы последний раз трогали клетку, по её номеру. */
  readonly glow = new Map<number, number>();
  private readonly bots = new Map<Snake, Tactic>();
  private readonly rng: Rng;
  private op: Op | null = null;
  /** Методы на кнопках игрока, без подглядывания: по ним считают цену и рисуют подписи. */
  methods: readonly Method[];

  constructor(seed: number, rules: Partial<Rules> = {}, methods: readonly Method[] = METHODS, keeper: Keeper = KEEPER) {
    this.methods = methods;
    this.world = new World(rules, seed, SEATS);
    this.rng = makeRng(seed ^ 0x5bd1e995);
    this.me = this.world.add('ты', methods.map((m) => this.watched(m)));
    this.world.arm(this.me, keeper);

    // тактик поровну, порядок случайный
    const names = [...TACTIC_NAMES], count = new Map<string, number>();
    for (let i = names.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [names[i], names[j]] = [names[j], names[i]];
    }
    for (let i = 0; i < SEATS - 1; i++) {
      const name = names[i % names.length];
      const n = (count.get(name) ?? 0) + 1;
      count.set(name, n);
      const s = this.world.add(n > 1 ? `${name} ${n}` : name, buttonsOf(TACTICS[name]));
      this.bots.set(s, TACTICS[name]);
      this.world.arm(s, KEEPERS[TACTICS[name].keep]);
      this.world.spawn(s);
    }
  }

  /** Новые методы на кнопки. Что уже запущено, доработает по старому коду. А щит сразу слушается нового. */
  equip(methods: readonly Method[], keeper = this.me.keeper): void {
    const { me } = this;
    if (keeper !== me.keeper) this.world.arm(me, keeper);
    me.buttons = methods.map((m, i) => (m === this.methods[i] ? me.buttons[i] : this.watched(m)));
    this.methods = methods;
    if (this.lastRun && !me.buttons.includes(this.lastRun.method)) this.lastRun = null;
  }

  /** Игрок начинает новую жизнь на том же поле. */
  join(): void {
    this.best = this.bites = this.kills = 0;
    this.over = this.lastRun = null;
    this.lines = [];
    this.world.spawn(this.me);
  }

  /** Один шаг мира. Возвращает, что случилось, чтобы это нарисовать. */
  step(input: Input): GameEvent[] {
    const { world, me } = this;
    for (const [s, t] of this.bots) drive(world, s, t, this.rng);
    world.control(me, input);
    world.step();
    const events = world.takeEvents();
    this.light();
    for (const s of this.bots.keys()) if (s.alive && s.run) this.touch(s, s.run.op);
    for (const [id, at] of this.glow) {
      if (at > world.time - GLOW) break; // свежие всегда в конце
      this.glow.delete(id);
    }
    if (me.alive) this.best = Math.max(this.best, world.points(me));
    for (const e of events) this.note(e);
    return events;
  }

  private note(e: GameEvent): void {
    const { me } = this;
    if (e.type === 'bite' && e.by === me) this.bites++;
    if (e.type === 'run' && e.snake === me) this.lastRun = { method: e.method, end: e.end, ticks: e.ticks, line: e.line, error: e.error };
    if (e.type !== 'death') return;
    if (e.snake === me) {
      const { best, bites, kills } = this;
      this.over = { death: e.death, points: pointsOf(e.body, this.world.rules), best, life: e.life, bites, kills };
    } else if (e.death.by === me) {
      this.kills++;
      if (this.over) this.over.kills++;
    }
  }

  /**
   * Тот же метод, но игра видит каждую его операцию. За шаг мира их проходит несколько,
   * и если смотреть только на последнюю, цикл из пяти тактов всегда показывал бы одну и ту же строку.
   */
  private watched(method: Method): Method {
    return {
      ...method,
      run: (a) => {
        const it = method.run(a);
        this.lines = [];
        this.op = null;
        const look = (r: IteratorResult<Op, void>): IteratorResult<Op, void> => {
          this.op = r.done ? null : r.value;
          if (!r.done) this.lines[r.value[1]] = this.world.time;
          return r;
        };
        return {
          next: () => {
            this.light();
            return look(it.next());
          },
          throw: it.throw && ((e: unknown) => look(it.throw!(e))),
        };
      },
    };
  }

  private light(): void {
    if (this.op && this.me.run) this.touch(this.me, this.op);
  }

  private touch(s: Snake, op: Op): void {
    for (let k = 2; k < op.length; k++) {
      const id = s.ids[op[k]];
      if (id === undefined) continue;
      this.glow.delete(id);
      this.glow.set(id, this.world.time);
    }
  }
}

/** Правила из адреса страницы. Незнакомые имена, не числа и всё, что не больше нуля, пропускаются. */
export function rulesFrom(query: URLSearchParams): Partial<Rules> {
  const known = Object.entries(RULES).filter(([, v]) => typeof v === 'number').map(([k]) => k);
  return Object.fromEntries([...query].map(([k, v]) => [k, Number(v)] as const).filter(([k, v]) => known.includes(k) && v > 0 && Number.isFinite(v)));
}

/** Чужая голова за краем экрана. x и y считаются от головы игрока. */
export interface Beyond {
  snake: Snake;
  x: number;
  y: number;
  far: number;
  /** Больше нуля: игрок сильнее лоб в лоб, меньше: слабее. */
  order: number;
  /** Ползёт примерно на игрока. */
  coming: boolean;
}

/** Кто рядом, но на экран не попал, ближние первыми. */
export function beyond(world: World, me: Snake, window: { w: number; h: number }, reach: number): Beyond[] {
  const out: Beyond[] = [];
  for (const snake of world.snakes) {
    if (snake === me || !snake.alive) continue;
    const x = world.way(me.x, snake.x), y = world.way(me.y, snake.y), far = Math.hypot(x, y);
    if (far > reach || (Math.abs(x) < window.w / 2 && Math.abs(y) < window.h / 2)) continue;
    out.push({ snake, x, y, far, order: compareBodies(me.body, snake.body), coming: Math.abs(angleDiff(Math.atan2(-y, -x), snake.dir)) < 0.6 });
  }
  return out.sort((a, b) => a.far - b.far);
}

/** Где голова окажется на каждом из ближайших шагов, если рулить в сторону want. По этой дуге видно, как тяжело поворачивать. */
export function pathAhead(s: Snake, want: number, rules: Rules, seconds: number): { x: number; y: number }[] {
  const max = turnOf(s.body[0], rules) * DT, hop = speedOf(s.body[0], rules, s.dashing) * DT;
  const out: { x: number; y: number }[] = [];
  let { x, y, dir } = s;
  for (let k = Math.round(seconds / DT); k > 0; k--) {
    dir += Math.max(-max, Math.min(max, angleDiff(want, dir)));
    x += Math.cos(dir) * hop;
    y += Math.sin(dir) * hop;
    out.push({ x, y });
  }
  return out;
}
