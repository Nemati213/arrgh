import { WorkingCopy } from './copy.ts';

/** Один оплаченный кусочек работы: [цена в тактах, номер строки, индексы, на которые смотрим...]. */
export type Op = readonly number[];

/** Ошибка в коде игрока. Строка считается с нуля, как в Op. */
export class MethodError extends Error {
  override name = 'MethodError';
  readonly line: number;

  constructor(line: number, message: string) {
    super(message);
    this.line = line;
  }
}

/**
 * Метод игрока: поток операций. Действие после операции происходит, только когда её цена оплачена.
 * Методы ниже написаны вручную, такой же поток из Python-текста выдаёт packages/lang.
 */
export interface Method {
  name: string;
  /** Тот же метод на Python, номера строк в Op относятся к нему. */
  code: string;
  run(a: WorkingCopy): Iterator<Op, void>;
}

/** Сколько тактов займёт метод на таком теле, если никто не помешает. Дольше max не считаем: метод может и не кончиться. */
export function ticksOf(method: Method, body: readonly number[], max = 100_000): number {
  const it = method.run(new WorkingCopy(body));
  let ticks = 0;
  try {
    for (let r = it.next(); !r.done && ticks < max; r = it.next()) ticks += Math.max(1, r.value[0]);
  } catch { /* упадёт с ошибкой, до неё столько и пройдёт */ }
  return Math.min(ticks, max);
}

export const reload: Method = {
  name: 'reload',
  code: `def reload(a):
    best = 0
    for i in range(1, len(a)):
        if a[i] > a[best]:
            best = i
    a[0], a[best] = a[best], a[0]`,
  *run(a) {
    yield [1, 1];
    let best = 0;
    yield [1, 2];
    for (let i = 1; i < a.length; i++) {
      yield [2, 2];
      yield [3, 3, i, best];
      if (a.get(i) > a.get(best)) {
        yield [1, 4];
        best = i;
      }
    }
    yield [6, 5, 0, best];
    a.swap(0, best);
  },
};

export const insertion: Method = {
  name: 'insertion',
  code: `def insertion(a):
    for i in range(1, len(a)):
        j = i
        while j > 0 and a[j - 1] < a[j]:
            a[j - 1], a[j] = a[j], a[j - 1]
            j -= 1`,
  *run(a) {
    yield [1, 1];
    for (let i = 1; i < a.length; i++) {
      yield [2, 1];
      yield [1, 2];
      let j = i;
      for (;;) {
        if (j <= 0) {
          yield [2, 3];
          break;
        }
        yield [6, 3, j - 1, j];
        if (a.get(j - 1) >= a.get(j)) break;
        yield [8, 4, j - 1, j];
        a.swap(j - 1, j);
        yield [2, 5];
        j--;
      }
    }
  },
};

export const reverse: Method = {
  name: 'reverse',
  code: `def reverse(a):
    i, j = 0, len(a) - 1
    while i < j:
        a[i], a[j] = a[j], a[i]
        i += 1
        j -= 1`,
  *run(a) {
    yield [4, 1];
    let i = 0, j = a.length - 1;
    for (;;) {
      yield [1, 2];
      if (i >= j) break;
      yield [6, 3, i, j];
      a.swap(i, j);
      yield [2, 4];
      i++;
      yield [2, 5];
      j--;
    }
  },
};

export const drop: Method = {
  name: 'drop',
  code: `def drop(a):
    for _ in range(len(a) // 4):
        a.pop()`,
  *run(a) {
    yield [2, 1];
    for (let k = a.length >> 2; k > 0; k--) {
      yield [2, 1];
      yield [1, 2, a.length - 1];
      a.pop();
    }
  },
};

/** Готовые методы новичка на кнопках 1–4. */
export const STARTER: readonly Method[] = [reload, insertion, reverse, drop];
