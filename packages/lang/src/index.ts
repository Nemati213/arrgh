import { MethodError, WorkingCopy, type Keeper, type Method, type Op } from '@slice/core';
import { compile, type Program } from './compile.ts';
import { Machine } from './machine.ts';
import { parsePython } from './python/parse.ts';
import { List, Tuple, typeName } from './values.ts';

export type { Expr, Stmt } from './tree.ts';

/**
 * Метод из Python-текста. Если текст не разобрать, вылетает MethodError со строкой, считая с нуля.
 * say получает то, что код печатает через print.
 */
export function python(code: string, say?: (text: string) => void): Method {
  const program = build(code, false);
  return { name: program.entry, code, run: (a) => new Machine(program, a, say) };
}

/** Код щита: def keep(a, foes), где у каждой чужой головы из foes четыре числа, см. Foe. Возвращает номер клетки или ничего. */
export function keeper(code: string, say?: (text: string) => void): Keeper {
  const program = build(code, true);
  return {
    name: program.entry, code,
    run(body, foes) {
      const m = new Machine(program, new WorkingCopy(body), say, new List(foes.map((f) => new Tuple([...f]))));
      let line = 0;
      return {
        next(): IteratorResult<Op, number | null> {
          const r = m.next(), { result } = m;
          if (!r.done) {
            line = r.value[1];
            return r;
          }
          if (result === null || (typeof result === 'number' && Number.isFinite(result))) return { done: true, value: result };
          throw new MethodError(line, `TypeError: щит ждёт номер клетки, а ${program.entry} вернула ${typeName(result)}`);
        },
      };
    },
  };
}

function build(code: string, keeper: boolean): Program {
  try {
    return compile(parsePython(code), keeper);
  } catch (e) {
    // слишком хитро вложенный текст переполняет стек самого разбора
    if (e instanceof RangeError) throw new MethodError(0, 'SyntaxError: код слишком сложный');
    throw e;
  }
}
