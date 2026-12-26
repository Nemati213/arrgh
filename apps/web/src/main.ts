import { DT } from '@slice/core';
import { Game } from './game.ts';
import { Hud, hideScreen, showScreen } from './hud.ts';
import { deathText, lifeText } from './text.ts';
import { View } from './view.ts';

/** menu: игрок ещё не вышел на поле. dead: съели, поле живёт дальше. На паузе всё стоит. */
type State = 'menu' | 'play' | 'pause' | 'dead';

const canvas = document.getElementById('field') as HTMLCanvasElement;
// ?seed=5 повторяет то же поле с теми же ботами
const fixed = Number(new URLSearchParams(location.search).get('seed'));
const newGame = (): Game => new Game(fixed || Math.floor(Math.random() * 2 ** 32));

let game = newGame(), state: State = 'menu', button = 0, screenAt = 0;
let mouse = { x: 1, y: 0 };
const view = new View(canvas);
const hud = new Hud(press);

function press(n: number): void { if (state === 'play') button = n; }

// ---------------------------------------------------------------- экраны

function screen(title: string, parts: (string | string[])[], ok: string): void {
  showScreen(title, parts, ok, go);
  screenAt = performance.now();
}

function go(): void {
  if (state === 'play') return;
  if (state !== 'pause') {
    // первый раз все начинают равными, а после смерти возвращаешься на то же поле
    if (state === 'menu') game = newGame();
    game.join();
    view.jumpTo(game.me);
    hud.refresh();
    button = 0;
  }
  state = 'play';
  hideScreen();
}

function pause(): void {
  if (state !== 'play') return;
  state = 'pause';
  screen('Пауза', ['Поле ждёт тебя.'], 'Дальше');
}

// ---------------------------------------------------------------- управление

function aim(e: PointerEvent): void { mouse = { x: e.clientX - innerWidth / 2, y: e.clientY - innerHeight / 2 }; }
canvas.addEventListener('pointermove', aim);
canvas.addEventListener('pointerdown', aim);

addEventListener('keydown', (e) => {
  if (e.repeat) return;
  const digit = /^(?:Digit|Numpad)([1-4])$/.exec(e.code);
  if (digit) press(Number(digit[1]));
  else if (e.code === 'Space' || e.code === 'Enter') {
    if (state === 'play') return;
    e.preventDefault();
    if (performance.now() - screenAt > 350) go(); // чтобы не проскочить экран смерти случайно
  } else if (e.code === 'KeyP' || e.code === 'Escape') {
    if (state === 'pause') go(); else pause();
  }
});
addEventListener('blur', pause);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
addEventListener('resize', () => view.resize());

// ---------------------------------------------------------------- цикл

let last = performance.now(), left = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)), { me } = game;
  last = now;
  const want = Math.hypot(mouse.x, mouse.y) > 8 ? Math.atan2(mouse.y, mouse.x) : me.dir;
  if (state !== 'pause') {
    left += dt;
    for (; left >= DT; left -= DT) {
      view.show(game, game.step({ dir: want, button }));
      button = 0;
    }
    if (state === 'play' && game.over) {
      state = 'dead';
      screen('Тебя больше нет', [deathText(game.over.death), lifeText(game.over)], 'Ещё раз');
    }
  }
  view.draw(game, left / DT, state === 'pause' ? 0 : dt, state === 'play' ? want : null);
  hud.update(game, dt, view.window);
  requestAnimationFrame(frame);
}

screen('Слайс', [
  'Ты змея из чисел. Рули мышкой, собирай числа, они липнут к хвосту.',
  [
    'Кусай чужих в бок, но только клетки меньше твоей головы: они в зелёном кольце. Красные тебя убьют.',
    'Укус тратит голову, зато весь чужой хвост после него становится едой.',
    'Лоб в лоб побеждает большая голова.',
    'Крупная голова медленная и плохо поворачивает. Точки впереди показывают, куда ты успеешь довернуть.',
    'Голова мельче 15 притягивает еду из голубого круга.',
    'У поля нет края, а своё тело тебя не убивает.',
    'Стрелки у края экрана показывают чужие головы: красная сильнее тебя, зелёная слабее. Стрелка пульсирует, если змея ползёт на тебя.',
  ],
  'Кнопки 1–4 запускают код, который перестраивает тело прямо на ходу: крупную в голову, сортировка, разворот, сброс хвоста. P ставит паузу.',
], 'Играть');
requestAnimationFrame(frame);

// заглянуть в бой из консоли, в собранной странице этого нет
if (import.meta.env.DEV) Object.assign(window, { slice: { get game() { return game; }, get state() { return state; }, view } });
