import { TACTICS, TACTIC_NAMES, buttonsOf, drive, type Tactic } from '@slice/bots';
import {
  DT, STARTER, WorkingCopy, World, angleDiff, makeRng, speedOf, sumOf, turnOf,
  type Death, type GameEvent, type Input, type Method, type Op, type Rng, type Rules, type RunEnd, type Snake,
} from '@slice/core';

/** Поле рассчитано на восьмерых: игрок и семь ботов. */
const BOTS = 7;
/** Сколько секунд светится клетка, которую тронул метод. */
export const GLOW = 0.25;

export interface LastRun { method: Method; end: RunEnd; ticks: number; line: number }
/** Чем кончилась жизнь игрока. */
export interface Over { death: Death; sum: number; best: number; life: number; bites: number; kills: number }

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

  constructor(seed: number, rules: Partial<Rules> = {}) {
    this.world = new World(rules, seed);
    this.rng = makeRng(seed ^ 0x5bd1e995);
    this.me = this.world.add('ты', STARTER.map((m) => this.watched(m)));

    // сначала каждая тактика по разу, на лишние места случайные
    const names = [...TACTIC_NAMES], count = new Map<string, number>();
    for (let i = names.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      [names[i], names[j]] = [names[j], names[i]];
    }
    while (names.length < BOTS) names.push(names[Math.floor(this.rng() * TACTIC_NAMES.length)]);
    for (const name of names.slice(0, BOTS)) {
      const n = (count.get(name) ?? 0) + 1;
      count.set(name, n);
      const s = this.world.add(n > 1 ? `${name} ${n}` : name, buttonsOf(TACTICS[name]));
      this.bots.set(s, TACTICS[name]);
      this.world.spawn(s);
    }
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
    if (me.alive) this.best = Math.max(this.best, me.sum);
    for (const e of events) this.note(e);
    return events;
  }

  private note(e: GameEvent): void {
    const { me } = this;
    if (e.type === 'bite' && e.by === me) this.bites++;
    if (e.type === 'run' && e.snake === me) this.lastRun = { method: e.method, end: e.end, ticks: e.ticks, line: e.line };
    if (e.type !== 'death') return;
    if (e.snake === me) {
      const { best, bites, kills } = this;
      this.over = { death: e.death, sum: sumOf(e.body), best, life: e.life, bites, kills };
    } else if (e.death.why !== 'edge' && e.death.by === me) {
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

/** Сколько тактов займёт метод на таком теле, если никто не помешает. */
export function ticksOf(method: Method, body: readonly number[]): number {
  const it = method.run(new WorkingCopy(body));
  let ticks = 0;
  for (let r = it.next(); !r.done; r = it.next()) ticks += Math.max(1, r.value[0]);
  return ticks;
}

/** Где голова окажется на каждом из ближайших шагов, если рулить в сторону want. По этой дуге видно, как тяжело поворачивать. */
export function pathAhead(s: Snake, want: number, rules: Rules, seconds: number): { x: number; y: number }[] {
  const max = turnOf(s.body[0], rules) * DT, hop = speedOf(s.body[0], rules) * DT;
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
