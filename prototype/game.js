// Прототип этапа 0, на выброс. Правила, методы и боты. Без браузера: страница и тесты берут одно и то же.
(function (root) {
  'use strict';

  const DT = 1 / 30;
  const TAU = Math.PI * 2;

  // Всё, что здесь лежит, вынесено в ползунки.
  const DEFAULTS = {
    cpu: 150,       // тактов в секунду, у всех одинаково
    speed: 190,     // скорость при голове до 10
    slow99: 60,     // % скорости при голове 99
    turn: 4.5,      // поворот, радиан в секунду
    spend: 100,     // сколько % от откушенной клетки теряет голова
    grace: 0.5,     // сколько секунд после укуса та же змея тебе не опасна
    bots: 9,
    anger: 50,      // насколько боты любят кусаться
    food: 250,
    foodLife: 60,   // сколько секунд в среднем лежит еда, иначе поле зарастает мелочью
    foodSkew: 2,    // 1 это поровну крупной и мелкой, больше значит мельче
    startSum: 150,
    arena: 900,     // на десятерых, как 800 на восьмерых в packages/core
  };

  const radius = (v) => 12 + 16 * Math.pow(v / 99, 0.7);
  const gap = (v, w) => 0.85 * (radius(v) + radius(w));
  const TOUCH = 0.75; // круги должны заметно наехать друг на друга

  function speedOf(head, cfg) {
    const k = Math.min(1, Math.max(0, (head - 10) / 89));
    return cfg.speed * (1 - k * (1 - cfg.slow99 / 100));
  }

  // Как сравниваются списки в Python.
  function lexCompare(a, b) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
    return a.length - b.length;
  }

  function makeRng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const angleDiff = (a, b) => {
    let d = (a - b) % TAU;
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    return d;
  };

  // Ближайшая к точке c точка отрезка p→q: доля пути и расстояние.
  function segPoint(px, py, qx, qy, cx, cy) {
    const dx = qx - px, dy = qy - py;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.min(1, Math.max(0, ((cx - px) * dx + (cy - py) * dy) / len2)) : 0;
    return { t, d: Math.hypot(px + dx * t - cx, py + dy * t - cy) };
  }

  // ---------------------------------------------------------------- методы
  // Каждый yield это [цена в тактах, номер строки кода, индексы, на которые смотрим].
  // Действие после yield происходит, только когда цена оплачена.
  const METHODS = {
    reload: {
      title: 'reload', hint: 'крупную в голову',
      code: [
        'def reload(a):',
        '    best = 0',
        '    for i in range(1, len(a)):',
        '        if a[i] > a[best]:',
        '            best = i',
        '    a[0], a[best] = a[best], a[0]',
      ],
      *gen(a) {
        yield [1, 1];
        let best = 0;
        yield [1, 2];
        for (let i = 1; i < a.length; i++) {
          yield [2, 2];
          yield [3, 3, i, best];
          if (a.get(i) > a.get(best)) {
            yield [1, 4];
            best = i;
          }
        }
        yield [6, 5, 0, best];
        a.swap(0, best);
      },
    },
    insertion: {
      title: 'вставками', hint: 'по убыванию',
      code: [
        'def insertion(a):',
        '    for i in range(1, len(a)):',
        '        j = i',
        '        while j > 0 and a[j - 1] < a[j]:',
        '            a[j - 1], a[j] = a[j], a[j - 1]',
        '            j -= 1',
      ],
      *gen(a) {
        yield [1, 1];
        for (let i = 1; i < a.length; i++) {
          yield [2, 1];
          yield [1, 2];
          let j = i;
          for (;;) {
            if (j <= 0) { yield [2, 3]; break; }
            yield [6, 3, j - 1, j];
            if (!(a.get(j - 1) < a.get(j))) break;
            yield [8, 4, j - 1, j];
            a.swap(j - 1, j);
            yield [2, 5];
            j--;
          }
        }
      },
    },
    reverse: {
      title: 'разворот', hint: 'хвост вперёд',
      code: [
        'def reverse(a):',
        '    i, j = 0, len(a) - 1',
        '    while i < j:',
        '        a[i], a[j] = a[j], a[i]',
        '        i += 1',
        '        j -= 1',
      ],
      *gen(a) {
        yield [4, 1];
        let i = 0, j = a.length - 1;
        for (;;) {
          yield [1, 2];
          if (!(i < j)) break;
          yield [6, 3, i, j];
          a.swap(i, j);
          yield [2, 4];
          i++;
          yield [2, 5];
          j--;
        }
      },
    },
    drop: {
      title: 'сброс хвоста', hint: 'минус четверть',
      code: [
        'def drop(a):',
        '    for _ in range(len(a) // 4):',
        '        a.pop()',
      ],
      *gen(a) {
        yield [2, 1];
        for (let k = a.length >> 2; k > 0; k--) {
          yield [2, 1];
          yield [1, 2, a.length - 1];
          a.pop();
        }
      },
    },
  };
  const KEYS = ['reload', 'insertion', 'reverse', 'drop'];

  // Рабочая копия. delta считает, на сколько набор чисел отличается от тела.
  class Copy {
    constructor(values) {
      this.v = values.slice();
      this.delta = new Map();
      this.off = 0;
      this.dirty = false;
    }
    get length() { return this.v.length; }
    get(i) { return this.v[i]; }
    bump(v, by) {
      const old = this.delta.get(v) || 0, now = old + by;
      this.delta.set(v, now);
      if (!old && now) this.off++;
      if (old && !now) this.off--;
      this.dirty = true;
    }
    set(i, v) { this.bump(this.v[i], -1); this.v[i] = v; this.bump(v, 1); }
    swap(i, j) {
      const t = this.v[i];
      this.v[i] = this.v[j];
      this.v[j] = t;
      this.dirty = true;
    }
    pop() { const v = this.v.pop(); this.bump(v, -1); return v; }
    get sameSet() { return this.off === 0; }
    get hasExtra() { for (const d of this.delta.values()) if (d > 0) return true; return false; }
  }

  // Сколько тактов займёт метод на таком теле.
  function estimate(name, values) {
    let ticks = 0;
    for (const op of METHODS[name].gen(new Copy(values))) ticks += op[0];
    return ticks;
  }

  // ---------------------------------------------------------------- боты
  const TACTICS = {
    hunter: { title: 'Охотник', food: 1, bite: 3 },
    collector: { title: 'Сборщик', food: 2.5, bite: 0.4 },
    sorter: { title: 'Сортировщик', food: 2, bite: 1.5 },
    tail: { title: 'Хвостоед', food: 1.2, bite: 2.5, onlyTail: true },
  };
  const TACTIC_LIST = Object.keys(TACTICS);

  function think(w, s) {
    const cfg = w.cfg, tac = TACTICS[s.tactic], H = s.cells[0].v, VIEW = 520;
    let bestW = 0, tx = 0, ty = 0;
    // Внутрь круга разворота не довернуть, иначе бот вечно кружит вокруг такой цели.
    const turnR = speedOf(H, cfg) / cfg.turn, side = s.dir + Math.PI / 2;
    const cx = Math.cos(side) * turnR, cy = Math.sin(side) * turnR, blind = turnR - 22;
    const consider = (weight, x, y) => {
      const d = Math.hypot(x - s.x, y - s.y);
      if (d > VIEW) return;
      if (Math.hypot(x - s.x - cx, y - s.y - cy) < blind || Math.hypot(x - s.x + cx, y - s.y + cy) < blind) return;
      const turn = Math.cos(angleDiff(Math.atan2(y - s.y, x - s.x), s.dir));
      const score = weight * (1.3 + turn) / (d + 70);
      if (score > bestW) { bestW = score; tx = x; ty = y; }
    };
    for (const f of w.food) consider(tac.food * Math.sqrt(f.v), f.x, f.y);

    const threats = [];
    let hunted = false;
    const biteK = tac.bite * cfg.anger / 50;
    const mySpeed = speedOf(H, cfg);
    for (const e of w.snakes) {
      if (e === s || !e.alive) continue;
      const n = e.cells.length;
      const dHead = Math.hypot(e.x - s.x, e.y - s.y);
      if (dHead > VIEW + e.slot[n - 1]) continue;
      const beatsMe = lexCompare(w.values(e), w.values(s)) > 0;
      if (dHead < 300) {
        if (beatsMe) {
          hunted = true;
          threats.push(e.x + Math.cos(e.dir) * 50, e.y + Math.sin(e.dir) * 50, 95);
        } else if (biteK) consider(biteK * Math.sqrt(w.sum(e)) * 0.5, e.x, e.y);
      }
      let tailSum = 0;
      const eSpeed = speedOf(e.cells[0].v, cfg);
      for (let i = n - 1; i >= 1; i--) {
        const c = e.cells[i].v, d = Math.hypot(e.px[i] - s.x, e.py[i] - s.y);
        if (c >= H) {
          if (d < 260) threats.push(e.px[i], e.py[i], radius(c) + radius(H) + 6);
        } else if (biteK && d < VIEW && !(tac.onlyTail && i < n * 0.66)) {
          // клетка уползает вперёд по телу, целимся туда, где она будет
          const p = w.posAt(e, Math.max(0, e.slot[i] - eSpeed * d / mySpeed));
          consider(biteK * Math.sqrt(tailSum + 1), p.x, p.y);
        }
        tailSum += c;
      }
    }

    let desired = bestW ? Math.atan2(ty - s.y, tx - s.x) : s.want + (w.rng() - 0.5);
    desired += (w.rng() - 0.5) * 0.25;
    let best = -Infinity;
    for (let k = -10; k <= 10; k++) {
      const a = desired + k * 0.3;
      let score = Math.cos(k * 0.3) - 0.15 * Math.abs(angleDiff(a, s.dir));
      for (const reach of [35, 75, 125]) {
        // первые шаги змея ещё доворачивает, поэтому близкую точку берём между курсами
        const b = reach < 50 ? s.dir + angleDiff(a, s.dir) * 0.5 : a;
        const x = s.x + Math.cos(b) * reach, y = s.y + Math.sin(b) * reach;
        if (Math.hypot(x, y) > cfg.arena - 45) score -= 500 / reach;
        for (let i = 0; i < threats.length; i += 3) {
          if (Math.hypot(threats[i] - x, threats[i + 1] - y) < threats[i + 2]) { score -= 200 / reach; break; }
        }
      }
      if (score > best) { best = score; s.want = a; }
    }

    if (s.run || s.cells.length < 2) return;
    let max = 0, sorted = true;
    s.cells.forEach((c, i) => {
      if (c.v > max) max = c.v;
      if (i && s.cells[i - 1].v < c.v) sorted = false;
    });
    if (s.tactic === 'sorter') {
      if (s.cells.length > 45) w.press(s, 'drop');
      else if (!sorted) w.press(s, 'insertion');
    } else if (s.tactic === 'collector') {
      if (hunted && H < max * 0.7) w.press(s, 'reload');
      else if (!hunted && H > 45 && s.cells[s.cells.length - 1].v < 25) w.press(s, 'reverse');
    } else if (H < max * 0.6) w.press(s, 'reload');
  }

  // ---------------------------------------------------------------- поле
  class World {
    constructor(cfg, seed = 1) {
      this.cfg = Object.assign({}, DEFAULTS, cfg);
      this.rng = makeRng(seed);
      this.t = 0;
      this.tick = 0;
      this.snakes = [];
      this.food = [];
      this.events = [];
      this.nextId = 1;
    }

    values(s) { return s.cells.map((c) => c.v); }
    sum(s) { let n = 0; for (const c of s.cells) n += c.v; return n; }

    // --- появление
    addSnake(opts = {}) {
      const s = {
        id: this.nextId++, name: opts.name || 'змея', tactic: opts.tactic || null, player: !!opts.player,
        alive: false, cells: [], pending: [], run: null, lastRun: null, safe: new Map(),
        x: 0, y: 0, px0: 0, py0: 0, dir: 0, want: 0, dist: 0, moved: 0, path: [], slot: [], px: [], py: [],
        bornAt: 0, deadAt: -99, bounceUntil: 0, bites: 0, kills: 0, best: 0,
      };
      this.snakes.push(s);
      return s;
    }

    // Ставит змею прямой линией головой в точку x, y.
    place(s, x, y, dir, values) {
      s.cells = values.map((v) => ({ v, flash: -9 }));
      Object.assign(s, {
        alive: true, x, y, px0: x, py0: y, dir, want: dir, moved: 0, pending: [], run: null, lastRun: null,
        bornAt: this.t, bounceUntil: 0, bites: 0, kills: 0, best: 0,
      });
      s.safe.clear();
      let len = 0;
      for (let i = 1; i < values.length; i++) len += gap(values[i - 1], values[i]);
      len += 60;
      s.dist = len;
      s.path = [
        { x: x - Math.cos(dir) * len, y: y - Math.sin(dir) * len, d: 0 },
        { x, y, d: len },
      ];
      this.layout(s);
      return s;
    }

    startValues() {
      const out = [];
      let left = Math.round(this.cfg.startSum);
      while (left > 0) {
        const v = Math.min(left, 3 + Math.floor(this.rng() * 38));
        out.push(v);
        left -= v;
      }
      return out;
    }

    spawn(s) {
      let best = null, bestD = -1;
      for (let k = 0; k < 24; k++) {
        const a = this.rng() * TAU, r = Math.sqrt(this.rng()) * this.cfg.arena * 0.8;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        let d = 1e9;
        for (const e of this.snakes) {
          if (!e.alive) continue;
          for (let i = 0; i < e.px.length; i += 2) d = Math.min(d, Math.hypot(e.px[i] - x, e.py[i] - y));
        }
        if (d > bestD) { bestD = d; best = { x, y, dir: a + Math.PI / 2 }; }
      }
      return this.place(s, best.x, best.y, best.dir, this.startValues());
    }

    keepBots() {
      const bots = this.snakes.filter((s) => s.tactic);
      const need = Math.round(this.cfg.bots);
      for (let i = bots.length; i < need; i++) {
        const tactic = TACTIC_LIST[i % TACTIC_LIST.length];
        const same = Math.floor(i / TACTIC_LIST.length) + 1;
        this.spawn(this.addSnake({ tactic, name: TACTICS[tactic].title + ' ' + same }));
      }
      for (const s of bots.slice(need)) this.snakes.splice(this.snakes.indexOf(s), 1);
      for (const s of bots.slice(0, need)) if (!s.alive && this.t - s.deadAt > 2) this.spawn(s);
    }

    keepFood() {
      const { food, foodSkew, foodLife, arena } = this.cfg;
      for (let n = Math.floor((this.food.length * DT) / foodLife + this.rng()); n > 0 && this.food.length; n--) {
        const i = Math.floor(this.rng() * this.food.length);
        this.food[i] = this.food[this.food.length - 1];
        this.food.pop();
      }
      if (this.food.length > food + 700) this.food.splice(0, this.food.length - food - 700);
      this.food = this.food.filter((f) => Math.hypot(f.x, f.y) < arena);
      while (this.food.length < food) {
        const a = this.rng() * TAU, r = Math.sqrt(this.rng()) * arena * 0.96;
        this.food.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, v: 1 + Math.floor(99 * Math.pow(this.rng(), foodSkew)) });
      }
    }

    dropFood(x, y, v) {
      const a = this.rng() * TAU, r = this.rng() * 22;
      this.food.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, v });
    }

    // --- геометрия
    posAt(s, behind) {
      const p = s.path, d = s.dist - behind;
      if (d <= p[0].d) return p[0];
      let lo = 0, hi = p.length - 1;
      if (d >= p[hi].d) return p[hi];
      while (hi - lo > 1) {
        const m = (lo + hi) >> 1;
        if (p[m].d <= d) lo = m; else hi = m;
      }
      const k = (d - p[lo].d) / (p[hi].d - p[lo].d);
      return { x: p[lo].x + (p[hi].x - p[lo].x) * k, y: p[lo].y + (p[hi].y - p[lo].y) * k };
    }

    layout(s) {
      const n = s.cells.length;
      s.slot.length = s.px.length = s.py.length = n;
      let at = 0;
      for (let i = 0; i < n; i++) {
        if (i) at += gap(s.cells[i - 1].v, s.cells[i].v);
        const p = this.posAt(s, at);
        s.slot[i] = at;
        s.px[i] = p.x;
        s.py[i] = p.y;
      }
    }

    move(s) {
      if (this.t < s.bounceUntil) s.want = s.dir;
      const max = this.cfg.turn * DT;
      s.dir += Math.max(-max, Math.min(max, angleDiff(s.want, s.dir)));
      const step = speedOf(s.cells[0].v, this.cfg) * DT;
      s.px0 = s.x;
      s.py0 = s.y;
      s.x += Math.cos(s.dir) * step;
      s.y += Math.sin(s.dir) * step;
      s.moved = step;
      s.dist += step;
      s.path.push({ x: s.x, y: s.y, d: s.dist });
      const keep = s.dist - s.slot[s.slot.length - 1] - 500;
      if (s.path.length > 60 && s.path[40].d < keep) s.path.splice(0, 40);
      this.layout(s);
    }

    // --- выполнение методов
    // Та же кнопка прерывает, другая прерывает и запускает своё.
    press(s, name, gen) {
      if (!s.alive) return;
      const was = s.run && s.run.name;
      if (s.run) this.endRun(s, 'stopped');
      if (was === name) return;
      const copy = new Copy(this.values(s));
      s.run = { name, copy, gen: (gen || METHODS[name].gen)(copy), op: null, budget: 0, ticks: 0 };
      this.advance(s);
    }

    advance(s) {
      const run = s.run, r = run.gen.next();
      if (run.copy.dirty) {
        run.copy.dirty = false;
        if (run.copy.sameSet) this.takeOrder(s, run.copy.v);
      }
      if (r.done) return this.finishRun(s);
      run.op = r.value;
      for (let k = 2; k < run.op.length; k++) {
        const c = s.cells[run.op[k]];
        if (c) c.flash = this.t;
      }
    }

    // Тело принимает порядок копии. Клетки остаются теми же, чтобы было видно, кто куда прыгнул.
    takeOrder(s, order) {
      const out = new Array(order.length), rest = new Map();
      s.cells.forEach((c, i) => {
        if (order[i] === c.v) out[i] = c;
        else if (rest.has(c.v)) rest.get(c.v).push(c);
        else rest.set(c.v, [c]);
      });
      for (let i = 0; i < order.length; i++) if (!out[i]) out[i] = rest.get(order[i]).shift();
      const left = [];
      for (const list of rest.values()) left.push(...list);
      s.cells = out;
      return left;
    }

    finishRun(s) {
      const copy = s.run.copy;
      if (!copy.sameSet && !copy.hasExtra && copy.length) {
        const where = new Map(s.cells.map((c, i) => [c, i]));
        for (const c of this.takeOrder(s, copy.v)) this.dropFood(s.px[where.get(c)], s.py[where.get(c)], c.v);
        this.layout(s);
      }
      this.endRun(s, 'done');
    }

    endRun(s, how) {
      const run = s.run;
      s.run = null;
      s.lastRun = { name: run.name, how, ticks: run.ticks, line: run.op ? run.op[1] : 0, at: this.t };
      for (const v of s.pending) s.cells.push({ v, flash: -9 });
      s.pending = [];
      this.events.push({ type: 'run', how, s });
    }

    compute(s) {
      const run = s.run;
      run.budget += this.cfg.cpu * DT;
      while (s.run === run && run.budget >= run.op[0]) {
        run.budget -= run.op[0];
        run.ticks += run.op[0];
        this.advance(s);
      }
    }

    // --- столкновения: сначала найти все, потом применить
    collide() {
      const cfg = this.cfg, dead = new Map(), cuts = new Map(), heads = new Map(), met = new Set();
      const live = this.snakes.filter((s) => s.alive).filter((s) => {
        if (Math.hypot(s.x, s.y) + radius(s.cells[0].v) * 0.5 < cfg.arena) return true;
        dead.set(s, { why: 'edge' });
        return false;
      });
      const safe = (a, b) => (a.safe.get(b.id) || 0) > this.t;
      const kill = (s, info) => { if (!dead.has(s)) dead.set(s, info); };

      for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
        const a = live[i], b = live[j], ha = a.cells[0].v, hb = b.cells[0].v;
        const near = segPoint(a.px0 - b.px0, a.py0 - b.py0, a.x - b.x, a.y - b.y, 0, 0).d;
        if (near > (radius(ha) + radius(hb)) * TOUCH) continue;
        met.add(a.id + ':' + b.id).add(b.id + ':' + a.id);
        const cmp = lexCompare(this.values(a), this.values(b));
        if (cmp > 0) kill(b, { why: 'head', by: a, mine: hb, its: ha });
        else if (cmp < 0) kill(a, { why: 'head', by: b, mine: ha, its: hb });
        else if (!safe(a, b)) {
          for (const [p, q] of [[a, b], [b, a]]) {
            p.dir = Math.atan2(p.y - q.y, p.x - q.x);
            p.safe.set(q.id, this.t + 0.8);
            p.bounceUntil = this.t + 0.4;
          }
        }
      }

      const hits = [];
      for (const a of live) {
        const ra = radius(a.cells[0].v);
        let hit = null;
        for (const b of live) {
          if (a === b || safe(a, b) || met.has(a.id + ':' + b.id)) continue;
          for (let i = 1; i < b.cells.length; i++) {
            const { t, d } = segPoint(a.px0, a.py0, a.x, a.y, b.px[i], b.py[i]);
            if (d > (ra + radius(b.cells[i].v)) * TOUCH) continue;
            if (!hit || t < hit.t || (t === hit.t && d < hit.d)) hit = { a, b, i, t, d };
          }
        }
        if (hit) hits.push(hit);
      }
      for (const { a, b, i } of hits) {
        const H = a.cells[0].v, c = b.cells[i].v;
        if (H < c) { kill(a, { why: 'side', by: b, mine: H, its: c }); continue; }
        if (!cuts.has(b)) cuts.set(b, { gone: new Set(), by: a });
        cuts.get(b).gone.add(i);
        heads.set(a, H === c ? 0 : Math.max(1, H - Math.round(c * cfg.spend / 100)));
        a.safe.set(b.id, this.t + cfg.grace);
        a.bites++;
      }

      for (const [b, cut] of cuts) {
        const from = Math.min(...cut.gone);
        const lost = b.cells.length - from;
        for (let i = from; i < b.cells.length; i++) {
          if (!cut.gone.has(i)) this.dropFood(b.px[i], b.py[i], b.cells[i].v);
        }
        b.cells.length = from;
        this.events.push({ type: 'cut', s: b, by: cut.by, lost, x: b.px[from], y: b.py[from] });
      }
      for (const [a, now] of heads) {
        if (now) a.cells[0].v = now; else a.cells.shift();
        if (!a.cells.length) kill(a, { why: 'burn' });
      }
      for (const s of new Set([...cuts.keys(), ...heads.keys()])) {
        if (s.run && !dead.has(s)) this.endRun(s, 'crash');
      }
      for (const [s, info] of dead) this.die(s, info);
      for (const s of live) if (s.alive) this.layout(s);
    }

    die(s, info) {
      s.cells.forEach((c, i) => this.dropFood(s.px[i], s.py[i], c.v));
      for (const v of s.pending) this.dropFood(s.x, s.y, v);
      s.final = { sum: this.sum(s), len: s.cells.length, life: this.t - s.bornAt };
      s.alive = false;
      s.run = null;
      s.pending = [];
      s.deadAt = this.t;
      s.death = info;
      if (info.by) info.by.kills++;
      this.events.push({ type: 'dead', s, info });
    }

    eat() {
      for (const s of this.snakes) {
        if (!s.alive) continue;
        const r = radius(s.cells[0].v) + 14;
        for (let i = this.food.length - 1; i >= 0; i--) {
          const f = this.food[i];
          if (Math.abs(f.x - s.x) > 60 || Math.abs(f.y - s.y) > 60 || Math.hypot(f.x - s.x, f.y - s.y) > r) continue;
          this.food[i] = this.food[this.food.length - 1];
          this.food.pop();
          if (s.run) s.pending.push(f.v);
          else s.cells.push({ v: f.v, flash: this.t });
        }
        this.layout(s);
        s.best = Math.max(s.best, this.sum(s));
      }
    }

    step() {
      this.t += DT;
      this.tick++;
      this.keepBots();
      this.keepFood();
      for (const s of this.snakes) if (s.alive && s.tactic && (this.tick + s.id) % 5 === 0) think(this, s);
      for (const s of this.snakes) if (s.alive && s.run) this.compute(s);
      for (const s of this.snakes) if (s.alive) this.move(s);
      this.collide();
      this.eat();
    }

    ranking() {
      return this.snakes.filter((s) => s.alive).sort((a, b) => this.sum(b) - this.sum(a));
    }
  }

  const api = { DT, DEFAULTS, METHODS, KEYS, TACTICS, TACTIC_LIST, World, Copy, radius, gap, speedOf, lexCompare, estimate, angleDiff };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Slice = api;
})(this);
