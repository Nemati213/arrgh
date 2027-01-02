import { pointsOf, radius, reachOf, speedOf, ticksOf, turnOf, type Method } from '@slice/core';
import { $, el, put } from './dom.ts';
import type { Game } from './game.ts';
import { drawMap } from './map.ts';
import { METHODS } from './methods.ts';
import { TrialPanel } from './trial.ts';
import { END, big, percent, seconds, ticksText, titleOf } from './text.ts';

/** Числа обновляются пять раз в секунду, код каждый кадр. */
const EVERY = 0.2;
/** Дольше этого время метода не считаем: метод может и не кончиться. Около трёх минут. */
const MAX_TICKS = 30_000;
/** Столько первых мест видно в таблице, игрок виден всегда. */
const TOP = 8;
/** Сколько секунд гаснет строка кода, по которой прошёл метод. */
const FADE = 0.2;

const ROWS = { sum: 'Сумма', length: 'Длина', head: 'Голова', speed: 'Скорость', turn: 'Поворот', pull: 'Магнит', wait: 'Ждут конца метода' };

export class Hud {
  private readonly points = el('b', '0');
  private readonly rows = {} as Record<keyof typeof ROWS, HTMLElement>;
  private readonly keys: { button: HTMLElement; title: HTMLElement; time: HTMLElement }[] = [];
  private readonly dash = { button: el('button', '', 'dash'), time: el('small') };
  private readonly trial = new TrialPanel($('trial'));
  private readonly write = { button: el('button'), note: el('small') };
  /** Есть, только если в правилах включён щит. */
  private readonly shield: { button: HTMLElement; note: HTMLElement } | null = null;
  private readonly text = el('div', '', 'text');
  private readonly foot = el('div', '', 'foot');
  /** Чей код в панели и какая его строка подсвечена. */
  private shown: string | null = null;
  private lines: HTMLElement[] = [];
  private at = -1;
  private wait = 0;
  /** Чью цену считаем следующей: по одной за раз, на длинной змее это заметная работа. */
  private turn = -1;

  constructor(press: (button: number) => void, hold: (on: boolean) => void, code: (tab?: number) => void, shield: boolean) {
    $('code').append(this.text, this.foot);
    $('me').append('Очки', this.points);
    $('me').title = 'сумма, и за каждую клетку длины ещё немного сверху';
    for (const [key, title] of Object.entries(ROWS)) {
      const row = el('div', '', 'row'), value = el('span', '—');
      row.append(el('span', title), value);
      $('me').append(row);
      this.rows[key as keyof typeof ROWS] = value;
    }
    METHODS.forEach((_, i) => {
      const button = el('button'), title = el('span', '', 'title'), time = el('small');
      button.append(el('kbd', String(i + 1)), title, time);
      button.addEventListener('click', () => {
        press(i + 1);
        button.blur(); // иначе пробел нажмёт её ещё раз
      });
      $('keys').append(button);
      this.keys.push({ button, title, time });
    });
    const { button, time } = this.dash;
    button.append(el('kbd', 'Shift'), 'рывок', time);
    button.title = 'держи: вчетверо быстрее, но сгорает хвост';
    button.addEventListener('pointerdown', () => hold(true));
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, () => {
      hold(false);
      button.blur();
    });
    const { button: write, note } = this.write;
    write.append(el('kbd', 'Tab'), 'код', note);
    write.addEventListener('click', () => {
      code();
      write.blur();
    });
    $('keys').append(button, write);
    if (!shield) return;
    this.shield = { button: el('button', '', 'shield'), note: el('small') };
    this.shield.button.append(el('kbd', 'сам'), 'щит', this.shield.note);
    this.shield.button.addEventListener('click', () => {
      code(METHODS.length);
      this.shield!.button.blur();
    });
    $('keys').append(this.shield.button);
    $('keys').classList.add('more');
  }

  update(game: Game, dt: number, window: { w: number; h: number }): void {
    this.code(game);
    this.dash.button.classList.toggle('run', game.me.dashing);
    this.wait -= dt;
    if (this.wait > 0) return;
    this.wait = EVERY;
    this.numbers(game);
    this.top(game);
    this.trial.update(game.world, game.me);
    const shut = game.world.lastCall && game.me.alive;
    this.write.button.classList.toggle('shut', shut);
    put(this.write.note, shut ? 'закрыт до суда' : 'написать свой');
    this.guard(game);
    drawMap($('map') as HTMLCanvasElement, game, window);
  }

  /** Что делает код щита: его никто не запускает, поэтому иначе ошибку не заметить. */
  private guard({ me, world: { rules } }: Game): void {
    if (!this.shield) return;
    const { button, note } = this.shield, { pass, lastPass } = me, error = me.alive ? lastPass?.error : null, busy = me.alive && !!pass;
    // прошлый проход, а если нынешний тянется дольше секунды, то он
    const ticks = pass && pass.ticks > rules.cpu ? pass.ticks : lastPass?.ticks ?? 0;
    button.classList.toggle('run', busy && !error);
    button.classList.toggle('bad', !!error);
    button.title = error ? error.message : 'его ставит код: нажми, чтобы написать свой';
    put(note, error ? 'ошибка, стоит' : busy ? `думает ${seconds(ticks / rules.cpu)}` : 'рядом никого');
  }

  /** Обновить всё сразу, не дожидаясь очереди. */
  refresh(): void {
    this.wait = 0;
    this.turn = -1;
  }

  private code({ me, world, methods, lines, lastRun }: Game): void {
    const { run } = me, method: Method = run?.method ?? lastRun?.method ?? methods[0];
    if (this.shown !== method.code) {
      this.shown = method.code;
      this.lines = method.code.split('\n').map((text) => el('div', text || ' ', 'ln'));
      this.text.replaceChildren(...this.lines);
      this.at = -1;
    }
    const failed = !run && (lastRun?.end === 'crash' || lastRun?.end === 'error');
    this.lines.forEach((line, i) => {
      // текущая строка яркая, недавние гаснут: в цикле видно, по каким строкам он бегает
      const heat = run ? Math.max(0, 1 - (world.time - (lines[i] ?? -1)) / FADE) : 0;
      line.style.background = heat ? `rgba(70,112,190,${(heat * 0.3).toFixed(2)})` : '';
      line.classList.toggle('on', run?.op[1] === i);
      line.classList.toggle('bad', failed && lastRun!.line === i);
    });
    this.follow(run ? run.op[1] : failed ? lastRun!.line : -1);
    this.foot.classList.toggle('bad', failed);
    put(this.foot, run ? ticksText(run.ticks)
      : !lastRun ? 'Нажми 1, 2, 3 или 4'
      : failed ? lastRun.error?.message ?? END[lastRun.end]
      : `${END[lastRun.end]}: ${ticksText(lastRun.ticks)}, ${seconds(lastRun.ticks / world.rules.cpu)}`);
    this.keys.forEach(({ button }, i) => button.classList.toggle('run', !!run && run.method === me.buttons[i]));
  }

  /** Длинный код в панель не влезает, она едет за текущей строкой. */
  private follow(at: number): void {
    const line = this.lines[at], { text } = this;
    if (!line || at === this.at) return;
    this.at = at;
    const top = line.offsetTop - text.offsetTop, low = top + line.offsetHeight;
    if (top < text.scrollTop) text.scrollTop = top;
    else if (low > text.scrollTop + text.clientHeight) text.scrollTop = low - text.clientHeight;
  }

  private numbers({ me, methods, world: { rules } }: Game): void {
    this.keys.forEach(({ button, title }, i) => {
      const t = titleOf(methods[i]);
      put(title, t.title);
      button.title = t.hint;
    });
    if (!me.alive) return;
    const left = me.dashLeft(rules);
    put(this.dash.time, left ? `хватит на ${seconds(left)}` : 'сжигать нечего');
    const { rows } = this, H = me.body[0], pull = Math.round(reachOf(H, rules) - radius(H) - 14);
    put(this.points, big(pointsOf(me.body, rules)));
    put(rows.sum, String(me.sum));
    put(rows.length, String(me.body.length));
    put(rows.head, String(H));
    put(rows.speed, percent(speedOf(H, rules, me.dashing) / rules.speed));
    put(rows.turn, percent(turnOf(H, rules) / rules.turn));
    put(rows.pull, pull ? `+${pull}` : 'нет');
    put(rows.wait, String(me.pending.length));
    this.keys.forEach(({ time }, i) => {
      if (this.turn >= 0 && i !== this.turn) return;
      const ticks = ticksOf(methods[i], me.body, MAX_TICKS);
      put(time, (ticks < MAX_TICKS ? '≈ ' : 'дольше ') + seconds(ticks / rules.cpu));
    });
    this.turn = (this.turn + 1) % this.keys.length;
  }

  private top({ me, world }: Game): void {
    $('top').replaceChildren(...world.ranking().flatMap((s, i) => {
      if (i >= TOP && s !== me) return [];
      const row = el('div', '', s === me ? 'my' : '');
      row.append(el('span', `${i + 1}. ${s.name}`), el('span', big(world.points(s))));
      return [row];
    }));
  }
}

/** Окно поверх поля. Строка это абзац, массив это список. */
export function showScreen(title: string, parts: (string | string[])[], button: string, go: () => void, code: () => void): void {
  const ok = el('button', `${button} (пробел)`, 'btn'), write = el('button', 'Мой код (Tab)', 'btn');
  ok.addEventListener('click', go);
  write.addEventListener('click', () => {
    code();
    write.blur();
  });
  $('screen').replaceChildren(el('h1', title), ...parts.map((p) => {
    if (typeof p === 'string') return el('p', p);
    const list = el('ul');
    list.append(...p.map((text) => el('li', text)));
    return list;
  }), ok, write);
  $('screen').hidden = false;
}
export function hideScreen(): void { $('screen').hidden = true; }
