import { prizeOf, type Snake, type World } from '@slice/core';
import { el, put } from './dom.ts';
import { clock, score } from './text.ts';

/** Панель события: правило, сколько осталось и какая оценка у змеи сейчас. Одна висит над полем, вторая в редакторе. */
export class TrialPanel {
  private readonly box: HTMLElement;
  private readonly title = el('b');
  private readonly time = el('span', '', 'time');
  private readonly text = el('div');
  private readonly example = el('div', '', 'example');
  private readonly bar = el('div', '', 'bar');
  private readonly fill = el('i');
  private readonly need = el('u');
  private readonly mark = el('div', '', 'mark');
  private readonly prize = el('div', '', 'prize');

  constructor(box: HTMLElement) {
    this.box = box;
    const head = el('div', '', 'head');
    head.append(this.title, this.time);
    this.bar.append(this.fill, this.need);
    box.append(head, this.text, this.example, this.bar, this.mark, this.prize);
  }

  update(world: World, me: Snake): void {
    const { task, last } = world.trial, { box } = this, running = !!task && me.alive;
    box.hidden = !world.rules.trialTime;
    box.classList.toggle('hot', world.lastCall);
    this.example.hidden = !task;
    this.bar.hidden = this.mark.hidden = this.prize.hidden = !running;
    put(this.time, timeText(world));
    if (!task) {
      put(this.title, 'До события');
      put(this.text, last ? `Прошлое пережили ${last.passed} из ${last.passed + last.died}` : 'Придёт правило, и под него надо будет перестроить змею');
      return;
    }
    put(this.title, task.title);
    put(this.text, task.text);
    put(this.example, `Например: ${task.example}`);
    if (!running) return;
    const now = task.score(me.body), ok = now >= task.pass;
    this.fill.style.width = `${now * 100}%`;
    this.need.style.left = `${task.pass * 100}%`;
    this.bar.classList.toggle('ok', ok);
    put(this.mark, `Оценка ${score(now)}, надо ${score(task.pass)}. ` + (ok ? 'Держи так до конца' : world.lastCall ? 'Код закрыт, еда не липнет. Жми кнопку!' : 'Не наберёшь, умрёшь'));
    put(this.prize, `Награда: клеток на ${prizeOf(me.body, world.rules)}. Чем длиннее змея, тем больше`);
  }
}

/** Пока код открыт, важно, сколько осталось писать, а не сколько до суда. */
export function timeText({ trial: { task, left }, lastCall, rules }: World): string {
  return !task ? clock(left) : lastCall ? `суд через ${clock(left)}` : `на код ${clock(left - rules.trialRun)}`;
}

/** Что сказать об оценке после проверки метода. */
export function verdict(world: World, body: readonly number[]): string[] {
  const { task } = world.trial;
  if (!task) return [];
  const now = task.score(body);
  return [`Событие «${task.title}»: оценка станет ${score(now)}, надо ${score(task.pass)}. ${now >= task.pass ? `Пройдёшь, награда +${prizeOf(body, world.rules)}` : 'Не хватает'}`];
}
