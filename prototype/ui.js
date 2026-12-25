// Страница прототипа: рисование, мышь, кнопки, ползунки. Правил здесь нет, они в game.js.
(function () {
  'use strict';
  const G = window.Slice;
  const $ = (id) => document.getElementById(id);
  const canvas = $('c'), ctx = canvas.getContext('2d');

  // ---------------------------------------------------------------- ползунки
  // имя, подпись, от, до, шаг, единица
  const SLIDERS = [
    ['cpu', 'Скорость процессора', 50, 3000, 50, ' такт/с'],
    ['speed', 'Скорость змей', 80, 400, 10, ''],
    ['slow99', 'Скорость при голове 99', 20, 100, 5, '%'],
    ['turn', 'Поворотливость', 1.5, 9, 0.5, ''],
    ['spend', 'Сколько теряет голова за укус', 0, 100, 5, '%'],
    ['grace', 'Защита после укуса', 0, 2, 0.1, ' с'],
    ['bots', 'Ботов', 0, 20, 1, ''],
    ['anger', 'Злость ботов', 0, 100, 5, '%'],
    ['food', 'Еды на поле', 50, 1000, 10, ''],
    ['foodSkew', 'Мелкость еды', 1, 4, 0.25, ''],
    ['foodLife', 'Сколько лежит еда', 10, 300, 10, ' с'],
    ['startSum', 'Стартовая сумма', 30, 600, 10, ''],
    ['arena', 'Радиус поля', 600, 3000, 100, ''],
  ];
  const STORE = 'slice-proto-2'; // новый ключ, чтобы старые сохранённые числа не перебили новые
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(STORE)) || {}; } catch { /* начнём с обычных чисел */ }
  const cfg = { ...G.DEFAULTS };
  for (const [k, , lo, hi] of SLIDERS) if (typeof saved[k] === 'number') cfg[k] = Math.min(hi, Math.max(lo, saved[k]));

  const world = new G.World(cfg, (Math.random() * 1e9) | 0);
  const refresh = [];
  for (const [key, title, lo, hi, step, unit] of SLIDERS) {
    const label = document.createElement('label'), head = document.createElement('span');
    const out = document.createElement('output'), input = document.createElement('input');
    head.append(title, out);
    Object.assign(input, { type: 'range', min: lo, max: hi, step });
    const show = () => { input.value = world.cfg[key]; out.textContent = world.cfg[key] + unit; };
    input.addEventListener('input', () => {
      world.cfg[key] = Number(input.value);
      show();
      try { localStorage.setItem(STORE, JSON.stringify(world.cfg)); } catch { /* не страшно */ }
    });
    input.addEventListener('change', () => input.blur());
    label.append(head, input);
    $('sliders').append(label);
    refresh.push(show);
    show();
  }
  $('reset').onclick = (e) => {
    Object.assign(world.cfg, G.DEFAULTS);
    try { localStorage.removeItem(STORE); } catch { /* не страшно */ }
    refresh.forEach((f) => f());
    e.target.blur();
  };
  $('copy').onclick = (e) => {
    const text = SLIDERS.map(([k, title, , , , unit]) =>
      `${title}: ${world.cfg[k]}${unit}${world.cfg[k] === G.DEFAULTS[k] ? '' : ` (было ${G.DEFAULTS[k]})`}`).join('\n');
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    e.target.textContent = ok ? 'Готово' : 'Не вышло';
    setTimeout(() => { e.target.textContent = 'Скопировать'; }, 1200);
    e.target.blur();
  };

  // ---------------------------------------------------------------- управление
  const me = world.addSnake({ name: 'ты', player: true });
  let mouse = { x: 1, y: 0 }, paused = true, started = false, screenAt = 0;

  canvas.addEventListener('pointermove', (e) => { mouse = { x: e.clientX - innerWidth / 2, y: e.clientY - innerHeight / 2 }; });
  canvas.addEventListener('pointerdown', (e) => { mouse = { x: e.clientX - innerWidth / 2, y: e.clientY - innerHeight / 2 }; });

  const buttons = G.KEYS.map((name, i) => {
    const b = document.createElement('button'), kbd = document.createElement('kbd'), small = document.createElement('small');
    kbd.textContent = i + 1;
    b.append(kbd, G.METHODS[name].title, small);
    b.title = G.METHODS[name].hint;
    b.onclick = () => { use(i); b.blur(); };
    $('keys').append(b);
    return { b, small };
  });
  function use(i) { if (!paused && me.alive) world.press(me, G.KEYS[i]); }

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const digit = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
    if (digit) use(digit[1] - 1);
    else if (e.code === 'Space' || e.code === 'Enter') {
      if ($('screen').hidden) return;
      e.preventDefault();
      if (performance.now() - screenAt > 350) go();
    } else if ((e.code === 'KeyP' || e.code === 'Escape') && started && me.alive) {
      if (paused) go(); else pause();
    }
  });
  addEventListener('blur', () => { if (started && me.alive && !paused) pause(); });

  // ---------------------------------------------------------------- экраны
  function screen(title, parts, button) {
    const box = $('screen');
    box.textContent = '';
    const h = document.createElement('h1');
    h.textContent = title;
    box.append(h);
    for (const p of parts) {
      const el = document.createElement(Array.isArray(p) ? 'ul' : 'p');
      if (Array.isArray(p)) for (const t of p) { const li = document.createElement('li'); li.textContent = t; el.append(li); }
      else el.textContent = p;
      box.append(el);
    }
    const b = document.createElement('button');
    b.className = 'btn';
    b.textContent = button + ' (пробел)';
    b.onclick = go;
    box.append(b);
    box.hidden = false;
    screenAt = performance.now();
  }
  function go() {
    if (!me.alive) { world.spawn(me); floats.length = 0; }
    started = true;
    paused = false;
    $('screen').hidden = true;
  }
  function pause() {
    paused = true;
    screen('Пауза', ['Числа можно крутить справа в ползунках, они действуют сразу на всех.'], 'Дальше');
  }
  const people = (s) => s.name;
  function deathText({ why, by, mine, its }) {
    if (why === 'edge') return 'Ты врезался в край поля.';
    if (why === 'burn') return 'Ты укусил равную клетку последней своей. Сгорели обе.';
    if (why === 'side') return `Ты укусил клетку ${its} (${people(by)}), а голова у тебя была ${mine}. Кусать можно только то, что меньше.`;
    if (mine === its) return `Лоб в лоб с «${people(by)}». Головы равны (${mine}), но дальше тело у него сильнее.`;
    return `Лоб в лоб с «${people(by)}»: голова ${its} против твоей ${mine}.`;
  }

  // ---------------------------------------------------------------- рисование
  let W = 0, HH = 0, dpr = 1;
  const SPR = 3; // запас чёткости
  const sprites = [];
  const HEAT = [[1, 38, 70, 140], [25, 104, 62, 160], [50, 196, 56, 92], [75, 240, 118, 46], [99, 255, 216, 74]];
  function heat(v) {
    let i = 1;
    while (i < HEAT.length - 1 && v > HEAT[i][0]) i++;
    const a = HEAT[i - 1], b = HEAT[i], k = (v - a[0]) / (b[0] - a[0]);
    return `rgb(${[1, 2, 3].map((n) => Math.round(a[n] + (b[n] - a[n]) * k)).join(',')})`;
  }
  for (let v = 1; v <= 99; v++) {
    const r = G.radius(v), s = document.createElement('canvas');
    s.width = s.height = Math.ceil((r + 1) * 2 * SPR);
    const g = s.getContext('2d');
    g.scale(SPR, SPR);
    g.translate(r + 1, r + 1);
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fillStyle = heat(v);
    g.fill();
    g.fillStyle = v > 72 ? '#1a1208' : '#fff';
    g.font = `700 ${r * (v > 9 ? 1.02 : 1.2)}px "Segoe UI", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(v, 0, r * 0.06);
    sprites[v] = s;
  }
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth;
    HH = innerHeight;
    canvas.width = W * dpr;
    canvas.height = HH * dpr;
  }
  addEventListener('resize', resize);
  resize();

  const cam = { x: 0, y: 0, z: 1 };
  const floats = [];
  const say = (text, x, y, color, big) => floats.push({ text, x, y, color, big, age: 0 });

  function ball(v, x, y, scale, alpha) {
    const r = (G.radius(v) + 1) * scale;
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprites[v], x - r, y - r, r * 2, r * 2);
    ctx.globalAlpha = 1;
  }
  function ring(x, y, r, color, width) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function drawSnake(s, late, dt, seen) {
    const H = me.alive ? me.cells[0].v : 0, hint = $('hint').checked && me.alive && s !== me;
    const k = 1 - Math.exp(-dt * 13);
    const spots = [];
    for (let i = 0; i < s.cells.length; i++) {
      const c = s.cells[i], goal = s.slot[i];
      if (c.at === undefined) c.at = goal;
      const off = goal - c.at;
      c.at += off * k;
      const far = Math.abs(off) < 1 ? 0 : Math.sign(off) * Math.min(34, Math.abs(off) * 0.5);
      const p = world.posAt(s, c.at + late);
      let x = p.x, y = p.y;
      if (far) {
        // прыгающая клетка обходит остальных сбоку: вперёд с одной стороны, назад с другой
        const q = world.posAt(s, c.at + late + 6), a = Math.atan2(p.y - q.y, p.x - q.x) + Math.PI / 2;
        x += Math.cos(a) * far;
        y += Math.sin(a) * far;
      }
      spots.push([c, x, y]);
    }
    for (let i = spots.length - 1; i >= 0; i--) {
      const [c, x, y] = spots[i], r = G.radius(c.v);
      if (!seen(x, y, 40)) continue;
      ball(c.v, x, y, 1, 1);
      if (s === me) ring(x, y, r, 'rgba(255,255,255,.85)', 2);
      else if (hint && i > 0) ring(x, y, r, c.v < H ? '#4be08a' : c.v === H ? '#ffe14b' : 'rgba(255,70,80,.95)', 2.5);
      else ring(x, y, r, 'rgba(0,0,0,.45)', 1.5);
      const glow = 1 - (world.t - c.flash) / 0.22;
      if (glow > 0) ring(x, y, r + 3, `rgba(255,255,255,${Math.min(1, glow)})`, 4);
    }
    // глаза и имя
    const p = world.posAt(s, late), r = G.radius(s.cells[0].v);
    if (!seen(p.x, p.y, 90)) return;
    for (const side of [-0.55, 0.55]) {
      const ex = p.x + Math.cos(s.dir + side) * r, ey = p.y + Math.sin(s.dir + side) * r;
      ctx.beginPath();
      ctx.arc(ex, ey, 5, 0, 7);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ex + Math.cos(s.dir) * 1.8, ey + Math.sin(s.dir) * 1.8, 2.6, 0, 7);
      ctx.fillStyle = '#000';
      ctx.fill();
    }
    if (s !== me) {
      ctx.font = '600 13px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(223,229,240,.85)';
      ctx.fillText(s.name, p.x, p.y - r - 12);
      if (hint) {
        const cmp = G.lexCompare(world.values(me), world.values(s));
        ring(p.x, p.y, r + 1, cmp > 0 ? '#4be08a' : cmp ? 'rgba(255,70,80,.95)' : '#ffe14b', 3);
      }
    }
  }

  function draw(alpha, dt) {
    if (me.alive) {
      const p = world.posAt(me, (1 - alpha) * me.moved);
      cam.x = p.x;
      cam.y = p.y;
    }
    const want = Math.max(0.45, Math.min(W, HH * 1.5) / 1150) / (1 + (me.alive ? me.cells.length : 10) / 220);
    cam.z += (want - cam.z) * Math.min(1, dt * 2);
    const z = cam.z * dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0c0f16';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(z, 0, 0, z, canvas.width / 2 - cam.x * z, canvas.height / 2 - cam.y * z);
    const hw = W / 2 / cam.z, hh = HH / 2 / cam.z;
    const seen = (x, y, m) => Math.abs(x - cam.x) < hw + m && Math.abs(y - cam.y) < hh + m;

    ctx.fillStyle = '#1b2231';
    const G0 = 80;
    for (let x = Math.ceil((cam.x - hw) / G0) * G0; x < cam.x + hw; x += G0) {
      for (let y = Math.ceil((cam.y - hh) / G0) * G0; y < cam.y + hh; y += G0) ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    ring(0, 0, world.cfg.arena, '#d23c4c', 8);

    for (const f of world.food) if (seen(f.x, f.y, 30)) ball(f.v, f.x, f.y, 0.72, 0.8);
    for (const s of world.snakes) if (s.alive && s !== me) drawSnake(s, (1 - alpha) * s.moved, dt, seen);
    if (me.alive) drawSnake(me, (1 - alpha) * me.moved, dt, seen);

    ctx.textAlign = 'center';
    for (let i = floats.length - 1; i >= 0; i--) {
      const f = floats[i];
      f.age += dt;
      const life = f.big ? 1.8 : 1.1;
      if (f.age > life) { floats.splice(i, 1); continue; }
      ctx.globalAlpha = Math.min(1, (life - f.age) * 2);
      ctx.font = `700 ${f.big ? 22 : 16}px Consolas, monospace`;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y - 36 - f.age * 34);
      ctx.globalAlpha = 1;
    }
  }

  // ---------------------------------------------------------------- подписи поверх поля
  function setText(el, text) { if (el.textContent !== text) el.textContent = text; }
  const rows = {};
  (function buildMe() {
    const b = document.createElement('b');
    rows.sum = b;
    $('me').append('Сумма', b);
    for (const [k, t] of [['len', 'Длина'], ['head', 'Голова'], ['speed', 'Скорость'], ['wait', 'Ждут конца метода']]) {
      const row = document.createElement('div'), a = document.createElement('span'), v = document.createElement('span');
      row.className = 'row';
      a.textContent = t;
      row.append(a, v);
      $('me').append(row);
      rows[k] = v;
    }
    for (const el of Object.values(rows)) el.textContent = '—';
  })();

  let codeOf = null, codeLines = [], codeFoot = null;
  function showCode(name) {
    if (codeOf === name) return;
    codeOf = name;
    const box = $('code');
    box.textContent = '';
    codeLines = G.METHODS[name].code.map((t) => {
      const d = document.createElement('div');
      d.className = 'ln';
      d.textContent = t;
      box.append(d);
      return d;
    });
    codeFoot = document.createElement('div');
    box.append(codeFoot);
  }
  const secs = (ticks) => { const s = ticks / world.cfg.cpu; return (s < 10 ? s.toFixed(1) : Math.round(s)).toString().replace('.', ',') + ' с'; };

  let hudAt = 0;
  function hud(now) {
    const run = me.alive ? me.run : null, last = me.lastRun;
    showCode(run ? run.name : last ? last.name : 'reload');
    const crashed = !run && last && last.how === 'crash';
    const line = run ? run.op[1] : crashed ? last.line : -1;
    codeLines.forEach((d, i) => { d.className = 'ln' + (i !== line ? '' : crashed ? ' bad' : ' on'); });
    codeFoot.className = 'foot' + (crashed ? ' bad' : '');
    setText(codeFoot, run ? `${run.ticks} тактов`
      : !last ? 'Нажми 1, 2, 3 или 4'
      : crashed ? 'ConcurrentModificationException'
      : `${last.how === 'done' ? 'Готово' : 'Прервано'}: ${last.ticks} тактов, ${secs(last.ticks)}`);
    buttons.forEach(({ b }, i) => b.classList.toggle('run', !!run && run.name === G.KEYS[i]));

    if (now - hudAt < 200) return;
    hudAt = now;
    if (me.alive) {
      const values = world.values(me);
      setText(rows.sum, String(world.sum(me)));
      setText(rows.len, String(values.length));
      setText(rows.head, String(values[0]));
      setText(rows.speed, Math.round(G.speedOf(values[0], world.cfg) / world.cfg.speed * 100) + '%');
      setText(rows.wait, String(me.pending.length));
      buttons.forEach(({ small }, i) => {
        const ticks = G.estimate(G.KEYS[i], values);
        setText(small, ticks / world.cfg.cpu < 0.05 ? 'мгновенно' : '≈ ' + secs(ticks));
      });
    }
    const top = world.ranking(), box = $('top');
    box.textContent = '';
    top.forEach((s, i) => {
      if (i > 7 && s !== me) return;
      const d = document.createElement('div'), a = document.createElement('span'), v = document.createElement('span');
      a.textContent = `${i + 1}. ${s.name}`;
      v.textContent = world.sum(s);
      if (s === me) d.className = 'my';
      d.append(a, v);
      box.append(d);
    });
  }

  function takeEvents() {
    for (const e of world.events) {
      if (e.type === 'cut') {
        if (e.s === me) say(`−${e.lost} клеток`, e.x, e.y, '#ff6b78', true);
        else if (e.by === me) say(`откусил ${e.lost}`, e.x, e.y, '#4be08a', true);
      } else if (e.type === 'run' && e.how === 'crash' && e.s === me) {
        say('ConcurrentModificationException', me.x, me.y - 26, '#ff8d98', false);
      } else if (e.type === 'dead') {
        if (e.s === me) {
          const f = me.final;
          screen('Тебя больше нет', [
            deathText(e.info),
            `Сумма ${f.sum}, лучшая за жизнь ${me.best}. Прожил ${Math.round(f.life)} с, укусов: ${me.bites}, убийств: ${me.kills}.`,
          ], 'Ещё раз');
        } else if (e.info.by === me) say(`${e.s.name}: конец`, e.s.x, e.s.y, '#ffe14b', true);
      }
    }
    world.events.length = 0;
  }

  // ---------------------------------------------------------------- цикл
  let last = performance.now(), acc = 0;
  function frame(now) {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    if (!paused) {
      acc += dt;
      while (acc >= G.DT) {
        acc -= G.DT;
        if (me.alive && Math.hypot(mouse.x, mouse.y) > 8) me.want = Math.atan2(mouse.y, mouse.x);
        world.step();
      }
      takeEvents();
    }
    draw(acc / G.DT, paused ? 0 : dt);
    hud(now);
    requestAnimationFrame(frame);
  }

  $('panel').open = innerWidth > 1150;
  for (let i = 0; i < 30; i++) world.step();
  world.events.length = 0;
  screen('Слайс, прототип', [
    'Ты змея из чисел. Рули мышкой, собирай числа, они липнут к хвосту.',
    [
      'Кусай чужие змеи в бок. Можно только клетки меньше твоей головы (зелёные). Красные тебя убьют.',
      'После укуса голова уменьшается на откушенное, а чужой хвост рассыпается едой.',
      'Лоб в лоб побеждает большая голова.',
      'Крупная голова сильнее, но медленнее. Край поля убивает, своё тело нет.',
    ],
    'Кнопки 1–4 запускают методы, они перестраивают тело прямо на ходу. 1: самую крупную в голову. 2: сортировка. 3: разворот. 4: сброс хвоста. P: пауза.',
  ], 'Играть');
  requestAnimationFrame(frame);

  window.proto = { world, me, cam }; // для отладки из консоли
})();
