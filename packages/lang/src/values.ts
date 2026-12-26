import { WorkingCopy } from '@slice/core';
import type { BinaryOp, CompareOp } from './tree.ts';

/** Длиннее этого список или строка быть не могут. */
export const MAX_LENGTH = 10_000;

/** Дробное число. Целые лежат обычными числами JS. */
export class Real {
  readonly v: number;
  constructor(v: number) { this.v = v; }
}

/** Ошибка, которую код игрока может поймать через except. */
export class ErrorValue {
  readonly type: string;
  readonly text: string;
  /** Настоящее исключение ядра, если ошибка пришла оттуда. */
  readonly source: Error | null;
  /** Строка, где ошибка случилась впервые. */
  line = -1;

  constructor(type: string, text: string, source: Error | null = null) {
    this.type = type;
    this.text = text;
    this.source = source;
  }
}
/** Так ErrorValue летит внутри интерпретатора. */
export class Raised extends Error {
  readonly value: ErrorValue;
  constructor(value: ErrorValue) {
    super(value.type);
    this.value = value;
  }
}
export function raise(type: string, text: string): never { throw new Raised(new ErrorValue(type, text)); }

/** Какие ошибки ловит except с таким именем, кроме неё самой. */
const FAMILY: Record<string, string[]> = {
  ArithmeticError: ['ZeroDivisionError', 'OverflowError'], LookupError: ['IndexError'], NameError: ['UnboundLocalError'], RuntimeError: ['RecursionError'],
};
export const ERRORS = ['Exception', 'ConcurrentModificationException', 'IndexError', 'ValueError', 'TypeError', 'AssertionError', 'MemoryError', 'NotImplementedError',
  ...Object.keys(FAMILY), ...Object.values(FAMILY).flat()];
export class ErrorType {
  readonly name: string;
  constructor(name: string) { this.name = name; }
  catches(e: ErrorValue): boolean { return this.name === 'Exception' || this.name === e.type || !!FAMILY[this.name]?.includes(e.type); }
}

/** Список. У тела змеи клетки лежат в рабочей копии ядра, у остальных в обычном массиве. */
export class List {
  readonly body: WorkingCopy | null;
  readonly items: Value[];

  constructor(from: Value[] | WorkingCopy) {
    this.body = from instanceof WorkingCopy ? from : null;
    // ядро держит в копии числа, но пока метод идёт, там может лежать что угодно: тело такое просто не примет
    this.items = from instanceof WorkingCopy ? [] : from;
    if (this.items.length > MAX_LENGTH) tooLong();
  }

  get length(): number { return this.body ? this.body.length : this.items.length; }
  get(i: number): Value { return this.body ? this.body.get(i) : this.items[i]; }
  set(i: number, v: Value): void {
    if (this.body) this.body.set(i, cell(v)); else this.items[i] = v;
  }
  append(v: Value): void {
    if (this.length >= MAX_LENGTH) tooLong();
    if (this.body) this.body.append(cell(v)); else this.items.push(v);
  }
  insert(i: number, v: Value): void {
    this.append(v);
    for (let k = this.length - 1; k > i; k--) this.swap(k - 1, k);
  }
  remove(i: number): Value {
    const v = this.get(i);
    for (let k = i; k < this.length - 1; k++) this.swap(k, k + 1);
    if (this.body) this.body.pop(); else this.items.pop();
    return v;
  }
  private swap(i: number, j: number): void {
    if (this.body) this.body.swap(i, j); else [this.items[i], this.items[j]] = [this.items[j], this.items[i]];
  }
  slice(from = 0, to = this.length): Value[] {
    const out: Value[] = [];
    for (let i = from; i < to; i++) out.push(this.get(i));
    return out;
  }
  /** Заменить клетки from..to новыми. */
  splice(from: number, to: number, put: Value[]): void {
    const tail = this.slice(to), n = from + put.length + tail.length;
    if (n > MAX_LENGTH) tooLong();
    const all = put.length === to - from ? put : [...put, ...tail];
    while (this.length > n) this.remove(this.length - 1);
    all.forEach((v, k) => { if (from + k < this.length) this.set(from + k, v); else this.append(v); });
  }
}
/** Целое дробное вроде 3.0 и True в теле змеи становятся обычным числом. */
const cell = (v: Value): number => (v instanceof Real && Number.isInteger(v.v) ? v.v : typeof v === 'boolean' ? Number(v) : v) as number;
export function tooLong(): never { return raise('MemoryError', `длиннее ${MAX_LENGTH} нельзя`); }

export class Tuple {
  readonly items: Value[];
  constructor(items: Value[]) { this.items = items; }
}

export class Range {
  readonly from: number;
  readonly step: number;
  readonly length: number;
  constructor(from: number, to: number, step: number) {
    this.from = from;
    this.step = step;
    this.length = Math.max(0, Math.ceil((to - from) / step));
  }
  get(i: number): number { return this.from + i * this.step; }
}

/** Проход цикла for по чему угодно. */
export interface Walk {
  has(): boolean;
  take(): Value;
  /** Какую клетку тела сейчас возьмёт, -1 если это не тело. */
  at(): number;
}
export class Walker {
  readonly walk: Walk;
  constructor(walk: Walk) { this.walk = walk; }
}

export class Builtin {
  readonly name: string;
  constructor(name: string) { this.name = name; }
}

/** Функция игрока. Что внутри, знает только машина. */
export class Func {
  readonly name: string;
  constructor(name: string) { this.name = name; }
}

export type Value = number | Real | boolean | null | string | List | Tuple | Range | Walker | Builtin | Func | ErrorType | ErrorValue;

export function typeName(v: Value): string {
  if (v === null) return 'None';
  if (typeof v === 'number') return 'целое число';
  if (typeof v === 'boolean') return 'True или False';
  if (typeof v === 'string') return 'строка';
  if (v instanceof Real) return 'дробное число';
  if (v instanceof List) return 'список';
  if (v instanceof Tuple) return 'кортеж';
  if (v instanceof Range) return 'range';
  if (v instanceof Walker) return 'перебор';
  if (v instanceof ErrorValue || v instanceof ErrorType) return 'ошибка';
  return `функция ${v.name}`;
}

/** Как это напечатал бы Python. */
export function repr(v: Value): string {
  if (v === null) return 'None';
  if (typeof v === 'boolean') return v ? 'True' : 'False';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string') return `'${v}'`;
  if (v instanceof Real) return v.v === Infinity ? 'inf' : v.v === -Infinity ? '-inf' : Number.isNaN(v.v) ? 'nan' : Number.isInteger(v.v) && Math.abs(v.v) < 1e16 ? v.v + '.0' : String(v.v);
  if (v instanceof List) return `[${v.slice().map(repr).join(', ')}]`;
  if (v instanceof Tuple) return v.items.length === 1 ? `(${repr(v.items[0])},)` : `(${v.items.map(repr).join(', ')})`;
  if (v instanceof Range) return `range(${v.from}, ${v.from + v.length * v.step}${v.step === 1 ? '' : ', ' + v.step})`;
  if (v instanceof ErrorValue) return `${v.type}('${v.text}')`;
  return `<${typeName(v)}>`;
}
export const print = (v: Value): string => (typeof v === 'string' ? v : v instanceof ErrorValue ? v.text : repr(v));

export function truthy(v: Value): boolean {
  if (typeof v === 'object' && v !== null) {
    if (v instanceof Real) return v.v !== 0;
    if (v instanceof List || v instanceof Range) return v.length > 0;
    return v instanceof Tuple ? v.items.length > 0 : true;
  }
  return !!v;
}

/** Целое число или null. True и False в Python тоже числа. */
export const int = (v: Value): number | null => (typeof v === 'number' ? v : typeof v === 'boolean' ? Number(v) : null);
const num = (v: Value): number | null => (v instanceof Real ? v.v : int(v));

function whole(v: number): number {
  if (!Number.isSafeInteger(v)) raise('OverflowError', 'число слишком большое');
  return v === 0 ? 0 : v; // без минус нуля
}
const mod = (a: number, b: number): number => {
  const m = a % b;
  if (m === 0) return b < 0 ? -0 : 0;
  return m < 0 !== b < 0 ? m + b : m;
};

function repeat(v: Value, n: number): Value {
  const times = Math.max(0, n);
  if (typeof v === 'string') {
    if (v.length * times > MAX_LENGTH) tooLong();
    return v.repeat(times);
  }
  const items = v instanceof List ? v.slice() : (v as Tuple).items;
  if (items.length * times > MAX_LENGTH) tooLong();
  const out: Value[] = [];
  for (let k = 0; k < times; k++) out.push(...items);
  return v instanceof List ? new List(out) : new Tuple(out);
}

export function binary(op: BinaryOp, a: Value, b: Value): Value {
  if (op === '+') {
    if (typeof a === 'string' && typeof b === 'string') return a.length + b.length > MAX_LENGTH ? tooLong() : a + b;
    if (a instanceof List && b instanceof List) return new List([...a.slice(), ...b.slice()]);
    if (a instanceof Tuple && b instanceof Tuple) return new Tuple([...a.items, ...b.items]);
  }
  if (op === '*') {
    const many = (v: Value): boolean => typeof v === 'string' || v instanceof List || v instanceof Tuple;
    if (many(a) && int(b) !== null) return repeat(a, int(b)!);
    if (many(b) && int(a) !== null) return repeat(b, int(a)!);
  }
  if (typeof a === 'boolean' && typeof b === 'boolean' && (op === '&' || op === '|' || op === '^')) return op === '&' ? a && b : op === '|' ? a || b : a !== b;
  const x = num(a), y = num(b), i = int(a), j = int(b);
  if (x === null || y === null) return raise('TypeError', `нельзя сделать ${typeName(a)} ${op} ${typeName(b)}`);
  if ((op === '/' || op === '//' || op === '%') && y === 0) raise('ZeroDivisionError', 'деление на ноль');
  if (i === null || j === null || op === '/') {
    switch (op) {
      case '+': return new Real(x + y);
      case '-': return new Real(x - y);
      case '*': return new Real(x * y);
      case '/': return new Real(x / y);
      case '//': {
        // как в самом Python: сначала остаток, потом делить, иначе врёт последняя цифра
        const q = (x - mod(x, y)) / y, low = Math.floor(q);
        return new Real(q - low > 0.5 ? low + 1 : low);
      }
      case '%': return new Real(mod(x, y));
      case '**': return power(x, y);
      default: return raise('TypeError', `${op} работает только с целыми числами`);
    }
  }
  switch (op) {
    case '+': return whole(i + j);
    case '-': return whole(i - j);
    case '*': return whole(i * j);
    case '//': return whole((i - mod(i, j)) / j);
    case '%': return whole(mod(i, j));
    case '**': return j < 0 ? power(i, j) : whole(i ** j);
    case '<<': case '>>':
      if (j < 0) raise('ValueError', 'сдвиг на отрицательное число');
      return op === '>>' ? whole(Math.floor(i / 2 ** j)) : whole(i * 2 ** j);
    // BigInt, потому что операторы JS обрезают до 32 бит
    case '&': return Number(BigInt(i) & BigInt(j));
    case '|': return Number(BigInt(i) | BigInt(j));
    case '^': return Number(BigInt(i) ^ BigInt(j));
  }
}
function power(x: number, y: number): Real {
  if (x === 0 && y < 0) raise('ZeroDivisionError', 'ноль в отрицательной степени');
  const v = x ** y;
  if (Number.isNaN(v) && !Number.isNaN(x) && !Number.isNaN(y)) raise('ValueError', 'дробная степень отрицательного числа');
  return new Real(v);
}

export function unary(op: '-' | '+' | '~' | 'not', v: Value): Value {
  if (op === 'not') return !truthy(v);
  const i = int(v);
  if (i !== null) return op === '-' ? whole(-i) : op === '+' ? i : whole(-i - 1);
  if (v instanceof Real && op !== '~') return op === '-' ? new Real(-v.v) : v;
  return raise('TypeError', `нельзя сделать ${op} ${typeName(v)}`);
}

export function equal(a: Value, b: Value): boolean {
  const x = num(a), y = num(b);
  if (x !== null && y !== null) return x === y;
  if (a instanceof List && b instanceof List) return a.length === b.length && a.slice().every((v, i) => equal(v, b.get(i)));
  if (a instanceof Tuple && b instanceof Tuple) return a.items.length === b.items.length && a.items.every((v, i) => equal(v, b.items[i]));
  if (a instanceof Range && b instanceof Range) return a.length === b.length && (!a.length || (a.from === b.from && (a.length === 1 || a.step === b.step)));
  return a === b;
}

function order(op: '<' | '>' | '<=' | '>=', a: Value, b: Value): boolean {
  const x = num(a), y = num(b);
  const by = <T>(p: T, q: T): boolean => (op === '<' ? p < q : op === '>' ? p > q : op === '<=' ? p <= q : p >= q);
  if (x !== null && y !== null) return by(x, y);
  if (typeof a === 'string' && typeof b === 'string') return by(a, b);
  const p = a instanceof List ? a.slice() : a instanceof Tuple ? a.items : null, q = b instanceof List ? b.slice() : b instanceof Tuple ? b.items : null;
  if (!p || !q || a instanceof List !== b instanceof List) return raise('TypeError', `нельзя сравнить через ${op}: ${typeName(a)} и ${typeName(b)}`);
  const at = p.findIndex((v, i) => i >= q.length || !equal(v, q[i]));
  return at < 0 || at >= q.length ? by(p.length, q.length) : order(op, p[at], q[at]);
}

export function compare(op: CompareOp, a: Value, b: Value): boolean {
  switch (op) {
    case '==': return equal(a, b);
    case '!=': return !equal(a, b);
    case 'is': return a === b;
    case 'is not': return a !== b;
    case 'in': return contains(b, a);
    case 'not in': return !contains(b, a);
    default: return order(op, a, b);
  }
}
function contains(where: Value, what: Value): boolean {
  if (typeof where === 'string') return typeof what === 'string' ? where.includes(what) : raise('TypeError', 'в строке можно искать только строку');
  const i = find(where, what);
  return i >= 0;
}
/** Номер первого равного или -1. */
export function find(where: Value, what: Value): number {
  if (where instanceof List) {
    for (let i = 0; i < where.length; i++) if (equal(where.get(i), what)) return i;
    return -1;
  }
  if (where instanceof Tuple) return where.items.findIndex((v) => equal(v, what));
  if (where instanceof Range) {
    const v = num(what), i = v === null ? -1 : (v - where.from) / where.step;
    return Number.isInteger(i) && i >= 0 && i < where.length ? i : -1;
  }
  return raise('TypeError', `в этом искать нельзя: ${typeName(where)}`);
}

/** Начать перебор. */
export function walk(v: Value): Walk {
  if (v instanceof Walker) return v.walk;
  let i = 0;
  if (v instanceof List) return { has: () => i < v.length, take: () => v.get(i++), at: () => (v.body ? i : -1) };
  const at = (): number => -1;
  if (v instanceof Range) return { has: () => i < v.length, take: () => v.get(i++), at };
  if (v instanceof Tuple) return { has: () => i < v.items.length, take: () => v.items[i++], at };
  if (typeof v === 'string') return { has: () => i < v.length, take: () => v[i++], at };
  return raise('TypeError', `перебирать можно список, а здесь ${typeName(v)}`);
}
