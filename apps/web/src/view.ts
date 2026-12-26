import { compareBodies, radius, reachOf, type GameEvent, type Snake } from '@slice/core';
import { GLOW, pathAhead, type Game } from './game.ts';
import { makeSprites } from './sprites.ts';
import { cells } from './text.ts';

const GOOD = '#4be08a', BAD = '#ff4650', EVEN = '#ffe14b';
/** На сколько секунд вперёд рисуем дугу, по которой поползёт голова. */
const AHEAD = 0.9;
const FONT = '"Segoe UI", system-ui, sans-serif';

/** Где клетка нарисована сейчас. Настоящее место может быть уже другим, картинка его догоняет. */
interface Cell { at: number; age: number; frame: number }
/** Число летит от места, где лежало, к голове. */
interface Crumb { v: number; x: number; y: number; to: Snake; age: number; time: number }
interface Note { text: string; x: number; y: number; color: string; big: boolean; age: number }

export class View {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sprites = makeSprites();
  private readonly cam = { x: 0, y: 0, z: 1 };
  private w = 0;
  private h = 0;
  private dpr = 1;
  private frame = 0;
  private cells = new Map<number, Cell>();
  private crumbs: Crumb[] = [];
  private notes: Note[] = [];

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.resize();
  }

  resize(): void {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.w = innerWidth;
    this.h = innerHeight;
    this.canvas.width = Math.round(this.w * this.dpr);
    this.canvas.height = Math.round(this.h * this.dpr);
  }

  /** Новая жизнь: камера сразу прыгает к змее, старые надписи пропадают. */
  jumpTo(s: Snake): void {
    this.cam.x = s.x;
    this.cam.y = s.y;
    this.crumbs = [];
    this.notes = [];
  }

  private say(text: string, x: number, y: number, color: string, big = false): void {
    this.notes.push({ text, x, y, color, big, age: 0 });
  }

  /** Превратить события шага в полёт еды и надписи. */
  show(game: Game, events: readonly GameEvent[]): void {
    const { me } = game;
    for (const e of events) {
      if (e.type === 'eat') {
        const { x, y, v } = e.food, far = Math.hypot(x - e.snake.x, y - e.snake.y);
        this.crumbs.push({ v, x, y, to: e.snake, age: 0, time: 0.1 + far / 700 });
      } else if (e.type === 'bite') {
        if (e.victim === me) this.say(`минус ${cells(e.lost)}`, me.x, me.y, '#ff6b78', true);
        else if (e.by === me) this.say(`откусил ${cells(e.lost)}`, me.x, me.y, GOOD, true);
      } else if (e.type === 'run') {
        if (e.snake === me && e.end === 'crash') this.say('ConcurrentModificationException', me.x, me.y + 30, '#ff8d98');
      } else if (e.death.why !== 'edge' && e.death.by === me) this.say(`${e.snake.name}: конец`, e.snake.x, e.snake.y, EVEN, true);
    }
  }

  /** alpha: какая доля следующего шага уже прошла. want: куда рулит игрок, null, если не рулит. */
  draw(game: Game, alpha: number, dt: number, want: number | null): void {
    const { ctx, cam, w, h, dpr } = this, { world, me } = game;
    this.frame++;
    this.follow(game, alpha, dt);
    const z = cam.z * dpr, hw = w / 2 / cam.z, hh = h / 2 / cam.z;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#07090d';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(z, 0, 0, z, this.canvas.width / 2 - cam.x * z, this.canvas.height / 2 - cam.y * z);
    ctx.beginPath();
    ctx.arc(0, 0, world.rules.arena, 0, 7);
    ctx.fillStyle = '#0d111a';
    ctx.fill();
    ctx.fillStyle = '#1e2637';
    const grid = 80;
    for (let x = Math.ceil((cam.x - hw) / grid) * grid; x < cam.x + hw; x += grid) {
      for (let y = Math.ceil((cam.y - hh) / grid) * grid; y < cam.y + hh; y += grid) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    this.ring(0, 0, world.rules.arena, '#d23c4c', 8);

    for (const f of world.food) if (this.sees(f.x, f.y, 30)) this.ball(f.v, f.x, f.y, 0.72, 0.8);
    if (me.alive) {
      this.magnet(game, alpha);
      if (want !== null) this.path(game, want, alpha);
    }
    for (const s of world.snakes) if (s.alive && s !== me) this.snake(game, s, alpha, dt, null);
    if (me.alive) this.snake(game, me, alpha, dt, want);
    this.flyCrumbs(dt);
    this.drawNotes(dt);
    for (const [id, c] of this.cells) if (c.frame !== this.frame) this.cells.delete(id);
  }

  // ------------------------------------------------------------ камера

  private follow(game: Game, alpha: number, dt: number): void {
    const { cam, w, h } = this, { world, me, over } = game;
    let who: Snake | undefined = me;
    if (!me.alive) {
      // после смерти смотрим на того, кто съел, до игры и если он умер на первого в таблице
      const by = over && over.death.why !== 'edge' ? over.death.by : null;
      who = by?.alive ? by : world.ranking()[0];
    }
    if (who) {
      const p = world.pointBehind(who, late(who, alpha)), k = who === me ? 1 : 1 - Math.exp(-dt * 2.5);
      cam.x += (p.x - cam.x) * k;
      cam.y += (p.y - cam.y) * k;
    }
    const want = Math.max(0.45, Math.min(w, h * 1.5) / 1150) / (1 + (who?.body.length ?? 10) / 220);
    cam.z += (want - cam.z) * (this.frame === 1 ? 1 : Math.min(1, dt * 2));
  }

  private sees(x: number, y: number, margin: number): boolean {
    const { cam, w, h } = this;
    return Math.abs(x - cam.x) < w / 2 / cam.z + margin && Math.abs(y - cam.y) < h / 2 / cam.z + margin;
  }

  // ------------------------------------------------------------ фигуры

  private ball(v: number, x: number, y: number, scale: number, alpha: number): void {
    const r = (radius(v) + 1) * scale;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(this.sprites[v], x - r, y - r, r * 2, r * 2);
    this.ctx.globalAlpha = 1;
  }

  private ring(x: number, y: number, r: number, color: string, width: number): void {
    const { ctx } = this;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  /** Круг, из которого крошечная голова тянет еду. У головы от 15 его нет. */
  private magnet({ world, me }: Game, alpha: number): void {
    const { ctx } = this, H = me.body[0], reach = reachOf(H, world.rules);
    if (H >= world.rules.pullEnd) return;
    const { x, y } = world.pointBehind(me, late(me, alpha));
    const glow = ctx.createRadialGradient(x, y, radius(H), x, y, reach);
    glow.addColorStop(0, 'rgba(90,200,255,0)');
    glow.addColorStop(1, 'rgba(90,200,255,.16)');
    ctx.beginPath();
    ctx.arc(x, y, reach, 0, 7);
    ctx.fillStyle = glow;
    ctx.fill();
    // штрихи бегут по кругу, чтобы его не путали с краем поля
    ctx.setLineDash([10, 9]);
    ctx.lineDashOffset = -world.time * 30;
    this.ring(x, y, reach, 'rgba(120,215,255,.6)', 2);
    ctx.setLineDash([]);
  }

  /** Дуга, по которой голова доедет до курсора: у крупной она широкая и короткая, у мелкой крутая и длинная. */
  private path({ world, me }: Game, want: number, alpha: number): void {
    const { ctx } = this, H = me.body[0], points = pathAhead(me, want, world.rules, AHEAD);
    const head = world.pointBehind(me, late(me, alpha)), dx = head.x - me.x, dy = head.y - me.y;
    for (let i = 2; i < points.length; i += 3) {
      const p = points[i], k = i / points.length;
      if (Math.hypot(p.x - me.x, p.y - me.y) < radius(H) + 6) continue;
      ctx.beginPath();
      ctx.arc(p.x + dx, p.y + dy, 5 - 2.5 * k, 0, 7);
      ctx.fillStyle = `rgba(255,255,255,${0.6 * (1 - k * 0.8)})`;
      ctx.fill();
    }
  }

  private snake(game: Game, s: Snake, alpha: number, dt: number, want: number | null): void {
    const { ctx } = this, { world, me } = game, behind = late(s, alpha), mine = s === me;
    if (!this.near(s)) return;
    const H = me.alive ? me.body[0] : 0, n = s.body.length, follow = 1 - Math.exp(-dt * 13);
    for (let i = n - 1; i >= 0; i--) {
      const id = s.ids[i], goal = s.slot[i], v = s.body[i], r = radius(v);
      let c = this.cells.get(id);
      if (!c) this.cells.set(id, c = { at: goal, age: 0, frame: 0 });
      const off = goal - c.at;
      c.at += off * follow;
      c.age += dt;
      c.frame = this.frame;
      let { x, y } = world.pointBehind(s, c.at + behind);
      if (Math.abs(off) >= 1) {
        // прыгающая клетка обходит остальных сбоку: вперёд с одной стороны, назад с другой
        const side = Math.sign(off) * Math.min(34, Math.abs(off) * 0.5), q = world.pointBehind(s, c.at + behind + 6);
        const a = Math.atan2(y - q.y, x - q.x) + Math.PI / 2;
        x += Math.cos(a) * side;
        y += Math.sin(a) * side;
      }
      if (!this.sees(x, y, 40)) continue;
      this.ball(v, x, y, Math.min(1, 0.4 + c.age * 4), 1);
      if (mine) this.ring(x, y, r, 'rgba(255,255,255,.85)', 2);
      else if (H && i) this.ring(x, y, r, v < H ? GOOD : v === H ? EVEN : BAD, 2.5);
      else this.ring(x, y, r, 'rgba(0,0,0,.45)', 1.5);
      const lit = 1 - (world.time - (game.glow.get(id) ?? -1)) / GLOW;
      if (lit > 0) this.ring(x, y, r + 3, `rgba(255,255,255,${Math.min(1, lit)})`, 4);
    }

    const p = world.pointBehind(s, behind), r = radius(s.body[0]);
    if (!this.sees(p.x, p.y, 90)) return;
    // зрачки смотрят туда, куда змея хочет, а голова доворачивает следом
    const look = want ?? s.want;
    for (const side of [-0.55, 0.55]) {
      const ex = p.x + Math.cos(s.dir + side) * r, ey = p.y + Math.sin(s.dir + side) * r;
      ctx.beginPath();
      ctx.arc(ex, ey, 5, 0, 7);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + Math.cos(look) * 2, ey + Math.sin(look) * 2, 2.6, 0, 7);
      ctx.fillStyle = '#000';
      ctx.fill();
    }
    if (mine) return;
    if (me.alive) {
      const order = compareBodies(me.body, s.body);
      this.ring(p.x, p.y, r + 1, order > 0 ? GOOD : order ? BAD : EVEN, 3);
    }
    ctx.font = `600 13px ${FONT}`;
    ctx.textAlign = 'center';
    // тёмная обводка: имя часто ложится на своё же тело
    ctx.strokeStyle = 'rgba(7,9,13,.8)';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.strokeText(s.name, p.x, p.y - r - 12);
    ctx.fillStyle = '#dfe5f0';
    ctx.fillText(s.name, p.x, p.y - r - 12);
  }

  /** Попадает ли змея на экран хоть краем. */
  private near(s: Snake): boolean {
    const { cam, w, h } = this, hw = w / 2 / cam.z + 90, hh = h / 2 / cam.z + 90;
    return s.minX < cam.x + hw && s.maxX > cam.x - hw && s.minY < cam.y + hh && s.maxY > cam.y - hh;
  }

  private flyCrumbs(dt: number): void {
    this.crumbs = this.crumbs.filter((c) => (c.age += dt) < c.time && c.to.alive);
    for (const c of this.crumbs) {
      const k = (c.age / c.time) ** 2, x = c.x + (c.to.x - c.x) * k, y = c.y + (c.to.y - c.y) * k;
      if (!this.sees(x, y, 40)) continue;
      const { ctx } = this;
      if (Math.hypot(c.to.x - c.x, c.to.y - c.y) > radius(c.to.body[0]) + 40) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(c.to.x, c.to.y);
        ctx.strokeStyle = 'rgba(120,215,255,.55)';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
      this.ball(c.v, x, y, 0.72 - 0.25 * k, 1);
    }
  }

  private drawNotes(dt: number): void {
    const { ctx } = this;
    ctx.textAlign = 'center';
    this.notes = this.notes.filter((f) => (f.age += dt) < (f.big ? 1.8 : 1.3));
    for (const f of this.notes) {
      ctx.globalAlpha = Math.min(1, ((f.big ? 1.8 : 1.3) - f.age) * 2);
      ctx.font = `700 ${f.big ? 22 : 16}px Consolas, monospace`;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y - 36 - f.age * 34);
    }
    ctx.globalAlpha = 1;
  }
}

/** На сколько нарисованная голова отстаёт от настоящей между двумя шагами мира. */
const late = (s: Snake, alpha: number): number => (1 - alpha) * Math.hypot(s.x - s.x0, s.y - s.y0);
