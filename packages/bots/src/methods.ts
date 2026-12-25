import { drop, insertion, reload, reverse, type Method } from '@slice/core';

// Методы, которых нет у новичка, но которые игрок напишет сам. Цены по тем же правилам.

const light: Method = {
  name: 'light',
  code: `def light(a):
    best = 0
    for i in range(1, len(a)):
        if a[i] < a[best]:
            best = i
    a[0], a[best] = a[best], a[0]`,
  *run(a) {
    yield [1, 1];
    let best = 0;
    yield [1, 2];
    for (let i = 1; i < a.length; i++) {
      yield [2, 2];
      yield [3, 3, i, best];
      if (a.get(i) < a.get(best)) {
        yield [1, 4];
        best = i;
      }
    }
    yield [6, 5, 0, best];
    a.swap(0, best);
  },
};

const guard: Method = {
  name: 'guard',
  code: `def guard(a):
    best = 0
    for i in range(1, len(a)):
        if a[i] > a[best]:
            best = i
    a[-1], a[best] = a[best], a[-1]`,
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
    yield [6, 5, a.length - 1, best];
    a.swap(a.length - 1, best);
  },
};

const quick: Method = {
  name: 'quick',
  code: `def quick(a):
    part(a, 0, len(a) - 1)

def part(a, lo, hi):
    if lo >= hi:
        return
    pivot = a[hi]
    i = lo
    for j in range(lo, hi):
        if a[j] > pivot:
            a[i], a[j] = a[j], a[i]
            i += 1
    a[i], a[hi] = a[hi], a[i]
    part(a, lo, i - 1)
    part(a, i + 1, hi)`,
  *run(a) {
    yield [3, 1];
    const todo: [number, number][] = [[0, a.length - 1]];
    while (todo.length) {
      const [lo, hi] = todo.pop()!;
      yield [1, 4];
      if (lo >= hi) continue;
      yield [2, 6, hi];
      const pivot = a.get(hi);
      yield [1, 7];
      let i = lo;
      for (let j = lo; j < hi; j++) {
        yield [2, 8];
        yield [2, 9, j, hi];
        if (a.get(j) > pivot) {
          yield [6, 10, i, j];
          a.swap(i, j);
          yield [2, 11];
          i++;
        }
      }
      yield [6, 12, i, hi];
      a.swap(i, hi);
      yield [2, 13];
      yield [2, 14];
      todo.push([i + 1, hi], [lo, i - 1]);
    }
  },
};

const compact: Method = {
  name: 'compact',
  code: `def compact(a):
    i = 0
    while i < len(a) - 1:
        if a[i] + a[i + 1] <= 99:
            a.merge(i)
        else:
            i += 1`,
  *run(a) {
    yield [1, 1];
    let i = 0;
    for (;;) {
      yield [3, 2];
      if (i >= a.length - 1) break;
      yield [5, 3, i, i + 1];
      if (a.get(i) + a.get(i + 1) <= 99) {
        // два чтения, сложение, запись и сдвиг всего, что правее
        yield [5 + 3 * Math.max(0, a.length - i - 2), 4, i, i + 1];
        if (a.merge(i)) continue;
      }
      yield [2, 6];
      i++;
    }
  },
};

export const LIBRARY = { reload, insertion, reverse, drop, light, guard, quick, compact } satisfies Record<string, Method>;
export type MethodName = keyof typeof LIBRARY;

/** Есть ли смысл запускать метод на таком теле. */
export function useful(name: MethodName, body: readonly number[]): boolean {
  const n = body.length;
  if (n < 2) return false;
  const head = body[0], last = body[n - 1];
  switch (name) {
    case 'reload': return head < 0.6 * Math.max(...body);
    case 'light': return head > 12 && head > 2 * Math.min(...body);
    case 'guard': return last < 0.5 * Math.max(...body);
    case 'reverse': return last < 0.5 * head;
    case 'drop': return n >= 8;
    case 'insertion':
    case 'quick':
      for (let i = 1; i < n; i++) if (body[i - 1] < body[i]) return true;
      return false;
    case 'compact': {
      let pairs = 0;
      for (let i = 1; i < n; i++) if (body[i - 1] + body[i] <= 99) pairs++;
      return pairs > 1;
    }
  }
}
