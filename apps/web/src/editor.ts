import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands';
import { pythonLanguage } from '@codemirror/lang-python';
import { HighlightStyle, bracketMatching, indentOnInput, indentUnit, syntaxHighlighting } from '@codemirror/language';
import type { Foe, Keeper, Method } from '@slice/core';
import { EditorState, StateEffect, StateField, type Extension } from '@codemirror/state';
import { Decoration, EditorView, GutterMarker, drawSelection, gutter, keymap, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { $, el } from './dom.ts';
import type { Game } from './game.ts';
import { KEEPER, METHODS, check, checkKeeper, type MyMethods, type Slot } from './methods.ts';
import { checkText, keeperText, titleOf } from './text.ts';
import { TrialPanel, verdict } from './trial.ts';

/** На чём проверять метод, пока своей змеи нет. */
const SAMPLE = [12, 40, 7, 63, 5, 99, 1, 23, 38, 15];

// ---------------------------------------------------------------- пометки на строках

/** bad: строка с ошибкой. ticks: сколько тактов съела каждая строка на проверке. */
interface Marks { bad: number; ticks: readonly number[] }
const NONE: Marks = { bad: -1, ticks: [] };
const setMarks = StateEffect.define<Marks>();
const marks = StateField.define<Marks>({
  create: () => NONE,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setMarks)) return e.value;
    return tr.docChanged ? NONE : value; // текст уже другой, старые такты к нему не относятся
  },
  provide: (field) => EditorView.decorations.from(field, ({ bad }) => (view) => {
    const { doc } = view.state;
    return bad < 0 ? Decoration.none : Decoration.set(Decoration.line({ class: 'cm-bad' }).range(doc.line(Math.min(bad + 1, doc.lines)).from));
  }),
});

class Ticks extends GutterMarker {
  readonly n: number;
  constructor(n: number) { super(); this.n = n; }
  override eq(other: Ticks): boolean { return other.n === this.n; }
  override toDOM(): Node { return document.createTextNode(String(this.n)); }
}
const ticksGutter = gutter({
  class: 'cm-ticks',
  side: 'after',
  lineMarker(view, line) {
    const n = view.state.field(marks).ticks[view.state.doc.lineAt(line.from).number - 1];
    return n ? new Ticks(n) : null;
  },
  lineMarkerChange: (u) => u.startState.field(marks) !== u.state.field(marks),
  initialSpacer: () => new Ticks(10000),
});

const colors = HighlightStyle.define([
  { tag: [tags.keyword, tags.operatorKeyword, tags.controlKeyword, tags.definitionKeyword], color: '#7fb0ff' },
  { tag: [tags.number, tags.bool, tags.null], color: '#ffb86b' },
  { tag: tags.string, color: '#8fd6a0' },
  { tag: tags.comment, color: '#7d889e', fontStyle: 'italic' },
  { tag: tags.function(tags.definition(tags.variableName)), color: '#ffe14b' },
]);

// ---------------------------------------------------------------- окно

/** Редактор кода: четыре вкладки, по одной на кнопку, а если в правилах есть щит, то ещё его. Всё набранное сразу сохраняется. */
export class Editor {
  private readonly mine: MyMethods;
  private readonly slots: readonly Slot<Method | Keeper>[];
  private readonly game: () => Game;
  private readonly trial: TrialPanel;
  private readonly view: EditorView;
  private readonly states: EditorState[];
  private readonly tabs: HTMLElement[];
  private readonly foot = el('div', '', 'foot');
  private readonly again = el('button', 'Вернуть готовый', 'btn');
  private readonly done = el('button', '', 'btn');
  private tab = 0;

  constructor(mine: MyMethods, game: () => Game, close: () => void) {
    this.mine = mine;
    this.slots = game().world.rules.shield ? [...mine.slots, mine.shield] : mine.slots;
    this.game = game;
    const setup: Extension = [
      lineNumbers(), ticksGutter, marks, history(), drawSelection(), indentOnInput(), bracketMatching(),
      indentUnit.of('    '), EditorState.tabSize.of(4), pythonLanguage, syntaxHighlighting(colors),
      EditorView.theme({}, { dark: true }),
      EditorView.contentAttributes.of({ 'aria-label': 'Код метода на Python' }),
      keymap.of([{ key: 'Mod-Enter', run: () => (this.check(), true) }, indentWithTab, ...defaultKeymap, ...historyKeymap]),
      EditorView.updateListener.of((u) => { if (u.docChanged) this.typed(); }),
    ];
    this.states = this.slots.map((s) => EditorState.create({ doc: s.text, extensions: setup }));
    this.tabs = this.slots.map((_, i) => {
      const tab = el('button');
      tab.addEventListener('click', () => this.show(i));
      return tab;
    });
    const task = el('div', '', 'trial'), head = el('div', '', 'tabs'), code = el('div', '', 'cm'), acts = el('div', '', 'acts'), test = el('button', 'Проверить', 'btn');
    head.append(...this.tabs);
    acts.append(test, this.again, this.done);
    this.foot.setAttribute('aria-live', 'polite');
    test.title = 'Ctrl+Enter';
    this.done.title = 'Esc';
    test.addEventListener('click', () => this.check());
    this.again.addEventListener('click', () => this.reset());
    this.done.addEventListener('click', close);
    this.trial = new TrialPanel(task);
    $('editor').append(task, head, code, this.foot, acts);
    this.view = new EditorView({ state: this.states[0], parent: code });
  }

  /** button: что написать на кнопке, которая закрывает редактор. */
  open(button: string, tab = this.tab): void {
    this.done.textContent = button;
    $('editor').hidden = false;
    this.update();
    this.show(tab);
  }
  /** Пока пишешь, часы события идут. */
  update(): void {
    const { world, me } = this.game();
    this.trial.update(world, me);
  }
  hide(): void { $('editor').hidden = true; }

  private show(tab: number): void {
    this.states[this.tab] = this.view.state;
    this.tab = tab;
    this.view.setState(this.states[tab]);
    this.mark();
    this.view.focus();
  }

  private typed(): void {
    const text = this.view.state.doc.toString();
    if (this.onShield) this.mine.editShield(text); else this.mine.edit(this.tab, text);
    this.mark();
  }

  private get onShield(): boolean { return this.tab === METHODS.length; }
  private get ready(): string { return (METHODS[this.tab] ?? KEEPER).code; }

  /** Подписи вкладок и ошибка в тексте, если его не разобрать. */
  private mark(): void {
    const { slots } = this, { error, text } = slots[this.tab];
    this.tabs.forEach((tab, i) => {
      tab.replaceChildren(el('kbd', i < METHODS.length ? String(i + 1) : 'щит'), titleOf(slots[i].method).title + (slots[i].error ? ' (ошибка)' : ''));
      tab.classList.toggle('on', i === this.tab);
      tab.classList.toggle('bad', !!slots[i].error);
      tab.setAttribute('aria-pressed', String(i === this.tab));
    });
    this.again.hidden = text === this.ready;
    this.view.dispatch({ effects: setMarks.of({ bad: error?.line ?? -1, ticks: [] }) });
    if (error) this.say(true, `Строка ${error.line + 1}. ${error.message}`, `${this.onShield ? 'Щит пока ставит' : 'На кнопке пока'} прошлая версия, которая работала.`);
    else this.say(false);
  }

  private say(bad: boolean, ...lines: string[]): void {
    this.foot.classList.toggle('bad', bad);
    this.foot.replaceChildren(...lines.map((text) => el('div', text)));
  }

  private check(): void {
    const { error, text } = this.slots[this.tab];
    if (!error && this.onShield) this.checkShield(text);
    else if (!error) {
      const { world, me } = this.game(), body = me.alive ? me.body : SAMPLE, r = check(text, body, world.rules);
      this.view.dispatch({ effects: setMarks.of({ bad: r.error?.line ?? -1, ticks: r.lines }) });
      this.say(!!r.error || !!r.refused || r.end === 'endless', ...checkText(r, body, me.alive, world.rules.cpu), ...verdict(world, r.body));
    }
    this.view.focus();
  }

  private checkShield(text: string): void {
    const { world, me } = this.game(), body = me.alive && me.body.length > 1 ? me.body : SAMPLE, near = me.alive ? world.foesOf(me) : [];
    const middle = body.length >> 1, last = body.length - 1;
    const foes: Foe[] = near.length ? near : [[60, middle, Math.min(last, middle + 2), 120], [20, 1, -1, 250]];
    const r = checkKeeper(text, body, foes);
    this.view.dispatch({ effects: setMarks.of({ bad: r.error?.line ?? -1, ticks: r.lines }) });
    this.say(!!r.error || r.endless, ...keeperText(r, body, foes, near.length > 0, world.rules));
  }

  /** Обычная правка, поэтому Ctrl+Z вернёт свой код обратно. */
  private reset(): void {
    this.view.dispatch({ changes: { from: 0, to: this.view.state.doc.length, insert: this.ready } });
    this.view.focus();
  }
}
