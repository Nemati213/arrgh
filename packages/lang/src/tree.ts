/**
 * Общее дерево операций. В него переводится код с любого языка, а исполняет и считает такты один интерпретатор,
 * поэтому цена не зависит от языка. Строки считаются с нуля.
 */
export type BinaryOp = '+' | '-' | '*' | '/' | '//' | '%' | '**' | '&' | '|' | '^' | '<<' | '>>';
export type CompareOp = '<' | '>' | '<=' | '>=' | '==' | '!=' | 'is' | 'is not' | 'in' | 'not in';
export type UnaryOp = '-' | '+' | '~' | 'not';

export type Expr = { line: number } & (
  | { kind: 'number'; value: number }
  /** Дробное число: 2.0 это не то же, что 2, индексом быть не может. */
  | { kind: 'real'; value: number }
  | { kind: 'text'; value: string }
  | { kind: 'bool'; value: boolean }
  | { kind: 'none' }
  | { kind: 'name'; name: string }
  | { kind: 'list' | 'tuple'; items: Expr[] }
  | { kind: 'unary'; op: UnaryOp; value: Expr }
  | { kind: 'binary'; op: BinaryOp; left: Expr; right: Expr }
  /** Цепочка: a < b <= c. */
  | { kind: 'compare'; first: Expr; rest: { op: CompareOp; value: Expr }[] }
  | { kind: 'logic'; op: 'and' | 'or'; left: Expr; right: Expr }
  | { kind: 'choice'; test: Expr; yes: Expr; no: Expr }
  | { kind: 'index'; of: Expr; at: Expr }
  | { kind: 'slice'; of: Expr; from: Expr | null; to: Expr | null; step: Expr | null }
  | { kind: 'call'; fn: Expr; args: Expr[]; named: Named[] }
  | { kind: 'method'; of: Expr; name: string; args: Expr[]; named: Named[] }
  /** Чего в игре нет. Ошибкой это станет, только если до этого места может дойти дело. */
  | { kind: 'absent'; text: string }
  /** [item for target in from if test] */
  | { kind: 'gather'; item: Expr; loops: { target: Expr; from: Expr; tests: Expr[] }[] }
);
export interface Named { name: string; value: Expr }

/** Слева от присваивания стоят только name, index, slice, list и tuple, за этим следит разбор языка. */
export type Stmt = { line: number } & (
  | { kind: 'expr'; value: Expr }
  | { kind: 'assign'; targets: Expr[]; value: Expr }
  | { kind: 'update'; op: BinaryOp; target: Expr; value: Expr }
  | { kind: 'if'; test: Expr; yes: Stmt[]; no: Stmt[] }
  /** no выполняется, если цикл кончился сам, без break. */
  | { kind: 'while'; test: Expr; body: Stmt[]; no: Stmt[] }
  | { kind: 'for'; target: Expr; from: Expr; body: Stmt[]; no: Stmt[] }
  | { kind: 'break' | 'continue' | 'pass' }
  | { kind: 'return'; value: Expr | null }
  | { kind: 'def'; name: string; params: { name: string; value: Expr | null }[]; body: Stmt[] }
  | { kind: 'try'; body: Stmt[]; catches: Catch[]; no: Stmt[]; last: Stmt[] }
  | { kind: 'raise'; value: Expr | null }
  | { kind: 'delete'; targets: Expr[] }
  | { kind: 'scope'; word: 'global' | 'nonlocal'; names: string[] }
  | { kind: 'assert'; test: Expr; text: Expr | null }
  | { kind: 'absent'; text: string }
);
export interface Catch { line: number; types: Expr | null; name: string | null; body: Stmt[] }
