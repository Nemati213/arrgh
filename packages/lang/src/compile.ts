import { MethodError } from '@slice/core';
import type { BinaryOp, CompareOp, Expr, Stmt, UnaryOp } from './tree.ts';
import { Builtin, ERRORS, ErrorType, Real, type Value } from './values.ts';

/** Одна команда машины. Цену и действие каждой знает machine.ts. */
export type Instr = { line: number } & (
  | { op: 'const'; value: Value }
  | { op: 'load' | 'store' | 'stash' | 'forget'; name: string; up: number }
  | { op: 'pop' | 'under' | 'index' | 'slice' | 'putSlice' | 'cut' | 'cutSlice' | 'walk' | 'return' | 'endTry' | 'match' | 'raise' | 'again' | 'body' | 'foes' | 'finish' }
  | { op: 'copy' | 'list' | 'tuple' | 'unpack' | 'gather'; n: number }
  | { op: 'unary'; sign: UnaryOp }
  | { op: 'binary'; sign: BinaryOp; inPlace: boolean }
  | { op: 'compare'; sign: CompareOp }
  /** valueFirst: на стеке сначала значение, потом список и номер. Иначе значение последнее. */
  | { op: 'put'; valueFirst: boolean }
  | { op: 'and' | 'or' | 'chain' | 'jump' | 'unless' | 'next' | 'try'; to: number }
  | { op: 'mark' | 'loop'; loop: number; to: number }
  | { op: 'call' | 'method' | 'start'; name: string; n: number; named: string[] }
  | { op: 'def'; proto: Proto; defaults: number }
);
export interface Proto { name: string; params: string[]; code: Instr[]; loops: number }
export interface Program { main: Proto; entry: string }

/** Наш Python умеет эти функции. */
const BUILTINS = ['len', 'range', 'abs', 'int', 'float', 'bool', 'str', 'list', 'tuple', 'enumerate', 'zip', 'print'];
const METHODS = ['append', 'pop', 'insert', 'extend', 'copy', 'clear', 'merge', 'split'];
/** Делают за игрока то, ради чего игра и затеяна. */
const LAZY = new Set(['sorted', 'min', 'max', 'sum', 'reversed', 'any', 'all', 'map', 'filter', 'sort', 'reverse', 'index', 'count', 'remove']);
const HINT: Record<string, string> = { reversed: ', например range(n - 1, -1, -1)' };
const ABSENT: Record<string, string> = { set: 'множеств здесь нет, есть списки', dict: 'словарей здесь нет, есть списки' };
const LOOKALIKE: Record<string, string> = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', у: 'y', х: 'x', А: 'A', В: 'B', Е: 'E', К: 'K', М: 'M', Н: 'H', О: 'O', Р: 'P', С: 'C', Т: 'T', Х: 'X' };
const latin = (name: string): string => name.replace(/./gu, (c) => LOOKALIKE[c] ?? c);

interface Scope { names: Set<string>; global: Set<string>; outer: Set<string>; up: Scope | null }
/** Что надо убрать за собой, когда break, continue или return выпрыгивает из блока. */
type Around =
  | { kind: 'loop'; walker: boolean; again: number; breaks: number[] }
  | { kind: 'try' }
  | { kind: 'finally'; body: Stmt[] };

/**
 * Дерево в команды машины. Имена, которых нет, находятся сразу, а не посреди боя.
 * keeper: это код щита, ему кроме тела передают чужие головы.
 */
export function compile(source: Stmt[], keeper = false): Program {
  const tree = needed(source);
  const top: Scope = { names: assigned(tree), global: new Set(), outer: new Set(), up: null };
  for (const name of globals(tree)) top.names.add(name);
  const entry = findEntry(tree, keeper), last = entry.line;
  const main = unit('', [], tree, top, (emit) => {
    emit({ op: 'load', line: last, name: entry.name, up: 0 });
    emit({ op: 'body', line: last });
    if (keeper) emit({ op: 'foes', line: last });
    emit({ op: 'start', line: last, name: entry.name, n: keeper ? 2 : 1, named: [] });
    emit({ op: 'finish', line: last });
  });
  return { main, entry: entry.name };
}

function unit(name: string, params: string[], body: Stmt[], scope: Scope, end?: (emit: (i: Instr) => number) => void): Proto {
  const code: Instr[] = [], around: Around[] = [];
  /** Где лежат ошибки тех except, внутри которых мы сейчас: их повторяет raise без имени. */
  const caught: string[] = [];
  /** Переменные внутри [x for x in a] живут отдельно, поэтому получают другое имя. */
  let renames = new Map<string, string>();
  let loops = 0, hidden = 0;

  const emit = (i: Instr): number => code.push(i) - 1;
  const land = (...jumps: number[]): void => { for (const j of jumps) (code[j] as { to: number }).to = code.length; };
  const jump = (op: 'and' | 'or' | 'chain' | 'jump' | 'unless' | 'next' | 'try', line: number): number => emit({ op, line, to: -1 });
  const secret = (): string => `·${++hidden}`;

  body.forEach(statement);
  if (end) end(emit);
  else {
    const line = code.at(-1)?.line ?? 0;
    emit({ op: 'const', line, value: null });
    emit({ op: 'return', line });
  }
  return { name, params, code, loops };

  // ------------------------------------------------------------ имена

  function place(title: string): { name: string; up: number } | null {
    const other = renames.get(title);
    if (other) return { name: other, up: 0 };
    let s: Scope | null = scope, up = 0;
    if (s.global.has(title)) {
      while (s.up) { s = s.up; up++; }
      return { name: title, up };
    }
    if (s.outer.has(title)) { s = s.up; up++; }
    for (; s; s = s.up, up++) if (s.names.has(title) && !s.global.has(title) && !s.outer.has(title)) return { name: title, up };
    return null;
  }

  function load(title: string, line: number): void {
    const found = place(title);
    if (found) { emit({ op: 'load', line, ...found }); return; }
    if (BUILTINS.includes(title)) emit({ op: 'const', line, value: new Builtin(title) });
    else if (ERRORS.includes(title)) emit({ op: 'const', line, value: new ErrorType(title) });
    else if (title === '__name__') emit({ op: 'const', line, value: 'slice' });
    else if (LAZY.has(title)) throw new MethodError(line, `NameError: ${title} отключена, пиши сам${HINT[title] ?? ''}`);
    else if (title in ABSENT) throw new MethodError(line, 'NameError: ' + ABSENT[title]);
    else {
      const twin = latin(title);
      const typo = twin !== title && (place(twin) || BUILTINS.includes(twin));
      throw new MethodError(line, `NameError: нет имени «${title}»` + (typo ? ': похоже, в нём русская буква вместо латинской' : ''));
    }
  }

  // ------------------------------------------------------------ команды

  function statement(s: Stmt): void {
    const { line } = s;
    switch (s.kind) {
      case 'pass': return;
      case 'expr':
        // строка сама по себе это пояснение к функции
        if (s.value.kind === 'text') return;
        expr(s.value);
        emit({ op: 'pop', line });
        return;
      case 'assign':
        expr(s.value);
        s.targets.forEach((t, i) => {
          if (i < s.targets.length - 1) emit({ op: 'copy', line, n: 1 });
          store(t);
        });
        return;
      case 'update': {
        const { target: t } = s;
        if (t.kind === 'index') {
          expr(t.of);
          expr(t.at);
          emit({ op: 'copy', line, n: 2 });
          emit({ op: 'index', line });
        } else expr(t);
        expr(s.value);
        emit({ op: 'binary', line, sign: s.op, inPlace: true });
        if (t.kind === 'index') emit({ op: 'put', line, valueFirst: false }); else store(t);
        return;
      }
      case 'if': {
        expr(s.test);
        const no = jump('unless', line);
        s.yes.forEach(statement);
        if (!s.no.length) { land(no); return; }
        const done = jump('jump', line);
        land(no);
        s.no.forEach(statement);
        land(done);
        return;
      }
      case 'while': {
        const loop = loops++, begin = emit({ op: 'mark', line, loop, to: 0 }) + 1;
        expr(s.test);
        const out = jump('unless', line), me: Around = { kind: 'loop', walker: false, again: -1, breaks: [] };
        inside(me, s.body, () => emit({ op: 'loop', line, loop, to: begin }));
        land(out);
        s.no.forEach(statement);
        land(...me.breaks);
        return;
      }
      case 'for': {
        expr(s.from);
        emit({ op: 'walk', line });
        const begin = code.length, out = jump('next', line), me: Around = { kind: 'loop', walker: true, again: begin, breaks: [] };
        store(s.target);
        inside(me, s.body, () => emit({ op: 'jump', line, to: begin }));
        land(out);
        s.no.forEach(statement);
        land(...me.breaks);
        return;
      }
      case 'break': case 'continue': escape(s.kind, line); return;
      case 'return': {
        if (s.value) expr(s.value); else emit({ op: 'const', line, value: null });
        if (around.some((x) => x.kind !== 'loop')) {
          const keep = secret();
          emit({ op: 'stash', line, name: keep, up: 0 });
          unwind(0, line);
          emit({ op: 'load', line, name: keep, up: 0 });
        }
        emit({ op: 'return', line });
        return;
      }
      case 'def': {
        const names = assigned(s.body), global = new Set<string>(), outer = new Set<string>();
        declared(s.body, (d) => d.names.forEach((n) => (d.word === 'global' ? global : outer).add(n)));
        for (const p of s.params) names.add(p.name);
        const defaults = s.params.filter((p) => p.value);
        for (const p of defaults) expr(p.value!);
        for (const n of outer) if (!scope.up || !place(n) || (place(n)!.up === depth(scope))) throw new MethodError(line, `SyntaxError: снаружи функции нет переменной «${n}» для nonlocal`);
        emit({ op: 'def', line, proto: unit(s.name, s.params.map((p) => p.name), s.body, { names, global, outer, up: scope }), defaults: defaults.length });
        // объявление ничего не стоит, иначе вспомогательные функции были бы дороже кода без них
        emit({ op: 'stash', line, ...place(s.name)! });
        return;
      }
      case 'try': attempt(s); return;
      case 'raise':
        if (s.value) { expr(s.value); emit({ op: 'raise', line }); return; }
        if (!caught.length) throw new MethodError(line, 'SyntaxError: raise без имени ошибки бывает только внутри except');
        emit({ op: 'load', line, name: caught.at(-1)!, up: 0 });
        emit({ op: 'again', line });
        return;
      case 'delete':
        for (const t of s.targets) remove(t);
        return;
      case 'assert': {
        expr(s.test);
        const no = jump('unless', line), done = jump('jump', line);
        land(no);
        emit({ op: 'const', line, value: new ErrorType('AssertionError') });
        if (s.text) expr(s.text);
        emit({ op: 'call', line, name: '', n: s.text ? 1 : 0, named: [] });
        emit({ op: 'raise', line });
        land(done);
        return;
      }
      case 'scope': return;
      case 'absent': throw new MethodError(line, 'SyntaxError: ' + s.text);
    }
  }

  /** Тело цикла. continue прыгает туда, где again. */
  function inside(me: Around & { kind: 'loop' }, list: Stmt[], again: () => number): void {
    const from = code.length;
    around.push(me);
    list.forEach(statement);
    around.pop();
    const at = again();
    // continue записан прыжком в -2, теперь известно куда
    for (let i = from; i < at; i++) {
      const c = code[i];
      if (c.op === 'jump' && c.to === -2) c.to = at;
    }
  }

  function escape(word: 'break' | 'continue', line: number): void {
    const at = around.findLastIndex((x) => x.kind === 'loop'), loop = around[at] as Around & { kind: 'loop' };
    unwind(at + 1, line);
    if (word === 'continue') { emit({ op: 'jump', line, to: -2 }); return; }
    if (loop.walker) emit({ op: 'pop', line });
    loop.breaks.push(jump('jump', line));
  }

  /** Выйти из всех try глубже floor, по дороге выполнив их finally. */
  function unwind(floor: number, line: number): void {
    const saved = around.slice();
    while (around.length > floor) {
      const x = around.pop()!;
      if (x.kind === 'loop') continue;
      emit({ op: 'endTry', line });
      if (x.kind === 'finally') x.body.forEach(statement);
    }
    around.push(...saved.slice(floor));
  }

  function attempt(s: Stmt & { kind: 'try' }): void {
    const { line } = s;
    if (s.last.length) {
      const handler = jump('try', line);
      around.push({ kind: 'finally', body: s.last });
      if (s.catches.length) attempt({ ...s, last: [] }); else s.body.forEach(statement);
      around.pop();
      emit({ op: 'endTry', line });
      s.last.forEach(statement);
      const done = jump('jump', line), error = secret();
      land(handler);
      emit({ op: 'stash', line, name: error, up: 0 });
      s.last.forEach(statement);
      emit({ op: 'load', line, name: error, up: 0 });
      emit({ op: 'again', line });
      land(done);
      return;
    }
    const handler = jump('try', line), done: number[] = [], error = secret();
    around.push({ kind: 'try' });
    s.body.forEach(statement);
    around.pop();
    emit({ op: 'endTry', line });
    s.no.forEach(statement);
    done.push(jump('jump', line));
    land(handler);
    emit({ op: 'stash', line, name: error, up: 0 });
    caught.push(error);
    for (const c of s.catches) {
      let skip = -1;
      if (c.types) {
        emit({ op: 'load', line: c.line, name: error, up: 0 });
        expr(c.types);
        emit({ op: 'match', line: c.line });
        skip = jump('unless', c.line);
      }
      if (c.name) {
        emit({ op: 'load', line: c.line, name: error, up: 0 });
        emit({ op: 'stash', line: c.line, ...place(c.name)! });
      }
      c.body.forEach(statement);
      done.push(jump('jump', c.line));
      if (skip >= 0) land(skip);
    }
    caught.pop();
    emit({ op: 'load', line, name: error, up: 0 });
    emit({ op: 'again', line });
    land(...done);
  }

  function remove(t: Expr): void {
    const { line } = t;
    if (t.kind === 'name') emit({ op: 'forget', line, ...place(t.name)! });
    else if (t.kind === 'index') {
      expr(t.of);
      expr(t.at);
      emit({ op: 'cut', line });
    } else if (t.kind === 'slice') {
      bounds(t);
      emit({ op: 'cutSlice', line });
    } else (t as Expr & { kind: 'tuple' }).items.forEach(remove);
  }

  /** Значение лежит на стеке, положить его в target. */
  function store(t: Expr): void {
    const { line } = t;
    if (t.kind === 'name') emit({ op: 'store', line, ...place(t.name)! });
    else if (t.kind === 'index') {
      expr(t.of);
      expr(t.at);
      emit({ op: 'put', line, valueFirst: true });
    } else if (t.kind === 'slice') {
      bounds(t);
      emit({ op: 'putSlice', line });
    } else {
      const { items } = t as Expr & { kind: 'tuple' };
      emit({ op: 'unpack', line, n: items.length });
      items.forEach(store);
    }
  }

  function bounds(t: Expr & { kind: 'slice' }): void {
    expr(t.of);
    for (const part of [t.from, t.to, t.step]) if (part) expr(part); else emit({ op: 'const', line: t.line, value: null });
  }

  // ------------------------------------------------------------ выражения

  function expr(e: Expr): void {
    const { line } = e;
    switch (e.kind) {
      case 'number': case 'text': case 'bool': emit({ op: 'const', line, value: e.value }); return;
      case 'real': emit({ op: 'const', line, value: new Real(e.value) }); return;
      case 'none': emit({ op: 'const', line, value: null }); return;
      case 'absent': throw new MethodError(line, 'SyntaxError: ' + e.text);
      case 'name': load(e.name, line); return;
      case 'list': case 'tuple':
        e.items.forEach(expr);
        emit({ op: e.kind, line, n: e.items.length });
        return;
      case 'unary': expr(e.value); emit({ op: 'unary', line, sign: e.op }); return;
      case 'binary': expr(e.left); expr(e.right); emit({ op: 'binary', line, sign: e.op, inPlace: false }); return;
      case 'logic': {
        expr(e.left);
        const done = jump(e.op, line);
        expr(e.right);
        land(done);
        return;
      }
      case 'compare': {
        expr(e.first);
        const done: number[] = [];
        e.rest.forEach(({ op, value }, i) => {
          expr(value);
          const more = i < e.rest.length - 1;
          if (more) emit({ op: 'under', line });
          emit({ op: 'compare', line, sign: op });
          if (more) done.push(jump('chain', line));
        });
        land(...done);
        return;
      }
      case 'choice': {
        expr(e.test);
        const no = jump('unless', line);
        expr(e.yes);
        const done = jump('jump', line);
        land(no);
        expr(e.no);
        land(done);
        return;
      }
      case 'index': expr(e.of); expr(e.at); emit({ op: 'index', line }); return;
      case 'slice': bounds(e); emit({ op: 'slice', line }); return;
      case 'call': {
        // print(x, end=' ') печатает некуда, поэтому его настройки просто не нужны
        const named = e.fn.kind === 'name' && e.fn.name === 'print' && !place('print') ? [] : e.named;
        expr(e.fn);
        e.args.forEach(expr);
        named.forEach((n) => expr(n.value));
        emit({ op: 'call', line, name: '', n: e.args.length, named: named.map((n) => n.name) });
        return;
      }
      case 'method':
        if (LAZY.has(e.name)) throw new MethodError(line, `AttributeError: .${e.name}() отключён, пиши сам`);
        if (!METHODS.includes(e.name)) throw new MethodError(line, `AttributeError: у списка нет метода .${e.name}()`);
        if (e.named.length) throw new MethodError(line, `TypeError: у .${e.name}() нет именованных аргументов`);
        expr(e.of);
        e.args.forEach(expr);
        emit({ op: 'method', line, name: e.name, n: e.args.length, named: [] });
        return;
      case 'gather': {
        const before = renames;
        emit({ op: 'list', line, n: 0 });
        const round = (k: number): void => {
          if (k === e.loops.length) {
            expr(e.item);
            emit({ op: 'gather', line, n: k + 1 });
            return;
          }
          const { target, from, tests } = e.loops[k];
          expr(from);
          emit({ op: 'walk', line });
          renames = new Map(renames);
          for (const n of namesIn(target)) renames.set(n, `${n}·${++hidden}`);
          const begin = code.length, out = jump('next', line);
          store(target);
          for (const test of tests) {
            expr(test);
            emit({ op: 'unless', line, to: begin });
          }
          round(k + 1);
          emit({ op: 'jump', line, to: begin });
          land(out);
        };
        round(0);
        renames = before;
        return;
      }
    }
  }
}

/**
 * Снаружи функций выполняем только то, чем функции пользуются: MAX = 100 нужен, а пример вызова под сортировкой нет.
 * Иначе игрок платил бы тактами за чужой пример на каждом нажатии. Блок if __name__ == "__main__" выпадает по той же причине.
 */
function needed(tree: Stmt[]): Stmt[] {
  const defs = tree.filter((s) => s.kind === 'def'), want = new Set<string>();
  // только то, что снаружи и создаётся: сами функции остаются всегда, а len и range тут ни при чём
  const made = assigned(tree.filter((s) => s.kind !== 'def'));
  for (const f of defs) for (const n of outside(f)) if (made.has(n)) want.add(n);
  const keep = new Set<Stmt>(defs);
  for (let more = true; more;) {
    more = false;
    for (const s of tree) {
      if (keep.has(s) || ![...want].some((n) => mentions(s, n))) continue;
      keep.add(s);
      more = true;
      for (const n of mentioned(s)) if (made.has(n)) want.add(n);
    }
  }
  return tree.filter((s) => keep.has(s));
}
/** Имена, которые функция берёт снаружи. */
function outside(f: Stmt & { kind: 'def' }): Set<string> {
  const out = new Set<string>(), local = assigned(f.body);
  for (const p of f.params) local.add(p.name);
  for (const n of globals(f.body)) {
    local.delete(n);
    out.add(n);
  }
  for (const n of mentioned(f.body)) if (!local.has(n)) out.add(n);
  for (const p of f.params) for (const n of mentioned(p.value)) out.add(n);
  return out;
}

const depth = (s: Scope): number => (s.up ? 1 + depth(s.up) : 0);

function namesIn(t: Expr): string[] {
  if (t.kind === 'name') return [t.name];
  return t.kind === 'list' || t.kind === 'tuple' ? t.items.flatMap(namesIn) : [];
}

/** Обойти команды вместе с вложенными, но не заходя внутрь функций. */
function each(list: Stmt[], see: (s: Stmt) => void): void {
  for (const s of list) {
    see(s);
    if (s.kind === 'if') { each(s.yes, see); each(s.no, see); }
    if (s.kind === 'while' || s.kind === 'for') { each(s.body, see); each(s.no, see); }
    if (s.kind === 'try') { each(s.body, see); s.catches.forEach((c) => each(c.body, see)); each(s.no, see); each(s.last, see); }
  }
}
function declared(list: Stmt[], see: (s: Stmt & { kind: 'scope' }) => void): void {
  each(list, (s) => { if (s.kind === 'scope') see(s); });
}

/** Имена, которым в этих командах что-то присваивают: они местные. */
function assigned(list: Stmt[]): Set<string> {
  const out = new Set<string>(), add = (t: Expr): void => namesIn(t).forEach((n) => out.add(n));
  each(list, (s) => {
    if (s.kind === 'assign' || s.kind === 'delete') s.targets.forEach(add);
    if (s.kind === 'update' || s.kind === 'for') add(s.target);
    if (s.kind === 'def') out.add(s.name);
    if (s.kind === 'try') s.catches.forEach((c) => c.name && out.add(c.name));
  });
  return out;
}
/** Имена из global во всех функциях, даже если снаружи им ничего не присвоено. */
function globals(list: Stmt[]): string[] {
  const out: string[] = [];
  each(list, (s) => {
    if (s.kind === 'scope' && s.word === 'global') out.push(...s.names);
    if (s.kind === 'def') out.push(...globals(s.body));
  });
  return out;
}

/** Какую функцию зовёт кнопка: ту, что можно вызвать с одним аргументом и которую не зовут другие. Щиту нужны два. */
function findEntry(tree: Stmt[], keeper: boolean): Stmt & { kind: 'def' } {
  const all = tree.filter((s) => s.kind === 'def'), need = keeper ? 2 : 1;
  const fits = all.filter((f) => f.params.length >= need && f.params.slice(need).every((p) => p.value));
  if (keeper && !fits.length) throw new MethodError(all.at(-1)?.line ?? 0, 'TypeError: щиту нужна функция с двумя аргументами: def keep(a, foes):');
  if (!all.length) throw new MethodError(0, 'SyntaxError: нужна функция, которую вызовет кнопка, например def sort(a):');
  if (!fits.length) {
    const f = all.at(-1)!, n = f.params.length;
    const args = n === 3 ? 'a, 0, len(a) - 1' : n === 2 ? 'a, len(a)' : 'a, ...';
    throw new MethodError(f.line, `TypeError: кнопка передаёт один аргумент, а у ${f.name} их ${n}. ${n ? `Допиши внизу: def start(a): ${f.name}(${args})` : `Пиши def ${f.name}(a):`}`);
  }
  const used = (name: string): boolean => all.some((f) => f.name !== name && mentions(f.body, name));
  return fits.findLast((f) => !used(f.name)) ?? fits.at(-1)!;
}
function mentioned(node: unknown, out = new Set<string>()): Set<string> {
  if (!node || typeof node !== 'object') return out;
  const { kind, name } = node as { kind?: string; name?: string };
  if (kind === 'name') out.add(name!);
  for (const v of Object.values(node)) mentioned(v, out);
  return out;
}
const mentions = (node: unknown, name: string): boolean => mentioned(node).has(name);
