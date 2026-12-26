import { DT, MethodError, RULES, STARTER, World, type Method, type Op, type RunEnd, type Rules, type WorkingCopy } from '@slice/core';
import { python } from '@slice/lang';

/** Готовые методы на кнопках 1–4. Игра выполняет их Python-текст, как и код игрока. */
export const METHODS: readonly Method[] = STARTER.map((m) => python(m.code));

/** Что лежит на кнопке: текст из редактора и последний метод, который из него собрался. */
export interface Slot { text: string; method: Method; error: MethodError | null }
export type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'slice.methods';

/** Методы игрока. Кнопка всегда держит рабочий метод: пока в тексте ошибка, на ней остаётся прошлый. */
export class MyMethods {
  readonly slots: readonly Slot[];
  private readonly store: Store | null;

  constructor(store: Store | null) {
    this.store = store;
    const saved = load(store);
    this.slots = METHODS.map((method, i) => {
      const slot: Slot = { text: method.code, method, error: null };
      // сначала то, что работало, потом то, что не дописано
      for (const text of [saved[i]?.works, saved[i]?.text]) if (typeof text === 'string') put(slot, text);
      return slot;
    });
  }

  get ready(): Method[] { return this.slots.map((s) => s.method); }

  edit(i: number, text: string): Slot {
    put(this.slots[i], text);
    try {
      this.store?.setItem(KEY, JSON.stringify(this.slots.map((s) => ({ text: s.text, works: s.method.code }))));
    } catch { /* места в браузере нет: до закрытия страницы код всё равно работает */ }
    return this.slots[i];
  }
}

function put(slot: Slot, text: string): void {
  slot.text = text;
  slot.error = null;
  if (text === slot.method.code) return;
  try {
    slot.method = python(text);
  } catch (e) {
    if (!(e instanceof MethodError)) throw e;
    slot.error = e;
  }
}

function load(store: Store | null): ({ text?: unknown; works?: unknown } | null)[] {
  try {
    const saved: unknown = JSON.parse(store?.getItem(KEY) ?? '[]');
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

/** Дольше пяти минут боя метод не ждём. */
export const LIMIT = RULES.cpu * 300;
/** Столько строк из print показываем, остальные пропадают. */
const SAID = 50;

export interface Check {
  /** endless: не кончился за LIMIT тактов. */
  end: RunEnd | 'endless';
  ticks: number;
  /** Сколько тактов съела каждая строка. */
  lines: number[];
  /** Каким станет тело. */
  body: number[];
  /** Почему тело не приняло то, что получилось: чужие числа или пустой список. */
  refused: 'extra' | 'empty' | null;
  error: { line: number; message: string } | null;
  /** Что напечатал print. */
  said: string[];
}

/** Выполнить метод на таком теле по правилам боя, только без врагов, еды и ожидания. */
export function check(code: string, body: readonly number[], rules: Readonly<Rules> = RULES): Check {
  const lines: number[] = [], said: string[] = [], seen: { copy?: WorkingCopy } = {};
  const method = python(code, (text) => { if (said.length < SAID) said.push(text); });
  // весь запас тактов тратится за один шаг мира
  const world = new World({ ...rules, food: 0, foodLife: Infinity, cpu: LIMIT / DT }, 1, 1), me = world.add('ты', []);
  world.place(me, 0, 0, 0, body);
  world.press(me, {
    ...method,
    run: (a) => {
      const it = method.run(a);
      let op: Op | null = null;
      seen.copy = a;
      return {
        next: () => {
          // следующий шаг просят, только когда прошлый оплачен
          if (op) lines[op[1]] = (lines[op[1]] ?? 0) + Math.max(1, op[0]);
          const r = it.next();
          op = r.done ? null : r.value;
          return r;
        },
      };
    },
  });
  world.step();
  const events = world.takeEvents(), run = events.find((e) => e.type === 'run'), { copy } = seen;
  // отвалившийся хвост короткая змея может тут же подобрать, к методу это не относится
  const eaten = run ? events.filter((e) => e.type === 'eat').length : 0;
  const end = run?.end ?? 'endless';
  return {
    end, lines, said,
    ticks: run?.ticks ?? me.run!.ticks,
    body: me.body.slice(0, me.body.length - eaten),
    refused: end !== 'done' || !copy ? null : !copy.length ? 'empty' : copy.hasExtra ? 'extra' : null,
    error: run?.error ? { line: run.line, message: run.error.message } : null,
  };
}
