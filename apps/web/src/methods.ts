import { DT, MethodError, RULES, STARTER, World, type Foe, type Keeper, type Method, type Op, type RunEnd, type Rules, type WorkingCopy } from '@slice/core';
import { keeper, python } from '@slice/lang';

/** Готовые методы на кнопках 1–4. Игра выполняет их Python-текст, как и код игрока. */
export const METHODS: readonly Method[] = STARTER.map((m) => python(m.code));

/** Готовый код щита. Нужен, только когда щит включён правилами. */
export const KEEPER: Keeper = keeper(`# Верни номер клетки: щит поедет к ней и закроет её вместе с соседними.
# foes это чужие головы рядом. У каждой: её число, моя ближайшая к ней клетка,
# клетка прямо по её курсу (-1, если ползёт мимо) и сколько до меня точек.
def keep(a, foes):
    best, at = 9999, 1
    for head, near, aim, dist in foes:
        if dist < best:
            best, at = dist, near
    return at`);

/** Что лежит на кнопке: текст из редактора и последний метод, который из него собрался. У щита то же самое, только без кнопки. */
export interface Slot<T extends Method | Keeper = Method> { text: string; method: T; error: MethodError | null }
export type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'slice.methods', SHIELD_KEY = 'slice.shield';

/** Методы игрока. Кнопка всегда держит рабочий метод: пока в тексте ошибка, на ней остаётся прошлый. */
export class MyMethods {
  readonly slots: readonly Slot[];
  readonly shield: Slot<Keeper>;
  private readonly store: Store | null;

  constructor(store: Store | null) {
    this.store = store;
    const saved = load(store, KEY);
    this.slots = METHODS.map((method, i) => open(method, python, saved[i]));
    this.shield = open(KEEPER, keeper, load(store, SHIELD_KEY)[0]);
  }

  get ready(): Method[] { return this.slots.map((s) => s.method); }

  edit(i: number, text: string): Slot {
    put(this.slots[i], python, text);
    this.save(KEY, this.slots);
    return this.slots[i];
  }

  editShield(text: string): Slot<Keeper> {
    put(this.shield, keeper, text);
    this.save(SHIELD_KEY, [this.shield]);
    return this.shield;
  }

  private save(key: string, slots: readonly Slot<Method | Keeper>[]): void {
    try {
      this.store?.setItem(key, JSON.stringify(slots.map((s) => ({ text: s.text, works: s.method.code }))));
    } catch { /* места в браузере нет: до закрытия страницы код всё равно работает */ }
  }
}

type Saved = { text?: unknown; works?: unknown } | null;

function open<T extends Method | Keeper>(ready: T, make: (code: string) => T, saved?: Saved): Slot<T> {
  const slot: Slot<T> = { text: ready.code, method: ready, error: null };
  // сначала то, что работало, потом то, что не дописано
  for (const text of [saved?.works, saved?.text]) if (typeof text === 'string') put(slot, make, text);
  return slot;
}

function put<T extends Method | Keeper>(slot: Slot<T>, make: (code: string) => T, text: string): void {
  slot.text = text;
  slot.error = null;
  if (text === slot.method.code) return;
  try {
    slot.method = make(text);
  } catch (e) {
    if (!(e instanceof MethodError)) throw e;
    slot.error = e;
  }
}

function load(store: Store | null, key: string): Saved[] {
  try {
    const saved: unknown = JSON.parse(store?.getItem(key) ?? '[]');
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

export interface KeeperCheck extends Pick<Check, 'ticks' | 'lines' | 'error' | 'said'> {
  endless: boolean;
  /** Куда код послал щит. null: оставил на месте. */
  at: number | null;
}

/** Один проход кода щита: что он решит, если вокруг такие головы. */
export function checkKeeper(code: string, body: readonly number[], foes: readonly Foe[]): KeeperCheck {
  const said: string[] = [], lines: number[] = [];
  const it = keeper(code, (text) => { if (said.length < SAID) said.push(text); }).run(body, foes);
  // первый такт стоит взгляд на поле
  const out: KeeperCheck = { ticks: 1, lines, at: null, error: null, endless: false, said };
  try {
    for (let r = it.next(); ; r = it.next()) {
      if (r.done) {
        out.at = r.value;
        return out;
      }
      const [price, line] = r.value, cost = Math.max(1, price);
      out.ticks += cost;
      lines[line] = (lines[line] ?? 0) + cost;
      if (out.ticks >= LIMIT) return { ...out, endless: true };
    }
  } catch (e) {
    if (!(e instanceof MethodError)) throw e;
    return { ...out, error: { line: e.line, message: e.message } };
  }
}
