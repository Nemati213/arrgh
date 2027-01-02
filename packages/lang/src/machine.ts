import { ConcurrentModificationException, MethodError, type Op, type WorkingCopy } from '@slice/core';
import type { Instr, Program, Proto } from './compile.ts';
import {
  Builtin, ErrorType, ErrorValue, Func, List, MAX_LENGTH, Raised, Range, Real, Tuple, Walker,
  binary, compare, equal, find, int, print, raise, truthy, typeName, unary, walk, type Value, type Walk,
} from './values.ts';

/** Глубже этого функции друг друга не зовут, как в обычном Python. */
const MAX_CALLS = 1000;
/** Сдвинуть клетку: прочитать и записать. Столько же стоит скопировать. */
const COPY = 3;

interface Env { vars: Map<string, Value>; up: Env | null }
interface Frame {
  proto: Proto;
  pc: number;
  stack: Value[];
  env: Env;
  /** Куда прыгать при ошибке и сколько тогда оставить на стеке. */
  tries: { to: number; keep: number }[];
  /** Сколько тактов было потрачено, когда цикл начал очередной круг. */
  marks: number[];
}
class PlayerFunc extends Func {
  readonly proto: Proto;
  readonly defaults: Value[];
  readonly env: Env;
  constructor(proto: Proto, defaults: Value[], env: Env) {
    super(proto.name);
    this.proto = proto;
    this.defaults = defaults;
    this.env = env;
  }
}

/**
 * Выполняет код игрока по одной операции. next() делает то, что уже оплачено, и доходит до следующей платной операции.
 * Чтение клетки 1 такт, запись 2, остальное 1. Бесплатны числа, переменные, return, скобки и объявление функции.
 * Стек вызовов свой, поэтому глубокая рекурсия не роняет страницу, а метод можно остановить в любой миг.
 */
export class Machine implements Iterator<Op, void> {
  private readonly body: List;
  private readonly say: (text: string) => void;
  private frames: Frame[] = [];
  private paid = false;
  private over = false;
  private total = 0;
  /** Что вернул метод: ядру важно, только если это код щита. */
  result: Value = null;
  private readonly foes: Value;
  /** Клетки тела, которых касается текущая операция. */
  private touched: number[] = [];

  constructor(program: Program, copy: WorkingCopy, say: (text: string) => void = () => {}, foes: Value = null) {
    this.foes = foes;
    this.body = new List(copy);
    this.say = say;
    this.enter(program.main, { vars: new Map(), up: null });
  }

  next(): IteratorResult<Op, void> {
    while (!this.over) {
      const f = this.frames.at(-1)!, ins = f.proto.code[f.pc];
      try {
        if (!this.paid) {
          this.touched = [];
          const cost = this.price(f, ins);
          if (cost > 0) {
            this.paid = true;
            this.total += cost;
            return { done: false, value: [cost, ins.line, ...this.touched] };
          }
        }
        this.paid = false;
        f.pc++;
        this.run(f, ins);
      } catch (e) {
        this.fail(e, ins.line);
      }
    }
    return { done: true, value: undefined };
  }

  /** Ядро бросает сюда ConcurrentModificationException. Операция, которая ждала оплаты, пропадает. */
  throw(e: unknown): IteratorResult<Op, void> {
    if (this.over) throw e;
    const f = this.frames.at(-1)!;
    this.paid = false;
    this.fail(e, f.proto.code[f.pc].line);
    return this.next();
  }

  private enter(proto: Proto, env: Env): void {
    this.frames.push({ proto, pc: 0, stack: [], env, tries: [], marks: [] });
  }

  /** Найти except, который ждёт выше, а если его нет, закончить метод. */
  private fail(e: unknown, line: number): void {
    const error = e instanceof Raised ? e.value
      : e instanceof ConcurrentModificationException ? new ErrorValue('ConcurrentModificationException', 'тело изменилось во время метода', e)
      : e instanceof RangeError ? new ErrorValue('RecursionError', 'список вложен сам в себя') : null;
    if (!error) {
      this.over = true;
      throw e;
    }
    if (error.line < 0) error.line = line;
    while (this.frames.length) {
      const f = this.frames.at(-1)!, t = f.tries.pop();
      if (t) {
        f.stack.length = t.keep;
        f.stack.push(error);
        f.pc = t.to;
        return;
      }
      this.frames.pop();
    }
    this.over = true;
    throw error.source ?? new MethodError(error.line, error.text ? `${error.type}: ${error.text}` : error.type);
  }

  // ------------------------------------------------------------ цены

  /** Сколько стоит операция. Если она всё равно упадёт, берём 1, а ошибку поднимет run. */
  private price(f: Frame, ins: Instr): number {
    const { stack } = f, top = stack.at(-1)!, under = stack.at(-2)!;
    switch (ins.op) {
      case 'store': case 'forget': case 'unary': case 'and': case 'or': case 'match': case 'raise': return 1;
      case 'loop': return f.marks[ins.loop] === this.total ? 1 : 0; // пустой круг тоже чего-то стоит, иначе while True: pass повиснет
      case 'list': return 2 * ins.n;
      case 'gather': return 2;
      case 'unpack': return top instanceof List ? this.touch(top, 0, top.length) : 0;
      case 'binary': return priceBinary(ins.sign, under, top, ins.inPlace);
      case 'compare': return priceCompare(ins.sign, under, top);
      case 'index': return this.touchOne(under, top), 1;
      case 'put': return this.touchOne(ins.valueFirst ? under : stack.at(-3)!, ins.valueFirst ? top : under), 2;
      case 'cut': {
        const i = this.touchOne(under, top);
        return i < 0 ? 1 : 1 + COPY * (size(under) - i - 1);
      }
      case 'slice': case 'putSlice': case 'cutSlice': {
        const of = stack.at(-4)!, all = tryPlan(of, stack);
        if (!all) return 1;
        if (of instanceof List && of.body) this.touched = all.at;
        if (ins.op === 'slice') return of instanceof Range ? 1 : Math.max(1, COPY * all.at.length);
        const rest = size(of) - (all.at.length ? Math.max(...all.at) + 1 : all.from);
        if (ins.op === 'cutSlice') return Math.max(1, all.at.length ? 1 + COPY * rest : 1);
        const n = size(stack.at(-5)!);
        return Math.max(1, 2 * n + (n === all.at.length ? 0 : COPY * rest));
      }
      case 'next': {
        const w = (top as Walker).walk;
        if (!w.has()) return 0;
        if (w.at() >= 0) this.touched = [w.at()];
        return 1;
      }
      case 'call': return this.priceCall(stack.at(-1 - ins.n - ins.named.length)!, stack.slice(stack.length - ins.n - ins.named.length));
      case 'method': return this.priceMethod(stack.at(-1 - ins.n)!, ins.name, stack.slice(stack.length - ins.n));
      case 'finish': return top instanceof List && !top.body ? 2 * top.length : 0;
      default: return 0;
    }
  }

  private touch(list: Value, from: number, to: number): number {
    if (list instanceof List && list.body) for (let i = from; i < to; i++) this.touched.push(i);
    return to - from;
  }
  /** Номер клетки с учётом отрицательных или -1, если такой нет. */
  private touchOne(list: Value, at: Value): number {
    const i = int(at), n = size(list);
    if (i === null || i < -n || i >= n) return -1;
    const k = i < 0 ? i + n : i;
    this.touch(list, k, k + 1);
    return k;
  }

  private priceCall(fn: Value, args: Value[]): number {
    if (!(fn instanceof Builtin)) return 1;
    if (fn.name === 'range' || fn.name === 'enumerate' || fn.name === 'zip') return 0;
    if (fn.name === 'list' || fn.name === 'tuple') return args.length ? this.priceCopy(args[0]) : 0;
    return 1;
  }
  private priceCopy(from: Value): number {
    const n = size(from);
    this.touch(from, 0, n);
    return Math.max(1, n * (from instanceof Range || typeof from === 'string' ? 2 : COPY));
  }

  private priceMethod(list: Value, name: string, args: Value[]): number {
    const n = size(list);
    const slide = (i: number | null): number => (i === null ? 0 : COPY * Math.max(0, n - (i < 0 ? Math.max(0, i + n) : i)));
    switch (name) {
      case 'append': return 2;
      case 'pop': {
        const i = args.length ? this.touchOne(list, args[0]) : this.touchOne(list, -1);
        return i < 0 ? 1 : 1 + COPY * (n - i - 1);
      }
      case 'insert': return 2 + slide(int(args[0] ?? null));
      case 'extend': return args.length ? this.priceCopy(args[0]) : 1;
      case 'copy': return this.priceCopy(list);
      case 'merge': case 'split': {
        const i = this.touchOne(list, args[0] ?? null);
        if (i < 0) return 1;
        if (name === 'split') return 6 + COPY * (n - i - 1);
        this.touchOne(list, i + 1);
        return 5 + COPY * Math.max(0, n - i - 2);
      }
      default: return 1;
    }
  }

  // ------------------------------------------------------------ действия

  private run(f: Frame, ins: Instr): void {
    const { stack } = f, pop = (): Value => stack.pop()!;
    switch (ins.op) {
      case 'const': stack.push(ins.value); return;
      case 'body': stack.push(this.body); return;
      case 'foes': stack.push(this.foes); return;
      case 'load': {
        const v = scope(f, ins.up).get(ins.name);
        if (v === undefined) raise('UnboundLocalError', `переменной «${ins.name}» ещё ничего не присвоено`);
        stack.push(v!);
        return;
      }
      case 'store': case 'stash': scope(f, ins.up).set(ins.name, pop()); return;
      case 'forget':
        if (!scope(f, ins.up).delete(ins.name)) raise('UnboundLocalError', `переменной «${ins.name}» ещё ничего не присвоено`);
        return;
      case 'pop': pop(); return;
      case 'copy': stack.push(...stack.slice(-ins.n)); return;
      case 'under': stack.splice(-2, 0, stack.at(-1)!); return;
      case 'unary': stack.push(unary(ins.sign, pop())); return;
      case 'binary': {
        const b = pop(), a = pop();
        if (ins.inPlace && ins.sign === '+' && a instanceof List) {
          extend(a, b);
          stack.push(a);
        } else stack.push(binary(ins.sign, a, b));
        return;
      }
      case 'compare': {
        const b = pop(), a = pop();
        stack.push(compare(ins.sign, a, b));
        return;
      }
      case 'and': case 'or':
        if (truthy(stack.at(-1)!) === (ins.op === 'or')) f.pc = ins.to; else pop();
        return;
      case 'chain': {
        const yes = pop();
        if (yes) return;
        pop();
        stack.push(false);
        f.pc = ins.to;
        return;
      }
      case 'jump': f.pc = ins.to; return;
      case 'unless': if (!truthy(pop())) f.pc = ins.to; return;
      case 'mark': f.marks[ins.loop] = this.total; return;
      case 'loop':
        f.marks[ins.loop] = this.total;
        f.pc = ins.to;
        return;
      case 'list': stack.push(new List(stack.splice(stack.length - ins.n))); return;
      case 'tuple': stack.push(new Tuple(stack.splice(stack.length - ins.n))); return;
      case 'unpack': {
        const from = walk(pop()), all: Value[] = [];
        while (from.has() && all.length <= ins.n) all.push(from.take());
        if (all.length !== ins.n) raise('ValueError', all.length > ins.n ? `справа больше значений, чем имён слева: нужно ${ins.n}` : `справа значений ${all.length}, а имён слева ${ins.n}`);
        stack.push(...all.reverse());
        return;
      }
      case 'index': {
        const at = pop(), of = pop();
        stack.push(get(of, at));
        return;
      }
      case 'put': {
        let v: Value | null = null;
        if (!ins.valueFirst) v = pop();
        const at = pop(), of = pop();
        if (ins.valueFirst) v = pop();
        mustList(of).set(place(of, at), v);
        return;
      }
      case 'cut': {
        const at = pop(), of = pop();
        mustList(of).remove(place(of, at));
        return;
      }
      case 'slice': {
        const { at, from, step } = plan(stack.at(-4)!, stack), of = stack.at(-4)!;
        stack.length -= 4;
        if (of instanceof Range) {
          const first = of.get(from), by = of.step * step;
          stack.push(new Range(first, first + by * at.length, by));
        } else if (typeof of === 'string') stack.push(at.map((i) => of[i]).join(''));
        else if (of instanceof Tuple) stack.push(new Tuple(at.map((i) => of.items[i])));
        else stack.push(new List(at.map((i) => (of as List).get(i))));
        return;
      }
      case 'cutSlice': {
        const { at } = plan(stack.at(-4)!, stack), of = mustList(stack.at(-4)!);
        stack.length -= 4;
        for (const i of at.sort((a, b) => b - a)) of.remove(i);
        return;
      }
      case 'putSlice': {
        const { at, from, step } = plan(stack.at(-4)!, stack), of = mustList(stack.at(-4)!), values = collect(stack.at(-5)!);
        stack.length -= 5;
        if (step === 1) of.splice(from, from + at.length, values);
        else {
          if (values.length !== at.length) raise('ValueError', `в срезе с шагом ${at.length} клеток, а значений ${values.length}`);
          at.forEach((i, k) => of.set(i, values[k]));
        }
        return;
      }
      case 'walk': stack.push(new Walker(walk(pop()))); return;
      case 'next': {
        const w = (stack.at(-1) as Walker).walk;
        if (w.has()) stack.push(w.take());
        else {
          pop();
          f.pc = ins.to;
        }
        return;
      }
      case 'gather': {
        const v = pop();
        (stack.at(-ins.n) as List).append(v);
        return;
      }
      case 'def': {
        const defaults = ins.defaults ? stack.splice(-ins.defaults) : [];
        stack.push(new PlayerFunc(ins.proto, defaults, f.env));
        return;
      }
      case 'start': case 'call': {
        const named = ins.named.length ? stack.splice(-ins.named.length) : [], args = ins.n ? stack.splice(-ins.n) : [];
        this.call(pop(), args, ins.named, named, stack);
        return;
      }
      case 'method': {
        const args = ins.n ? stack.splice(-ins.n) : [], of = pop();
        if (!(of instanceof List)) raise('AttributeError', `.${ins.name}() есть только у списка, а здесь ${typeName(of)}`);
        stack.push(method(of as List, ins.name, args));
        return;
      }
      case 'return': {
        const v = pop();
        this.frames.pop();
        this.frames.at(-1)!.stack.push(v);
        return;
      }
      case 'try': f.tries.push({ to: ins.to, keep: stack.length }); return;
      case 'endTry': f.tries.pop(); return;
      case 'match': {
        const types = pop(), e = pop() as ErrorValue;
        const all = types instanceof Tuple ? types.items : [types];
        if (!all.every((t) => t instanceof ErrorType)) raise('TypeError', 'после except нужно имя ошибки');
        stack.push(all.some((t) => (t as ErrorType).catches(e)));
        return;
      }
      case 'raise': {
        const v = pop();
        if (v instanceof ErrorType) raise(v.name, '');
        if (!(v instanceof ErrorValue)) raise('TypeError', `raise ждёт ошибку, а здесь ${typeName(v)}`);
        throw new Raised(v as ErrorValue);
      }
      case 'again': throw new Raised(pop() as ErrorValue);
      case 'finish': {
        // метод вернул новый список: он и становится телом
        const v = this.result = pop();
        if (v instanceof List && !v.body) this.body.splice(0, this.body.length, v.items);
        this.over = true;
        return;
      }
    }
  }

  private call(fn: Value, args: Value[], names: string[], named: Value[], stack: Value[]): void {
    if (fn instanceof Builtin) {
      if (names.length) raise('TypeError', `у ${fn.name} нет именованных аргументов`);
      stack.push(this.builtin(fn.name, args));
      return;
    }
    if (fn instanceof ErrorType) {
      stack.push(new ErrorValue(fn.name, args.map(print).join(', ')));
      return;
    }
    if (!(fn instanceof PlayerFunc)) return raise('TypeError', `это не функция, а ${typeName(fn)}`);
    const { proto, defaults, env } = fn, { params } = proto, vars = new Map<string, Value>();
    if (args.length > params.length) raise('TypeError', `${fn.name} ждёт аргументов: ${params.length}, а получила ${args.length}`);
    args.forEach((v, i) => vars.set(params[i], v));
    names.forEach((n, i) => {
      if (!params.includes(n)) raise('TypeError', `у ${fn.name} нет аргумента ${n}`);
      if (vars.has(n)) raise('TypeError', `${fn.name} получила аргумент ${n} дважды`);
      vars.set(n, named[i]);
    });
    params.forEach((p, i) => {
      const d = i - (params.length - defaults.length);
      if (!vars.has(p) && d >= 0) vars.set(p, defaults[d]);
      if (!vars.has(p)) raise('TypeError', `${fn.name} не хватает аргумента ${p}`);
    });
    if (this.frames.length >= MAX_CALLS) raise('RecursionError', `функции вызвали друг друга больше ${MAX_CALLS} раз подряд`);
    this.enter(proto, { vars, up: env });
  }

  private builtin(name: string, args: Value[]): Value {
    const need = (from: number, to: number): void => {
      if (args.length < from || args.length > to) raise('TypeError', `${name} ждёт аргументов: ${from === to ? from : `от ${from} до ${to}`}, а получила ${args.length}`);
    };
    const [a] = args;
    switch (name) {
      case 'len':
        need(1, 1);
        if (!(a instanceof List || a instanceof Tuple || a instanceof Range || typeof a === 'string')) raise('TypeError', `у этого нет длины: ${typeName(a)}`);
        return size(a);
      case 'range': {
        need(1, 3);
        const all = args.map((v) => int(v) ?? raise('TypeError', `range ждёт целые числа, а получил ${typeName(v)}`));
        const [from, to, step] = all.length === 1 ? [0, all[0], 1] : [all[0], all[1], all[2] ?? 1];
        if (!step) raise('ValueError', 'шаг range не может быть нулём');
        return new Range(from, to, step);
      }
      case 'abs': {
        need(1, 1);
        const i = int(a);
        return i !== null ? Math.abs(i) : a instanceof Real ? new Real(Math.abs(a.v)) : raise('TypeError', `abs ждёт число, а получил ${typeName(a)}`);
      }
      case 'int': {
        need(0, 1);
        if (!args.length) return 0;
        const i = int(a), v = a instanceof Real ? a.v : typeof a === 'string' && /^\s*[+-]?\d+\s*$/.test(a) ? Number(a) : null;
        if (i !== null) return i;
        if (v === null) return raise(typeof a === 'string' ? 'ValueError' : 'TypeError', `из этого не сделать целое число: ${print(a)}`);
        return Number.isSafeInteger(Math.trunc(v)) ? Math.trunc(v) + 0 : raise('OverflowError', 'из этого не сделать целое число');
      }
      case 'float': {
        need(0, 1);
        if (!args.length) return new Real(0);
        if (a instanceof Real) return a;
        const i = int(a);
        if (i !== null) return new Real(i);
        const word = typeof a === 'string' ? /^\s*([+-]?)(?:(inf(?:inity)?)|(nan)|((?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?))\s*$/i.exec(a) : null;
        if (!word) return raise(typeof a === 'string' ? 'ValueError' : 'TypeError', `из этого не сделать дробное число: ${print(a)}`);
        const v = word[2] ? Infinity : word[3] ? NaN : Number(word[4]);
        return new Real(word[1] === '-' ? -v : v);
      }
      case 'bool': need(0, 1); return args.length ? truthy(a) : false;
      case 'str': need(0, 1); return args.length ? print(a) : '';
      case 'list': need(0, 1); return new List(args.length ? collect(a) : []);
      case 'tuple': need(0, 1); return new Tuple(args.length ? collect(a) : []);
      case 'enumerate': {
        need(1, 2);
        const w = walk(a);
        let n = int(args[1] ?? 0) ?? raise('TypeError', 'enumerate начинает счёт с целого числа');
        return new Walker({ has: () => w.has(), at: () => w.at(), take: () => new Tuple([n++, w.take()]) });
      }
      case 'zip': {
        const all: Walk[] = args.map(walk);
        return new Walker({ has: () => all.length > 0 && all.every((w) => w.has()), at: () => all.find((w) => w.at() >= 0)?.at() ?? -1, take: () => new Tuple(all.map((w) => w.take())) });
      }
      default:
        this.say(args.map(print).join(' '));
        return null;
    }
  }
}

function scope(f: Frame, up: number): Map<string, Value> {
  let e = f.env;
  for (let k = up; k > 0; k--) e = e.up!;
  return e.vars;
}

const size = (v: Value): number => (v instanceof List || v instanceof Range || typeof v === 'string' ? v.length : v instanceof Tuple ? v.items.length : 0);

function priceBinary(sign: string, a: Value, b: Value, inPlace: boolean): number {
  const n = size(a), m = size(b), times = int(a) ?? int(b);
  const cost = sign === '+' ? COPY * (inPlace && a instanceof List ? m : a instanceof List || a instanceof Tuple ? n + m : 0)
    : sign === '*' && times !== null && (a instanceof List || b instanceof List) ? 2 * (n + m) * Math.max(0, times) : 0;
  // слишком длинный список всё равно не получится, ждать его незачем
  return cost > 2 * COPY * MAX_LENGTH ? 1 : Math.max(1, cost);
}
function priceCompare(sign: string, a: Value, b: Value): number {
  if ((sign === 'in' || sign === 'not in') && (b instanceof List || b instanceof Tuple)) {
    const at = find(b, a);
    return Math.max(1, 2 * (at < 0 ? size(b) : at + 1)); // прочитать и сравнить каждую до найденной
  }
  if (sign === 'is' || sign === 'is not' || !(a instanceof List || a instanceof Tuple) || !(b instanceof List || b instanceof Tuple)) return 1;
  const x = collect(a), y = collect(b), n = Math.min(x.length, y.length), at = x.findIndex((v, i) => i >= n || !equal(v, y[i]));
  return Math.max(1, COPY * (at < 0 ? n : Math.min(n, at + 1)));
}

function mustList(v: Value): List {
  if (v instanceof List) return v;
  return raise('TypeError', `менять клетки можно только у списка, а здесь ${typeName(v)}`);
}
function place(of: Value, at: Value): number {
  const i = int(at), n = size(of);
  if (i === null) return raise('TypeError', `номер клетки должен быть целым числом, а здесь ${typeName(at)}${at instanceof Real ? ', дели через //' : ''}`);
  if (i < -n || i >= n) return raise('IndexError', `клетки ${i} нет, в списке их ${n}`);
  return i < 0 ? i + n : i;
}
function get(of: Value, at: Value): Value {
  if (typeof of === 'string') return of[place(of, at)];
  if (of instanceof Tuple) return of.items[place(of, at)];
  if (of instanceof List || of instanceof Range) return of.get(place(of, at));
  return raise('TypeError', `номера клеток есть только у списка, а здесь ${typeName(of)}`);
}

/** Какие клетки попали в срез. Границы лежат на стеке сверху. */
function plan(of: Value, stack: Value[]): { at: number[]; from: number; step: number } {
  if (!(of instanceof List || of instanceof Tuple || of instanceof Range || typeof of === 'string')) return raise('TypeError', `срезать можно только список, а здесь ${typeName(of)}`);
  const n = size(of), part = (v: Value): number | null => (v === null ? null : int(v) ?? raise('TypeError', `границы среза должны быть целыми, а здесь ${typeName(v)}${v instanceof Real ? ', дели через //' : ''}`));
  const step = part(stack.at(-1)!) ?? 1;
  if (!step) raise('ValueError', 'шаг среза не может быть нулём');
  const a = part(stack.at(-3)!), b = part(stack.at(-2)!);
  const low = step > 0 ? 0 : -1, high = step > 0 ? n : n - 1;
  const fit = (v: number): number => Math.min(high, Math.max(low, v < 0 ? v + n : v));
  const from = a === null ? (step > 0 ? 0 : n - 1) : fit(a), to = b === null ? (step > 0 ? n : -1) : fit(b), at: number[] = [];
  for (let i = from; step > 0 ? i < to : i > to; i += step) at.push(i);
  return { at, from, step };
}
function tryPlan(of: Value, stack: Value[]): ReturnType<typeof plan> | null {
  try { return plan(of, stack); } catch { return null; }
}

function collect(v: Value): Value[] {
  if (v instanceof List) return v.slice(); // копия сразу, иначе a.extend(a) не кончится никогда
  const w = walk(v), out: Value[] = [];
  while (w.has()) {
    if (out.length >= MAX_LENGTH) raise('MemoryError', `длиннее ${MAX_LENGTH} нельзя`);
    out.push(w.take());
  }
  return out;
}
function extend(list: List, from: Value): void {
  for (const v of collect(from)) list.append(v);
}

function method(list: List, name: string, args: Value[]): Value {
  const need = (from: number, to = from): void => {
    if (args.length < from || args.length > to) raise('TypeError', `.${name}() ждёт аргументов: ${from === to ? from : `от ${from} до ${to}`}, а получил ${args.length}`);
  };
  switch (name) {
    case 'append': need(1); list.append(args[0]); return null;
    case 'pop':
      need(0, 1);
      if (!list.length) raise('IndexError', 'pop из пустого списка');
      return list.remove(place(list, args[0] ?? -1));
    case 'insert': {
      need(2);
      const i = int(args[0]) ?? raise('TypeError', '.insert() ждёт номер клетки, потом значение');
      list.insert(Math.min(list.length, Math.max(0, i < 0 ? i + list.length : i)), args[1]);
      return null;
    }
    case 'extend': need(1); extend(list, args[0]); return null;
    case 'copy': need(0); return new List(list.slice());
    case 'clear': need(0); while (list.length) list.remove(list.length - 1); return null;
    default: {
      need(1);
      if (!list.body) return raise('AttributeError', `.${name}() есть только у тела змеи`);
      if (!list.body.canMerge) return raise('AttributeError', `.${name}() в этой игре выключен`);
      const i = place(list, args[0]);
      return name === 'merge' ? list.body.merge(i) : list.body.split(i);
    }
  }
}
