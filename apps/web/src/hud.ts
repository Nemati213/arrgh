import { radius, reachOf, speedOf, turnOf, type Method } from '@slice/core';
import { METHODS, ticksOf, type Game } from './game.ts';
import { drawMap } from './map.ts';
import { END, TITLES, percent, seconds, ticksText } from './text.ts';

const $ = (id: string): HTMLElement => document.getElementById(id)!;
/** Числа обновляются пять раз в секунду, код каждый кадр. */
const EVERY = 0.2;
/** Дольше этого время метода не считаем: метод может и не кончиться. Около трёх минут. */
const MAX_TICKS = 30_000;
/** Столько первых мест видно в таблице, игрок виден всегда. */
const TOP = 8;
/** Сколько секунд гаснет строка кода, по которой прошёл метод. */
const FADE = 0.2;

// Всё пишется через textContent: имена и код когда-нибудь будут чужими.
function el(tag: string, text = '', className = ''): HTMLElement {
  const e = document.createElement(tag);
  e.textContent = text;
  e.className = className;
  return e;
}
function put(e: HTMLElement, text: string): void { if (e.textContent !== text) e.textContent = text; }

const ROWS = { length: 'Длина', head: 'Голова', speed: 'Скорость', turn: 'Поворот', pull: 'Магнит', wait: 'Ждут конца метода' };

export class Hud {
  private readonly sum = el('b', '0');
  private readonly rows = {} as Record<keyof typeof ROWS, HTMLElement>;
  private readonly keys: { button: HTMLElement; time: HTMLElement }[] = [];
  private readonly dash = { button: el('button', '', 'dash'), time: el('small') };
  private readonly foot = el('div', '', 'foot');
  private shown: string | null = null;
  private lines: HTMLElement[] = [];
  private wait = 0;
  /** Чью цену считаем следующей: по одной за раз, на длинной змее это заметная работа. */
  private turn = -1;

  constructor(press: (button: number) => void, hold: (on: boolean) => void) {
    $('me').append('Сумма', this.sum);
    for (const [key, title] of Object.entries(ROWS)) {
      const row = el('div', '', 'row'), value = el('span', '—');
      row.append(el('span', title), value);
      $('me').append(row);
      this.rows[key as keyof typeof ROWS] = value;
    }
    METHODS.forEach((m, i) => {
      const button = el('button'), time = el('small'), { title, hint } = TITLES[m.name];
      button.append(el('kbd', String(i + 1)), title, time);
      button.title = hint;
      button.addEventListener('click', () => {
        press(i + 1);
        button.blur(); // иначе пробел нажмёт её ещё раз
      });
      $('keys').append(button);
      this.keys.push({ button, time });
    });
    const { button, time } = this.dash;
    button.append(el('kbd', 'Shift'), 'рывок', time);
    button.title = 'держи: вчетверо быстрее, но сгорает хвост';
    button.addEventListener('pointerdown', () => hold(true));
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, () => {
      hold(false);
      button.blur();
    });
    $('keys').append(button);
  }

  update(game: Game, dt: number, window: { w: number; h: number }): void {
    this.code(game);
    this.dash.button.classList.toggle('run', game.me.dashing);
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = EVERY;
    this.numbers(game);
    this.top(game);
    drawMap($('map') as HTMLCanvasElement, game, window);
  }

  /** Обновить всё сразу, не дожидаясь очереди. */
  refresh(): void {
    this.wait = 0;
    this.turn = -1;
  }

  private code({ me, world, lines, lastRun }: Game): void {
    const { run } = me, method: Method = run?.method ?? lastRun?.method ?? METHODS[0];
    if (this.shown !== method.name) {
      this.shown = method.name;
      this.lines = method.code.split('\n').map((text) => el('div', text, 'ln'));
      $('code').replaceChildren(...this.lines, this.foot);
    }
    const failed = !run && (lastRun?.end === 'crash' || lastRun?.end === 'error');
    this.lines.forEach((line, i) => {
      // текущая строка яркая, недавние гаснут: в цикле видно, по каким строкам он бегает
      const heat = run ? Math.max(0, 1 - (world.time - (lines[i] ?? -1)) / FADE) : 0;
      line.style.background = heat ? `rgba(70,112,190,${(heat * 0.3).toFixed(2)})` : '';
      line.classList.toggle('on', run?.op[1] === i);
      line.classList.toggle('bad', failed && lastRun!.line === i);
    });
    this.foot.classList.toggle('bad', failed);
    put(this.foot, run ? ticksText(run.ticks)
      : !lastRun ? 'Нажми 1, 2, 3 или 4'
      : failed ? lastRun.error?.message ?? END[lastRun.end]
      : `${END[lastRun.end]}: ${ticksText(lastRun.ticks)}, ${seconds(lastRun.ticks / world.rules.cpu)}`);
    this.keys.forEach(({ button }, i) => button.classList.toggle('run', !!run && run.method === me.buttons[i]));
  }

  private numbers({ me, world: { rules } }: Game): void {
    if (!me.alive) return;
    const left = me.dashLeft(rules);
    put(this.dash.time, left ? `хватит на ${seconds(left)}` : 'сжигать нечего');
    const { rows } = this, H = me.body[0], pull = Math.round(reachOf(H, rules) - radius(H) - 14);
    put(this.sum, String(me.sum));
    put(rows.length, String(me.body.length));
    put(rows.head, String(H));
    put(rows.speed, percent(speedOf(H, rules, me.dashing) / rules.speed));
    put(rows.turn, percent(turnOf(H, rules) / rules.turn));
    put(rows.pull, pull ? `+${pull}` : 'нет');
    put(rows.wait, String(me.pending.length));
    this.keys.forEach(({ time }, i) => {
      if (this.turn >= 0 && i !== this.turn) return;
      const ticks = ticksOf(METHODS[i], me.body, MAX_TICKS);
      put(time, (ticks < MAX_TICKS ? '≈ ' : 'дольше ') + seconds(ticks / rules.cpu));
    });
    this.turn = (this.turn + 1) % this.keys.length;
  }

  private top({ me, world }: Game): void {
    $('top').replaceChildren(...world.ranking().flatMap((s, i) => {
      if (i >= TOP && s !== me) return [];
      const row = el('div', '', s === me ? 'my' : '');
      row.append(el('span', `${i + 1}. ${s.name}`), el('span', String(s.sum)));
      return [row];
    }));
  }
}

/** Окно поверх поля. Строка это абзац, массив это список. */
export function showScreen(title: string, parts: (string | string[])[], button: string, go: () => void): void {
  const ok = el('button', `${button} (пробел)`, 'btn');
  ok.addEventListener('click', go);
  $('screen').replaceChildren(el('h1', title), ...parts.map((p) => {
    if (typeof p === 'string') return el('p', p);
    const list = el('ul');
    list.append(...p.map((text) => el('li', text)));
    return list;
  }), ok);
  $('screen').hidden = false;
}
export function hideScreen(): void { $('screen').hidden = true; }
