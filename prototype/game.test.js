'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const G = require('./game.js');
const { build } = require('./build.js');

const empty = (cfg) => new G.World({ bots: 0, food: 0, ...cfg }, 5);
const put = (w, x, y, dir, values, name) => w.place(w.addSnake({ name }), x, y, dir, values);
const steps = (w, n) => { for (let i = 0; i < n; i++) w.step(); };
const foodValues = (w) => w.food.map((f) => f.v).sort((a, b) => a - b);

// Ставит жертву вдоль оси X и нападающего, который бьёт снизу ровно в клетку idx.
function flank(attacker, victim, idx, cfg) {
  const w = empty(cfg);
  const b = put(w, 0, 0, 0, victim, 'жертва');
  const a = put(w, 0, 0, -Math.PI / 2, attacker, 'нападающий');
  const reach = (G.radius(attacker[0]) + G.radius(victim[idx])) * 0.75;
  const drift = G.speedOf(victim[0], w.cfg) * G.DT;
  w.place(a, b.px[idx] + drift, b.py[idx] + reach + 2, -Math.PI / 2, attacker);
  return { w, a, b };
}
const until = (w, cond, max = 30) => { for (let i = 0; i < max && !cond(); i++) w.step(); assert.ok(cond(), 'не дождались'); };

test('index.html собран из свежих исходников', () => {
  const page = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').replace(/\r\n/g, '\n');
  assert.equal(page === build(), true, 'запусти node prototype/build.js');
  assert.ok(!page.includes('<script src='));
});

test('у всех одинаковая стартовая сумма', () => {
  const w = new G.World({ bots: 10 }, 3);
  w.keepBots();
  assert.equal(w.snakes.length, 10);
  for (const s of w.snakes) assert.equal(w.sum(s), 150);
  for (let k = 0; k < 50; k++) assert.equal(w.startValues().reduce((a, b) => a + b, 0), 150);
});

test('скорость: 100% до 10, 60% на 99', () => {
  const cfg = G.DEFAULTS;
  assert.equal(G.speedOf(1, cfg), cfg.speed);
  assert.equal(G.speedOf(10, cfg), cfg.speed);
  assert.ok(Math.abs(G.speedOf(99, cfg) - cfg.speed * 0.6) < 1e-9);
  assert.ok(G.speedOf(50, cfg) < G.speedOf(30, cfg));
});

test('списки сравниваются как в Python', () => {
  assert.ok(G.lexCompare([5], [4, 99]) > 0);
  assert.ok(G.lexCompare([5, 1], [5, 2]) < 0);
  assert.ok(G.lexCompare([5, 1], [5]) > 0);
  assert.equal(G.lexCompare([5, 1], [5, 1]), 0);
});

test('лоб в лоб: больший живёт бесплатно, меньший рассыпается', () => {
  const w = empty();
  const a = put(w, -60, 0, 0, [40, 5]);
  const b = put(w, 60, 0, Math.PI, [30, 90, 90]);
  until(w, () => !b.alive);
  assert.ok(a.alive);
  assert.equal(w.values(a)[0], 40);
  assert.equal(w.sum(a) + foodValues(w).reduce((x, y) => x + y, 0), 45 + 210);
});

test('лоб в лоб: полностью равные отскакивают', () => {
  const w = empty();
  const a = put(w, -60, 0, 0, [30, 5]);
  const b = put(w, 60, 0, Math.PI, [30, 5]);
  steps(w, 40);
  assert.ok(a.alive && b.alive);
  assert.ok(a.x < b.x && Math.hypot(a.x - b.x, a.y - b.y) > 60);
});

test('в бок, H > c: клетка уничтожена, хвост стал едой, голова потрачена', () => {
  const { w, a, b } = flank([40, 1], [50, 20, 12, 7, 8], 2);
  until(w, () => b.cells.length < 5);
  assert.ok(a.alive && b.alive);
  assert.deepEqual(w.values(b), [50, 20]);
  assert.equal(w.values(a)[0], 28);
  assert.equal(w.sum(a) + foodValues(w).reduce((x, y) => x + y, 0), 28 + 1 + 7 + 8);
});

test('в бок, H < c: нападающий умирает, жертва цела', () => {
  const { w, a, b } = flank([11, 2], [50, 20, 12, 7], 2);
  until(w, () => !a.alive);
  assert.deepEqual(w.values(b), [50, 20, 12, 7]);
  assert.deepEqual([a.death.why, a.death.mine, a.death.its], ['side', 11, 12]);
});

test('в бок, H = c: сгорают обе, нападающий живёт со следующей', () => {
  const { w, a, b } = flank([12, 33], [50, 20, 12, 7], 2);
  until(w, () => b.cells.length < 4);
  assert.ok(a.alive);
  assert.equal(w.values(a)[0], 33);
  assert.deepEqual(w.values(b), [50, 20]);
});

test('в бок, H = c последней клеткой: нападающий умирает', () => {
  const { w, a, b } = flank([12], [50, 20, 12, 7], 2);
  until(w, () => !a.alive);
  assert.equal(a.death.why, 'burn');
  assert.deepEqual(w.values(b), [50, 20]);
});

test('после укуса та же змея не убивает, пока идёт защита', () => {
  const { w, a, b } = flank([40, 1], [50, 45, 35, 7, 8], 2);
  until(w, () => b.cells.length < 5);
  assert.ok(a.cells[0].v < 45);
  steps(w, 10);
  assert.ok(a.alive);
});

test('два удара в один шаг применяются вместе, порядок змей не важен', () => {
  const run = (flip) => {
    const w = empty();
    const mk = [() => put(w, 0, 0, 0, [50, 20, 12, 7, 8, 9], 'b')];
    const side = (name, idx, sign, vals) => () => {
      const b = w.snakes.find((s) => s.name === 'b') || { px: [0, -33, -61, -87, -111], py: [0, 0, 0, 0, 0] };
      const reach = (G.radius(vals[0]) + G.radius([50, 20, 12, 7, 8, 9][idx])) * 0.75;
      put(w, b.px[idx] + 5, sign * (reach + 1), -sign * Math.PI / 2, vals, name);
    };
    mk[0]();
    side('c', 2, 1, [30, 3])();
    side('d', 4, -1, [31, 3])();
    if (flip) w.snakes.reverse();
    steps(w, 2);
    const by = (n) => w.values(w.snakes.find((s) => s.name === n));
    return { b: by('b'), c: by('c')[0], d: by('d')[0], food: w.food.length };
  };
  const one = run(false), two = run(true);
  assert.deepEqual(one, two);
  assert.deepEqual(one.b, [50, 20]);
  assert.equal(one.c, 18);
  assert.equal(one.d, 23);
});

test('край убивает, своё тело безопасно', () => {
  const w = empty({ arena: 400 });
  const s = put(w, 300, 0, 0, [20, 5, 5]);
  until(w, () => !s.alive, 60);
  assert.equal(s.death.why, 'edge');

  const w2 = empty();
  const t = put(w2, 0, 0, 0, Array(40).fill(99));
  for (let i = 0; i < 200; i++) { t.want = t.dir + 1; w2.step(); }
  assert.ok(t.alive);
  assert.equal(t.cells.length, 40);
});

test('быстрая голова не проскакивает сквозь тело между шагами', () => {
  const w = empty({ speed: 6000, arena: 100000 });
  const b = put(w, 0, 0, 0, [99, 99, 99, 99, 99, 99, 99, 99, 99, 99, 99]);
  const a = put(w, 0, 0, 0, [5]);
  w.place(a, -80, 100, -Math.PI / 2, [5]);
  w.step();
  assert.ok(a.y < -50 || !a.alive);
  assert.ok(!a.alive);
  assert.ok(b.alive);
});

test('еда липнет к хвосту, а во время метода ждёт', () => {
  const w = empty();
  const s = put(w, 0, 0, 0, [20, 5]);
  w.food.push({ x: 20, y: 0, v: 17 });
  w.cfg.food = 1;
  w.step();
  assert.deepEqual(w.values(s), [20, 5, 17]);
  w.cfg.cpu = 30;
  w.press(s, 'insertion');
  w.food.push({ x: s.x + 15, y: s.y, v: 9 });
  w.step();
  assert.equal(s.cells.length, 3);
  assert.deepEqual(s.pending, [9]);
  w.cfg.cpu = 3000;
  steps(w, 5);
  assert.equal(s.run, null);
  assert.deepEqual(w.values(s), [20, 17, 5, 9]);
});

test('методы делают то, что написано', () => {
  const result = (name, values) => {
    const w = empty({ cpu: 1e6 });
    const s = put(w, 0, 0, 0, values);
    w.press(s, name);
    w.compute(s);
    assert.equal(s.run, null);
    return { body: w.values(s), food: foodValues(w) };
  };
  assert.deepEqual(result('reload', [3, 9, 50, 7]).body, [50, 9, 3, 7]);
  assert.deepEqual(result('insertion', [3, 9, 50, 7, 9]).body, [50, 9, 9, 7, 3]);
  assert.deepEqual(result('reverse', [1, 2, 3, 4, 5]).body, [5, 4, 3, 2, 1]);
  assert.deepEqual(result('drop', [9, 8, 7, 6, 5, 4, 3, 2]), { body: [9, 8, 7, 6, 5, 4], food: [2, 3] });
  assert.deepEqual(result('drop', [9]).body, [9]);
});

test('такты совпадают с тем же кодом на Python', () => {
  // Эталон посчитан отдельным скриптом на Python: чтение 1, запись 2, остальное 1.
  const bodies = [[5], [3, 9], [9, 3], [12, 40, 7, 40, 99, 1, 23], [50, 40, 30, 20, 10, 45], Array.from({ length: 30 }, (_, i) => i + 1)];
  const want = {
    reload: [8, 14, 13, 40, 33, 182],
    insertion: [1, 22, 10, 207, 110, 7106],
    reverse: [5, 16, 16, 38, 38, 170],
  };
  for (const name of Object.keys(want)) assert.deepEqual(bodies.map((b) => G.estimate(name, b)), want[name], name);
});

test('процессор тратит ровно столько тактов в секунду, сколько задано', () => {
  const w = empty({ cpu: 300 });
  const s = put(w, 0, 0, 0, Array.from({ length: 30 }, (_, i) => i + 1));
  w.press(s, 'insertion');
  steps(w, 30);
  assert.ok(s.run.ticks > 290 && s.run.ticks <= 300, String(s.run.ticks));
});

test('тело ждёт, пока в копии временно другой набор', () => {
  const w = empty({ cpu: 30 });
  const s = put(w, 0, 0, 0, [1, 2, 3]);
  w.press(s, 'x', function* (a) {
    yield [1, 0];
    a.set(0, 3);
    yield [1, 0];
    a.set(2, 1);
    yield [1, 0];
  });
  w.step();
  assert.deepEqual(w.values(s), [1, 2, 3]);
  w.step();
  assert.deepEqual(w.values(s), [3, 2, 1]);
});

test('a[0] = 999 ничего не даёт, верный порядок до него остаётся', () => {
  const w = empty({ cpu: 3000 });
  const s = put(w, 0, 0, 0, [1, 2, 3]);
  w.press(s, 'x', function* (a) {
    yield [1, 0];
    a.swap(0, 2);
    yield [1, 0];
    a.set(0, 999);
  });
  w.step();
  assert.equal(s.run, null);
  assert.deepEqual(w.values(s), [3, 2, 1]);
  assert.equal(w.food.length, 0);
});

test('укус роняет метод у жертвы и у нападающего', () => {
  const { w, a, b } = flank([40, 1, 2], [50, 20, 12, 7, 8], 2, { cpu: 30 });
  w.press(a, 'insertion');
  w.press(b, 'insertion');
  until(w, () => b.cells.length < 5);
  assert.equal(a.run, null);
  assert.equal(b.run, null);
  assert.equal(a.lastRun.how, 'crash');
  assert.equal(b.lastRun.how, 'crash');
});

test('повторное нажатие прерывает и оставляет последний верный порядок', () => {
  const w = empty();
  const s = put(w, 0, 0, 0, [1, 2, 3, 4, 5, 6, 7, 8]);
  w.press(s, 'reverse');
  steps(w, 3);
  const mid = w.values(s);
  assert.notDeepEqual(mid, [1, 2, 3, 4, 5, 6, 7, 8]);
  w.press(s, 'reverse');
  assert.equal(s.run, null);
  steps(w, 10);
  assert.deepEqual(w.values(s), mid);
});

test('бесконечный цикл не вешает игру', () => {
  const w = empty();
  const s = put(w, 0, 0, 0, [1, 2]);
  w.press(s, 'x', function* () { for (;;) yield [1, 0]; });
  steps(w, 100);
  assert.ok(s.run && s.alive);
});

test('одно зерно даёт один и тот же бой, а числа всегда от 1 до 99', () => {
  const play = () => {
    const w = new G.World({ bots: 8 }, 42);
    for (let i = 0; i < 1500; i++) {
      w.step();
      for (const s of w.snakes) if (s.alive) {
        assert.ok(s.cells.length > 0);
        for (const c of s.cells) assert.ok(Number.isInteger(c.v) && c.v >= 1 && c.v <= 99);
      }
    }
    return JSON.stringify(w.snakes.map((s) => [s.name, w.values(s), s.x, s.y]));
  };
  assert.equal(play(), play());
});
