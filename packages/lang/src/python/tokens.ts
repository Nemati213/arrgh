import { MethodError } from '@slice/core';

export interface Token {
  type: 'name' | 'word' | 'number' | 'real' | 'text' | 'format' | 'op' | 'newline' | 'indent' | 'dedent' | 'end';
  /** Имя, слово, знак или содержимое строки. */
  text: string;
  value: number;
  line: number;
}

const WORDS = new Set(('False None True and as assert async await break class continue def del elif else except finally for from global if import '
  + 'in is lambda nonlocal not or pass raise return try while with yield').split(' '));
// длинные раньше коротких, иначе //= прочтётся как // и =
const SIGNS = ['**=', '//=', '>>=', '<<=', '...', '**', '//', '>>', '<<', '<=', '>=', '==', '!=', '->', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', ':=',
  '+', '-', '*', '/', '%', '&', '|', '^', '~', '<', '>', '(', ')', '[', ']', '{', '}', ',', ':', '.', ';', '=', '@'];
const PAIR: Record<string, string> = { ')': '(', ']': '[', '}': '{' };
const ESCAPES: Record<string, string> = { n: '\n', t: '\t', r: '\r', '\\': '\\', "'": "'", '"': '"', '0': '\0', '\n': '' };

/** Слово языка, если в имени просто опечатка: Def, whlie, retrun. */
export function meant(name: string): string | null {
  const letters = (s: string): string => [...s.toLowerCase()].sort().join('');
  return [...WORDS].find((w) => w.length > 1 && w !== name && letters(w) === letters(name)) ?? null;
}

export const syntax = (line: number, text: string): MethodError => new MethodError(line, 'SyntaxError: ' + text);

/** Разбить Python на слова. Отступы превращаются в indent и dedent, переносы внутри скобок пропадают. */
export function tokenize(source: string): Token[] {
  const src = source.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, ''), out: Token[] = [];
  const open: { sign: string; line: number }[] = [], indents = [''];
  let at = 0, line = 0, fresh = true;
  const push = (type: Token['type'], text = '', value = 0, on = line): void => { out.push({ type, text, value, line: on }); };

  while (at < src.length) {
    if (fresh) {
      const space = /^[ \t\f]*/.exec(src.slice(at))![0], next = src[at + space.length];
      at += space.length;
      if (next === '\n' || next === '#' || next === undefined) {
        // пустая строка или комментарий на отступы не влияют
        while (at < src.length && src[at] !== '\n') at++;
        if (at < src.length) at++;
        line++;
        continue;
      }
      fresh = false;
      indent(space);
    }
    const c = src[at];
    if (c === '\n') {
      if (!open.length) {
        push('newline');
        fresh = true;
      }
      at++;
      line++;
    } else if (c === ' ' || c === '\t' || c === '\f') at++;
    else if (c === '#') while (at < src.length && src[at] !== '\n') at++;
    else if (c === '\\') {
      if (src[at + 1] !== '\n') throw syntax(line, 'после \\ в строке ничего быть не должно');
      at += 2;
      line++;
    } else if (/^(?:[rRbBuUfF]{0,2})["']/.test(src.slice(at, at + 3))) text();
    else if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[at + 1] ?? ''))) number();
    else if (/[\p{L}_]/u.test(c)) {
      const name = /^[\p{L}\p{N}_]+/u.exec(src.slice(at))![0];
      push(WORDS.has(name) ? 'word' : 'name', name);
      at += name.length;
    } else sign();
  }
  if (open.length) throw syntax(open.at(-1)!.line, `скобка ${open.at(-1)!.sign} не закрыта`);
  if (out.length && out.at(-1)!.type !== 'newline') push('newline');
  const last = out.at(-1)?.line ?? 0;
  for (let i = indents.length; i > 1; i--) push('dedent', '', 0, last);
  push('end', '', 0, last);
  return out;

  function indent(space: string): void {
    const now = indents.at(-1)!;
    if (space === now) return;
    if (space.startsWith(now)) {
      indents.push(space);
      push('indent');
      return;
    }
    if (!now.startsWith(space)) throw syntax(line, 'в отступах вперемешку табы и пробелы');
    while (indents.length > 1 && indents.at(-1) !== space) {
      indents.pop();
      push('dedent');
    }
    if (indents.at(-1) !== space) throw syntax(line, 'отступ не совпадает ни с одной строкой выше');
  }

  function number(): void {
    const rest = src.slice(at), whole = /^0[xX][0-9a-fA-F_]+|^0[bB][01_]+|^0[oO][0-7_]+/.exec(rest);
    const found = whole ?? /^(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?(?:[eE][+-]?[0-9]+)?/.exec(rest)!;
    const raw = found[0], value = Number(raw.replace(/_/g, '')), real = !whole && /[.eE]/.test(raw);
    if (/[\p{L}_0-9]/u.test(src[at + raw.length] ?? '') || Number.isNaN(value)) throw syntax(line, `не понял число «${/^[\p{L}\p{N}_.]+/u.exec(rest)![0]}»`);
    if (!real && !Number.isSafeInteger(value)) throw syntax(line, 'слишком большое число');
    push(real ? 'real' : 'number', raw, value);
    at += raw.length;
  }

  function text(): void {
    const prefix = /^[a-zA-Z]*/.exec(src.slice(at))![0].toLowerCase(), from = line;
    at += prefix.length;
    const quote = src.startsWith(src[at].repeat(3), at) ? src[at].repeat(3) : src[at];
    let value = '';
    for (at += quote.length; !src.startsWith(quote, at);) {
      const c = src[at];
      if (c === undefined || (c === '\n' && quote.length === 1)) throw syntax(from, 'строка не закрыта кавычкой');
      if (c === '\\' && !prefix.includes('r')) {
        const next = src[at + 1] ?? '';
        value += ESCAPES[next] ?? c + next;
        if (next === '\n') line++;
        at += 2;
        continue;
      }
      if (c === '\n') line++;
      value += c;
      at++;
    }
    at += quote.length;
    push(prefix.includes('f') ? 'format' : 'text', value, 0, from);
  }

  function sign(): void {
    const two = src.slice(at, at + 2), c = src[at];
    if (two === '&&' || two === '||') throw syntax(line, `вместо ${two} в Python пишут ${two === '&&' ? 'and' : 'or'}`);
    const found = SIGNS.find((s) => src.startsWith(s, at));
    if (!found) throw syntax(line, c === '!' ? 'вместо ! в Python пишут not' : /[“”«»‘’]/.test(c) ? `кавычка ${c} не подходит, нужна " или '` : `лишний знак ${c}`);
    if ('([{'.includes(found)) open.push({ sign: found, line });
    else if (found in PAIR) {
      const last = open.pop();
      if (!last) throw syntax(line, `лишняя скобка ${found}`);
      if (last.sign !== PAIR[found]) throw syntax(line, `скобка ${last.sign} закрыта скобкой ${found}`);
    }
    push('op', found);
    at += found.length;
  }
}
