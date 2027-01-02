import { compareBodies, radius, reachOf, sumOf, type GameEvent, type Snake, type World } from '@slice/core';
import { GLOW, beyond, pathAhead, type Game } from './game.ts';
import { makeSprites } from './sprites.ts';
import { cells } from './text.ts';

const GOOD = '#4be08a', BAD = '#ff4650', EVEN = '#ffe14b', SHIELD = '#b79bff';
/** На сколько секунд вперёд рисуем дугу, по которой поползёт голова. */
const AHEAD = 1.8;
/** Сколько точек поля видно поперёк обычного экрана, пока змея короткая. */
const WIDTH = 1450;
/** О чужих головах дальше этого стрелки молчат, а самих стрелок не больше стольких. */
const RADAR = 1500, ARROWS = 7;
/** Сколько секунд догорает клетка, съеденная рывком. */
const EMBER = 0.6;
const FONT = '"Segoe UI", system-ui, sans-serif';

/** Где клетка нарисована сейчас. Настоящее место может быть уже другим, картинка его догоняет. */
interface Cell { at: number; age: number; frame: number }
/** Число летит от места, где лежало, к голове. */
interface Crumb { v: number; x: number; y: number; to: Snake; age: number; time: number }
/** Клетка, которую съел рывок: догорает там, где был хвост. */
interface Ember { v: number; x: number; y: number; age: number }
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
  private embers: Ember[] = [];
  private notes: Note[] = [];
  private world!: World;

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
    this.embers = [];
    this.notes = [];
  }

  private say(text: string, x: number, y: number, color: string, big = false): void {
    this.notes.push({ text, x, y, color, big, age: 0 });
  }

  /** Превратить события шага в полёт еды и надписи. */
  show(game: Game, events: readonly GameEvent[]): void {
    const { me } = game;
    this.world = game.world;
    for (const e of events) {
      if (e.type === 'eat') {
        const { x, y, v } = e.food, far = Math.hypot(this.world.way(x, e.snake.x), this.world.way(y, e.snake.y));
        this.crumbs.push({ v, x, y, to: e.snake, age: 0, time: 0.1 + far / 700 });
      } else if (e.type === 'bite') {
        if (e.victim === me) this.say(`минус ${cells(e.lost)}`, me.x, me.y, '#ff6b78', true);
        else if (e.by === me) this.say(`откусил ${cells(e.lost)}`, me.x, me.y, GOOD, true);
      } else if (e.type === 'block') {
        if (e.victim === me) this.say('щит отбил удар', me.x, me.y, SHIELD, true);
        else if (e.by === me) this.say('попал в щит', me.x, me.y, SHIELD, true);
      } else if (e.type === 'burn') {
        this.embers.push({ v: e.v, x: e.x, y: e.y, age: 0 });
      } else if (e.type === 'run') {
        if (e.snake === me && e.end === 'crash') this.say('ConcurrentModificationException', me.x, me.y + 30, '#ff8d98');
      } else if (e.type === 'prize') {
        if (e.snake === me) this.say(`Прошёл событие! +${sumOf(e.cells)}`, me.x, me.y, GOOD, true);
      } else if (e.type === 'death' && e.death.by === me) this.say(`${e.snake.name}: конец`, e.snake.x, e.snake.y, EVEN, true);
    }
  }

  /** alpha: какая доля следующего шага уже прошла. want: куда рулит игрок, null, если не рулит. */
  draw(game: Game, alpha: number, dt: number, want: number | null): void {
    const { ctx, cam, w, h, dpr } = this, { world, me } = game;
    this.frame++;
    this.world = world;
    this.follow(game, alpha, dt);
    const z = cam.z * dpr, hw = w / 2 / cam.z, hh = h / 2 / cam.z;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0d111a';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(z, 0, 0, z, this.canvas.width / 2 - cam.x * z, this.canvas.height / 2 - cam.y * z);
    ctx.fillStyle = '#1e2637';
    const grid = 80;
    for (let x = Math.ceil((cam.x - hw) / grid) * grid; x < cam.x + hw; x += grid) {
      for (let y = Math.ceil((cam.y - hh) / grid) * grid; y < cam.y + hh; y += grid) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }

    for (const f of world.food) {
      const x = this.nearX(f.x), y = this.nearY(f.y);
      if (this.sees(x, y, 30)) this.ball(f.v, x, y, 0.72, 0.8);
    }
    if (me.alive) {
      this.magnet(game, alpha);
      if (want !== null) this.path(game, want, alpha);
    }
    this.drawEmbers(dt);
    for (const s of world.snakes) if (s.alive && s !== me) this.snake(game, s, alpha, dt, null);
    if (me.alive) this.snake(game, me, alpha, dt, want);
    this.flyCrumbs(dt);
    this.drawNotes(dt);
    for (const [id, c] of this.cells) if (c.frame !== this.frame) this.cells.delete(id);
    if (me.alive) this.arrows(game);
  }

  /** Поле повторяется, поэтому рисуем ту копию точки, которая ближе к камере. */
  private nearX(x: number): number { return this.cam.x + this.world.way(this.cam.x, x); }
  private nearY(y: number): number { return this.cam.y + this.world.way(this.cam.y, y); }

  // ------------------------------------------------------------ камера

  private follow(game: Game, alpha: number, dt: number): void {
    const { cam, w, h } = this, { world, me, over } = game;
    let who: Snake | undefined = me;
    if (!me.alive) {
      // после смерти смотрим на того, кто съел, до игры и если он умер на первого в таблице
      const by = over?.death.by;
      who = by?.alive ? by : world.ranking()[0];
    }
    if (who) {
      const p = world.pointBehind(who, late(who, alpha)), k = who === me ? 1 : 1 - Math.exp(-dt * 2.5);
      cam.x += world.way(cam.x, p.x) * k;
      cam.y += world.way(cam.y, p.y) * k;
    }
    // чем длиннее змея, тем дальше камера, но не дальше, чем поле начнёт повторяться на экране
    const long = Math.max(0.45, Math.min(w, h * 1.5) / WIDTH) / (1 + (who?.body.length ?? 10) / 220);
    const want = Math.max(long, Math.max(w, h) / (world.side * 0.9));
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
    const head = world.pointBehind(me, late(me, alpha)), x = this.nearX(head.x), y = this.nearY(head.y);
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
    const head = world.pointBehind(me, late(me, alpha)), dx = this.nearX(head.x) - me.x, dy = this.nearY(head.y) - me.y;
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
    if (s.dashing) this.flame(s, behind);
    if (world.rules.shield && s.keeper && s.body.length > 1) this.shield(s, behind);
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
      x = this.nearX(x);
      y = this.nearY(y);
      if (!this.sees(x, y, 40)) continue;
      this.ball(v, x, y, Math.min(1, 0.4 + c.age * 4), 1);
      if (mine) this.ring(x, y, r, 'rgba(255,255,255,.85)', 2);
      else if (H && i) this.ring(x, y, r, v <= H && world.covered(s, i) ? SHIELD : v < H ? GOOD : v === H ? EVEN : BAD, 2.5);
      else this.ring(x, y, r, 'rgba(0,0,0,.45)', 1.5);
      const lit = 1 - (world.time - (game.glow.get(id) ?? -1)) / GLOW;
      if (lit > 0) this.ring(x, y, r + 3, `rgba(255,255,255,${Math.min(1, lit)})`, 4);
    }

    const p = world.pointBehind(s, behind), r = radius(s.body[0]);
    p.x = this.nearX(p.x);
    p.y = this.nearY(p.y);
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
    const { cam, w, h, world } = this, hw = w / 2 / cam.z + 90, hh = h / 2 / cam.z + 90;
    return Math.abs(world.way(cam.x, (s.minX + s.maxX) / 2)) < hw + (s.maxX - s.minX) / 2
      && Math.abs(world.way(cam.y, (s.minY + s.maxY) / 2)) < hh + (s.maxY - s.minY) / 2;
  }

  /** Линия вдоль тела, from и to это расстояния за головой. */
  private trace(s: Snake, from: number, to: number, step: number, behind: number): void {
    const { ctx, world } = this;
    ctx.beginPath();
    let px = Infinity, py = Infinity;
    for (let at = from; at <= to; at += step) {
      const p = world.pointBehind(s, at + behind), x = this.nearX(p.x), y = this.nearY(p.y);
      // у шва поля соседние точки могут оказаться на разных краях, линию между ними не ведём
      if (Math.abs(x - px) + Math.abs(y - py) > step * 3) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      px = x;
      py = y;
    }
  }

  /** Огненная полоса под телом и за ним: издалека видно, кто идёт на рывке. */
  private flame(s: Snake, behind: number): void {
    const { ctx, world } = this;
    this.trace(s, 0, s.slot[s.slot.length - 1] + 70, 24, behind);
    const beat = 0.5 + 0.5 * Math.sin(world.time * 22 + s.id);
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const [width, alpha] of [[64 + beat * 10, 0.16], [46, 0.3]]) {
      ctx.lineWidth = width;
      ctx.strokeStyle = `rgba(255,${150 + Math.round(beat * 40)},50,${alpha})`;
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  /** Чехол вокруг клеток, которые закрыл щит. Клетка закрыта, если в чехле её середина, тогда и кольцо у неё его цвета. */
  private shield(s: Snake, behind: number): void {
    const { ctx, world } = this, last = s.body.length - 1, half = world.rules.shield / 2;
    /** Где лежит место между клетками: 2.5 это ровно между второй и третьей. */
    const slot = (i: number): number => {
      const k = Math.max(0.5, Math.min(last + 0.5, i)), lo = Math.floor(k);
      return s.slot[lo] + (lo < last ? s.slot[lo + 1] - s.slot[lo] : 2 * radius(s.body[last])) * (k - lo);
    };
    const from = slot(s.shieldAt - half), to = slot(s.shieldAt + half);
    ctx.lineJoin = 'round';
    for (const [edge, width, color] of [[0, 76, SHIELD], [4, 68, '#251c40']] as const) {
      const long = Math.max(1, to - from - 2 * edge), step = long / Math.ceil(long / 12);
      this.trace(s, from + edge, from + edge + long + 0.01, step, behind);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    }
  }

  private drawEmbers(dt: number): void {
    this.embers = this.embers.filter((e) => (e.age += dt) < EMBER);
    for (const e of this.embers) {
      const k = e.age / EMBER, x = this.nearX(e.x), y = this.nearY(e.y);
      if (!this.sees(x, y, 60)) continue;
      const { ctx } = this;
      ctx.beginPath();
      ctx.arc(x, y, radius(e.v) * (1 + k), 0, 7);
      ctx.fillStyle = `rgba(255,150,40,${0.45 * (1 - k)})`;
      ctx.fill();
      this.ball(e.v, x, y, 1 - 0.8 * k, 1 - k);
    }
  }

  private flyCrumbs(dt: number): void {
    this.crumbs = this.crumbs.filter((c) => (c.age += dt) < c.time && c.to.alive);
    for (const c of this.crumbs) {
      const k = (c.age / c.time) ** 2, tx = this.nearX(c.to.x), ty = this.nearY(c.to.y), dx = this.world.way(c.x, c.to.x), dy = this.world.way(c.y, c.to.y);
      const x = tx - dx * (1 - k), y = ty - dy * (1 - k);
      if (!this.sees(x, y, 40)) continue;
      const { ctx } = this;
      if (Math.hypot(dx, dy) > radius(c.to.body[0]) + 40) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(tx, ty);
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
      ctx.fillText(f.text, this.nearX(f.x), this.nearY(f.y) - 36 - f.age * 34);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------ что за экраном

  /**
   * Стрелки на чужие головы за краем экрана, рядом число этой головы. Красная сильнее тебя, зелёная слабее.
   * Чем ближе змея, тем стрелка крупнее, а если ползёт на тебя, вокруг неё пульсирует кольцо.
   */
  private arrows({ world, me }: Game): void {
    const { ctx, w, h, dpr } = this;

    ctx.setTransform(dpr, 0, 0, dpr, (w / 2) * dpr, (h / 2) * dpr);
    // слева и снизу панели, стрелки держатся правее и выше них
    const left = w > 720 ? w / 2 - 240 : w / 2 - 34, right = w / 2 - 34, top = h / 2 - 34, bottom = h / 2 - (w > 720 ? 90 : 150);
    for (const { snake: s, x, y, far, order, coming } of beyond(world, me, this.window, RADAR).slice(0, ARROWS).reverse()) {
      const k = Math.min(x < 0 ? left / -x : right / x, y < 0 ? top / -y : bottom / y);
      const px = x * k, py = y * k, a = Math.atan2(y, x), close = 1 - far / RADAR, size = 0.75 + close * 0.6;
      const color = order > 0 ? GOOD : order ? BAD : EVEN;
      // тёмный кружок, а не цветной, иначе его путают с едой
      const r = 15 * size, tip = r + 14 * size, wide = 0.6;
      ctx.globalAlpha = 0.6 + close * 0.4;
      ctx.beginPath();
      ctx.moveTo(px + Math.cos(a) * tip, py + Math.sin(a) * tip);
      ctx.lineTo(px + Math.cos(a - wide) * r, py + Math.sin(a - wide) * r);
      ctx.lineTo(px + Math.cos(a + wide) * r, py + Math.sin(a + wide) * r);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, r, 0, 7);
      ctx.fillStyle = '#080b12';
      ctx.fill();
      this.ring(px, py, r, color, 2.5);
      ctx.font = `700 ${r * 1.05}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = color;
      ctx.fillText(String(s.body[0]), px, py + r * 0.06);
      ctx.textBaseline = 'alphabetic';
      if (coming) {
        const beat = (performance.now() / 700) % 1;
        ctx.globalAlpha = (1 - beat) * 0.8;
        this.ring(px, py, r + 4 + beat * 12, color, 2);
      }
      ctx.globalAlpha = 1;
    }
  }

  /** Сколько точек поля сейчас видно поперёк и вдоль экрана. */
  get window(): { w: number; h: number } { return { w: this.w / this.cam.z, h: this.h / this.cam.z }; }
}

/** На сколько нарисованная голова отстаёт от настоящей между двумя шагами мира. */
const late = (s: Snake, alpha: number): number => (1 - alpha) * Math.hypot(s.x - s.x0, s.y - s.y0);
