import { MethodError, type Method } from '@slice/core';
import { compile, type Program } from './compile.ts';
import { Machine } from './machine.ts';
import { parsePython } from './python/parse.ts';

export type { Expr, Stmt } from './tree.ts';

/**
 * Метод из Python-текста. Если текст не разобрать, вылетает MethodError со строкой, считая с нуля.
 * say получает то, что код печатает через print.
 */
export function python(code: string, say?: (text: string) => void): Method {
  let program: Program;
  try {
    program = compile(parsePython(code));
  } catch (e) {
    // слишком хитро вложенный текст переполняет стек самого разбора
    if (e instanceof RangeError) throw new MethodError(0, 'SyntaxError: код слишком сложный');
    throw e;
  }
  return { name: program.entry, code, run: (a) => new Machine(program, a, say) };
}
