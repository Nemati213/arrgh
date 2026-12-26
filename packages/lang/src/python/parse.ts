import type { BinaryOp, Catch, CompareOp, Expr, Named, Stmt } from '../tree.ts';
import { meant, syntax, tokenize, type Token } from './tokens.ts';

/** Чего в игре нет, и что об этом сказать. */
const ABSENT: Record<string, string> = {
  class: 'классов здесь нет', lambda: 'lambda здесь нет, напиши обычную функцию', with: 'with здесь нет', async: 'async здесь нет',
  await: 'await здесь нет', yield: 'yield здесь нет, собери список и верни его', '@': 'декораторов здесь нет', '{': 'словарей и множеств здесь нет, есть списки',
  ':=': ':= здесь нет, присвой отдельной строкой', '...': 'вместо ... напиши pass',
};
/** Двухместные операции от слабых к сильным. */
const LEVELS: BinaryOp[][] = [['|'], ['^'], ['&'], ['<<', '>>'], ['+', '-'], ['*', '/', '//', '%']];
const COMPARE = new Set(['<', '>', '<=', '>=', '==', '!=']);
/** Глубже этого скобки и блоки не вкладываем: иначе хитрый текст уронит сам разбор. */
const DEEP = 60;

/** Python в общее дерево операций. Ошибка в тексте вылетает как MethodError с номером строки. */
export function parsePython(source: string): Stmt[] {
  const tokens = tokenize(source);
  let at = 0, depth = 0, loops = 0, functions = 0;
  const now = (): Token => tokens[at];
  const is = (text: string): boolean => (now().type === 'op' || now().type === 'word') && now().text === text;
  const take = (): Token => tokens[at++];
  const accept = (text: string): boolean => is(text) && !!take();

  function show(t: Token): string {
    if (t.type === 'newline' || t.type === 'end' || t.type === 'dedent') return 'конец строки';
    if (t.type === 'indent') return 'отступ';
    return t.type === 'text' || t.type === 'format' ? 'строка в кавычках' : `«${t.text}»`;
  }
  function refuse(t: Token): void {
    if ((t.type === 'word' || t.type === 'op') && t.text in ABSENT) throw syntax(t.line, ABSENT[t.text]);
  }
  function fail(what: string): never {
    refuse(now());
    throw syntax(now().line, `${what}, а здесь ${show(now())}`);
  }
  function need(text: string, where: string): void {
    if (!accept(text)) fail(`${where} нужно «${text}»`);
  }
  function name(what: string): string {
    if (now().type !== 'name') fail(`нужно ${what}`);
    return take().text;
  }
  /** Вложенность растёт и у блоков, и у выражений. */
  function deeper<T>(read: () => T): T {
    if (++depth > DEEP) throw syntax(now().line, 'слишком глубоко вложено');
    const out = read();
    depth--;
    return out;
  }

  // ------------------------------------------------------------ команды

  const program: Stmt[] = [];
  while (now().type !== 'end') statement(program);
  return program;

  function statement(out: Stmt[]): void {
    const t = now(), { line } = t;
    if (t.type === 'indent') throw syntax(line, 'лишний отступ');
    if (t.type === 'word') {
      if (t.text === 'if') { take(); out.push(condition(line)); return; }
      if (t.text === 'while') {
        take();
        const test = expression();
        const body = loopBody('while');
        out.push({ kind: 'while', line, test, body, no: otherwise() });
        return;
      }
      if (t.text === 'for') {
        take();
        const target = asTarget(targets());
        need('in', 'после переменной цикла');
        const from = expressions();
        const body = loopBody('for');
        out.push({ kind: 'for', line, target, from, body, no: otherwise() });
        return;
      }
      if (t.text === 'def') { take(); out.push(definition(line)); return; }
      if (t.text === 'try') { take(); out.push(attempt(line)); return; }
      if (t.text === 'elif' || t.text === 'else') throw syntax(line, `${t.text} без своего if: проверь отступы`);
      if (t.text === 'except' || t.text === 'finally') throw syntax(line, `${t.text} без своего try: проверь отступы`);
    }
    refuse(t);
    line_(out);
  }

  /** Простые команды до конца строки, через точку с запятой. */
  function line_(out: Stmt[]): void {
    do {
      if (now().type === 'newline') break;
      const s = simple();
      if (s) out.push(s);
    } while (accept(';'));
    if (now().type === 'newline') { take(); return; }
    const t = now(), before = tokens[at - 1];
    refuse(t);
    if (t.text === '=' || t.text === ':') throw syntax(t.line, `«${t.text}» здесь лишнее`);
    if (before.type === 'name' && t.type !== 'op') {
      const word = meant(before.text);
      throw syntax(t.line, before.text === 'print' ? 'print вызывают со скобками: print(x)' : `не понял ${show(t)} после «${before.text}»${word ? `. Может, ${word}?` : ''}`);
    }
    throw syntax(t.line, `не понял ${show(t)}`);
  }

  function simple(): Stmt | null {
    const t = now(), { line } = t;
    if (t.type === 'word') switch (t.text) {
      case 'pass': take(); return { kind: 'pass', line };
      case 'break': case 'continue':
        take();
        if (!loops) throw syntax(line, `${t.text} бывает только внутри цикла`);
        return { kind: t.text, line };
      case 'return':
        take();
        if (!functions) throw syntax(line, 'return бывает только внутри функции');
        return { kind: 'return', line, value: now().type === 'newline' || is(';') ? null : expressions() };
      case 'raise': {
        take();
        const value = now().type === 'newline' || is(';') ? null : expression();
        if (is('from')) throw syntax(line, 'raise ... from здесь нет');
        return { kind: 'raise', line, value };
      }
      case 'del': {
        take();
        const all = expressions();
        return { kind: 'delete', line, targets: (all.kind === 'tuple' ? all.items : [all]).map(asTarget) };
      }
      case 'global': case 'nonlocal': {
        take();
        const names = [name('имя переменной')];
        while (accept(',')) names.push(name('имя переменной'));
        return { kind: 'scope', line, word: t.text, names };
      }
      case 'assert': {
        take();
        const test = expression();
        return { kind: 'assert', line, test, text: accept(',') ? expression() : null };
      }
      case 'import': case 'from': {
        // подсказки типов ничего не делают, их пропускаем, остальных библиотек нет
        const lib = tokens[at + 1]?.text;
        while (now().type !== 'newline' && !is(';')) take();
        if (t.text === 'from' && (lib === 'typing' || lib === '__future__')) return null;
        return { kind: 'absent', line, text: 'библиотек в игре нет, пиши сам' };
      }
    }
    const first = expressions();
    if (accept(':')) {
      // подсказка типа: x: int = 5
      asTarget(first);
      expression();
      if (!accept('=')) return null;
      return { kind: 'assign', line, targets: [first], value: expressions() };
    }
    if (is('=')) {
      const all = [first];
      while (accept('=')) all.push(expressions());
      const value = all.pop()!;
      return { kind: 'assign', line, targets: all.map(asTarget), value };
    }
    if (now().type === 'op' && now().text.length > 1 && now().text.endsWith('=') && !COMPARE.has(now().text) && !is(':=')) {
      const op = take().text.slice(0, -1) as BinaryOp;
      if (first.kind !== 'name' && first.kind !== 'index') throw syntax(line, `слева от ${op}= должна быть переменная или одна клетка списка`);
      return { kind: 'update', line, op, target: first, value: expressions() };
    }
    return { kind: 'expr', line, value: first };
  }

  function condition(line: number): Stmt {
    const test = expression(), yes = block('if');
    const t = now();
    if (accept('elif')) return { kind: 'if', line, test, yes, no: [condition(t.line)] };
    return { kind: 'if', line, test, yes, no: otherwise() };
  }
  function otherwise(): Stmt[] {
    if (!accept('else')) return [];
    if (is('if')) throw syntax(now().line, 'вместо else if в Python пишут elif');
    return block('else');
  }
  function loopBody(word: string): Stmt[] {
    loops++;
    const body = block(word);
    loops--;
    return body;
  }

  function definition(line: number): Stmt {
    const title = name('имя функции'), params: { name: string; value: Expr | null }[] = [];
    need('(', 'после имени функции');
    while (!is(')')) {
      // одинокие * и / только ограничивают, как передавать аргументы, на работу функции они не влияют
      if ((is('*') || is('/')) && tokens[at + 1].text === ',') {
        at += 2;
        continue;
      }
      if (is('*') || is('**')) throw syntax(now().line, `«${now().text}» в аргументах функции здесь нет`);
      const param = name('имя аргумента');
      if (params.some((p) => p.name === param)) throw syntax(tokens[at - 1].line, `аргумент ${param} повторяется`);
      if (accept(':')) expression();
      const value = accept('=') ? expression() : null;
      if (!value && params.at(-1)?.value) throw syntax(tokens[at - 1].line, `у аргумента ${param} нет значения по умолчанию, а у предыдущего есть`);
      params.push({ name: param, value });
      if (!accept(',')) break;
    }
    need(')', 'после аргументов');
    if (accept('->')) expression();
    const outside = loops;
    loops = 0;
    functions++;
    const body = block('def');
    functions--;
    loops = outside;
    return { kind: 'def', line, name: title, params, body };
  }

  function attempt(line: number): Stmt {
    const body = block('try'), catches: Catch[] = [];
    while (is('except')) {
      const on = take().line;
      if (catches.length && !catches.at(-1)!.types) throw syntax(on, 'после except без имени других except быть не может');
      const types = is(':') ? null : expression();
      const as = accept('as') ? name('имя для ошибки') : null;
      catches.push({ line: on, types, name: as, body: block('except') });
    }
    const no = catches.length ? otherwise() : [], last = accept('finally') ? block('finally') : [];
    if (!catches.length && !last.length) throw syntax(line, 'после try нужен except или finally');
    return { kind: 'try', line, body, catches, no, last };
  }

  function block(after: string): Stmt[] {
    if (is('=')) throw syntax(now().line, 'сравнивают через ==, а = это присваивание');
    if (is('{')) throw syntax(now().line, `вместо { после ${after} ставят двоеточие, а команды пишут ниже с отступом`);
    if (!accept(':')) {
      if (now().type === 'newline') throw syntax(now().line, `в конце строки с ${after} нужно двоеточие`);
      fail(`после ${after} нужно двоеточие`);
    }
    const out: Stmt[] = [];
    if (now().type !== 'newline') {
      const t = now();
      if (t.type === 'word' && ['if', 'while', 'for', 'def', 'try'].includes(t.text)) throw syntax(t.line, `${t.text} надо начать с новой строки`);
      line_(out);
      return out;
    }
    take();
    if (now().type !== 'indent') throw syntax(now().line, `после ${after} с двоеточием нужна строка с отступом`);
    take();
    deeper(() => { while (now().type !== 'dedent') statement(out); });
    take();
    return out;
  }

  // ------------------------------------------------------------ выражения

  /** Одно выражение или несколько через запятую, тогда это кортеж. */
  function expressions(): Expr {
    const { line } = now(), first = expression();
    if (!is(',')) return first;
    const items = [first];
    while (accept(',')) {
      if (now().type === 'newline' || is('=') || is(')') || is(':') || is(';')) break;
      items.push(expression());
    }
    return { kind: 'tuple', line, items };
  }
  /** Переменные цикла for: без сравнений, чтобы не съесть in. */
  function targets(): Expr {
    const { line } = now(), first = binary(0);
    if (!is(',')) return first;
    const items = [first];
    while (accept(',')) {
      if (is('in')) break;
      items.push(binary(0));
    }
    return { kind: 'tuple', line, items };
  }

  function asTarget(e: Expr): Expr {
    if (e.kind === 'list' || e.kind === 'tuple') {
      if (!e.items.length) throw syntax(e.line, 'слева от = пусто');
      e.items.forEach(asTarget);
      return e;
    }
    if (e.kind !== 'name' && e.kind !== 'index' && e.kind !== 'slice') throw syntax(e.line, 'слева от = должна быть переменная или клетка списка');
    return e;
  }

  function expression(): Expr {
    return deeper(() => {
      const { line } = now(), yes = or();
      if (is(':=')) refuse(now());
      if (!is('if')) return yes;
      take();
      const test = or();
      if (!accept('else')) fail('после «x if условие» нужно else');
      return { kind: 'choice', line, test, yes, no: expression() };
    });
  }
  function or(): Expr {
    let left = and();
    while (is('or')) left = { kind: 'logic', line: take().line, op: 'or', left, right: and() };
    return left;
  }
  function and(): Expr {
    let left = not();
    while (is('and')) left = { kind: 'logic', line: take().line, op: 'and', left, right: not() };
    return left;
  }
  function not(): Expr {
    if (!is('not')) return compare();
    const { line } = take();
    return deeper(() => ({ kind: 'unary', line, op: 'not', value: not() }));
  }

  function compareOp(): CompareOp | null {
    const t = now();
    if (t.type === 'op' && COMPARE.has(t.text)) return take().text as CompareOp;
    if (accept('in')) return 'in';
    if (accept('is')) return accept('not') ? 'is not' : 'is';
    if (is('not') && tokens[at + 1].type === 'word' && tokens[at + 1].text === 'in') {
      at += 2;
      return 'not in';
    }
    return null;
  }
  function compare(): Expr {
    const { line } = now(), first = binary(0), rest: { op: CompareOp; value: Expr }[] = [];
    for (let op = compareOp(); op; op = compareOp()) rest.push({ op, value: binary(0) });
    return rest.length ? { kind: 'compare', line, first, rest } : first;
  }

  function binary(level: number): Expr {
    if (level === LEVELS.length) return unary();
    let left = binary(level + 1);
    while (now().type === 'op' && (LEVELS[level] as string[]).includes(now().text)) {
      const t = take();
      if ((t.text === '+' || t.text === '-') && is(t.text) && ['newline', 'op'].includes(tokens[at + 1].type) && !['(', '[', '-', '+', '~'].includes(tokens[at + 1].text)) {
        throw syntax(t.line, `${t.text}${t.text} в Python нет, пиши ${left.kind === 'name' ? left.name : 'i'} ${t.text}= 1`);
      }
      left = { kind: 'binary', line: t.line, op: t.text as BinaryOp, left, right: binary(level + 1) };
    }
    return left;
  }
  function unary(): Expr {
    if (!is('-') && !is('+') && !is('~')) return power();
    const t = take();
    return deeper((): Expr => {
      const value = unary();
      // -1 это само число, а не операция, как и в настоящем Python
      if (t.text === '-' && (value.kind === 'number' || value.kind === 'real')) return { ...value, value: value.kind === 'number' ? 0 - value.value : -value.value };
      return { kind: 'unary', line: t.line, op: t.text as '-' | '+' | '~', value };
    });
  }
  function power(): Expr {
    const left = primary();
    if (!is('**')) return left;
    const { line } = take();
    return { kind: 'binary', line, op: '**', left, right: unary() };
  }

  function primary(): Expr {
    let e = atom();
    for (;;) {
      const { line } = now();
      if (accept('(')) {
        const { args, named } = args_();
        e = { kind: 'call', line, fn: e, args, named };
      } else if (accept('[')) e = subscript(e, line);
      else if (accept('.')) {
        const method = name('имя после точки');
        if (!accept('(')) throw syntax(line, `у списков есть только методы, после .${method} нужны скобки`);
        e = { kind: 'method', line, of: e, name: method, ...args_() };
      } else return e;
    }
  }
  function args_(): { args: Expr[]; named: Named[] } {
    const args: Expr[] = [], named: Named[] = [];
    while (!is(')')) {
      if (is('*') || is('**')) {
        const { line, text } = take();
        expression();
        args.push({ kind: 'absent', line, text: `«${text}» в вызове здесь нет, перечисли аргументы` });
        if (!accept(',')) break;
        continue;
      }
      if (now().type === 'name' && tokens[at + 1].type === 'op' && tokens[at + 1].text === '=') {
        const title = take().text;
        take();
        if (named.some((n) => n.name === title)) throw syntax(now().line, `аргумент ${title} повторяется`);
        named.push({ name: title, value: expression() });
      } else {
        if (named.length) throw syntax(now().line, 'сначала идут обычные аргументы, потом с именами');
        args.push(expression());
        if (is('for')) throw syntax(now().line, 'генераторов здесь нет, поставь квадратные скобки: [x for x in a]');
      }
      if (!accept(',')) break;
    }
    need(')', 'после аргументов');
    return { args, named };
  }
  function subscript(of: Expr, line: number): Expr {
    const part = (): Expr | null => (is(':') || is(']') ? null : expression());
    if (is(']')) throw syntax(line, 'в квадратных скобках нужен номер клетки');
    const from = part();
    if (accept(']')) return { kind: 'index', line, of, at: from! };
    if (is(',')) throw syntax(line, 'у списка один индекс, пиши a[i][j]');
    need(':', 'в срезе');
    const to = part(), step = accept(':') ? part() : null;
    need(']', 'после среза');
    return { kind: 'slice', line, of, from, to, step };
  }

  function atom(): Expr {
    const t = now(), { line } = t;
    if (t.type === 'number' || t.type === 'real') return { kind: take().type as 'number' | 'real', line, value: t.value };
    if (t.type === 'text' || t.type === 'format') {
      let value = '', format = false;
      while (now().type === 'text' || now().type === 'format') {
        format ||= now().type === 'format';
        value += take().text;
      }
      return format ? { kind: 'absent', line, text: 'f-строк здесь нет' } : { kind: 'text', line, value };
    }
    if (t.type === 'name') return { kind: 'name', line, name: take().text };
    if (accept('True')) return { kind: 'bool', line, value: true };
    if (accept('False')) return { kind: 'bool', line, value: false };
    if (accept('None')) return { kind: 'none', line };
    if (accept('(')) {
      if (accept(')')) return { kind: 'tuple', line, items: [] };
      const inside = expressions();
      if (is('for')) throw syntax(line, 'генераторов здесь нет, поставь квадратные скобки: [x for x in a]');
      need(')', 'после выражения в скобках');
      return inside;
    }
    if (accept('[')) return list(line);
    return fail('нужно число, переменная или выражение');
  }
  function list(line: number): Expr {
    const items: Expr[] = [];
    while (!is(']')) {
      items.push(expression());
      if (is('for')) {
        if (items.length > 1) throw syntax(line, 'не понял for после запятой');
        return gather(line, items[0]);
      }
      if (!accept(',')) break;
    }
    need(']', 'в конце списка');
    return { kind: 'list', line, items };
  }
  function gather(line: number, item: Expr): Expr {
    const all: { target: Expr; from: Expr; tests: Expr[] }[] = [];
    while (accept('for')) {
      const target = asTarget(targets());
      need('in', 'после переменной цикла');
      const from = or(), tests: Expr[] = [];
      while (accept('if')) tests.push(or());
      all.push({ target, from, tests });
    }
    need(']', 'в конце списка');
    return { kind: 'gather', line, item, loops: all };
  }
}
