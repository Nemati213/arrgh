import { makeRng, ticksOf, type Method, type Snake, type Task, type World } from '@slice/core';
import { python } from '@slice/lang';

// Чем боты отвечают на события. Это обычный Python, какой напишет и игрок, поэтому заодно видно, что каждое событие решается.

/** Быстрая сортировка по возрастанию. key: что сравнивать у клетки. */
const quick = (key: (cell: string) => string): string => `def part(a, lo, hi):
    if lo >= hi:
        return
    pivot = ${key('a[hi]')}
    i = lo
    for j in range(lo, hi):
        if ${key('a[j]')} < pivot:
            a[i], a[j] = a[j], a[i]
            i += 1
    a[i], a[hi] = a[hi], a[i]
    part(a, lo, i - 1)
    part(a, i + 1, hi)`;
/** То же вставками: на длинной змее не успеть. */
const slow = (key: (cell: string) => string): string => `def part(a, lo, hi):
    for i in range(lo + 1, hi + 1):
        j = i
        while j > lo and ${key('a[j - 1]')} > ${key('a[j]')}:
            a[j - 1], a[j] = a[j], a[j - 1]
            j -= 1`;
const sortAll = 'def solve(a):\n    part(a, 0, len(a) - 1)';
const front = (test: string): string => `def solve(a):
    k = 0
    for i in range(len(a)):
        if ${test}:
            a[k], a[i] = a[i], a[k]
            k += 1`;

/** Решение события. good: умелое, а не первое, что пришло в голову. */
export function solutionCode({ id, k }: Task, good = true): string {
  const sort = good ? quick : slow;
  switch (id) {
    case 'up': return `${sortAll}\n\n${sort((c) => c)}`;
    case 'mod': return `${sortAll}\n\n${sort((c) => `${c} % ${k}`)}`;
    case 'hill': return `${sortAll}
    i = len(a) // 2
    j = len(a) - 1
    while i < j:
        a[i], a[j] = a[j], a[i]
        i += 1
        j -= 1

${sort((c) => c)}`;
    case 'parity': return front(`a[i] % 2 == ${k}`);
    case 'primes': return `${front('prime(a[i])')}

def prime(v):
    d = 2
    while d * d <= v:
        if v % d == 0:
            return False
        d += 1
    return v > 1`;
    case 'big': return `def solve(a):\n    return [x for x in a if x >= ${k}]`;
    case 'unique': return `def solve(a):
    out = []
    for x in a:
        if x not in out:
            out.append(x)
    return out`;
    case 'saw': return `def solve(a):
    for i in range(len(a) - 1):
        if i % 2 == 0 and a[i] < a[i + 1] or i % 2 == 1 and a[i] > a[i + 1]:
            a[i], a[i + 1] = a[i + 1], a[i]`;
    // самое крупное, что ещё влезает в кусок
    case 'packs': return `def solve(a):
    k = 0
    while k < len(a):
        need = ${k}
        while need > 0:
            best = -1
            for i in range(k, len(a)):
                if a[i] <= need and (best < 0 or a[i] > a[best]):
                    best = i
            if best < 0:
                return
            a[k], a[best] = a[best], a[k]
            need -= a[k]
            k += 1`;
  }
}

const ready = new Map<string, Method>();
export function solution(task: Task, good = true): Method {
  const code = solutionCode(task, good);
  let method = ready.get(code);
  if (!method) ready.set(code, method = python(code));
  return method;
}

/** Каждый пятый бот событие прозевал, ещё трое из десяти пишут как попало и цену не считают. */
const ASLEEP = 0.2, CLUMSY = 0.5;
/** Какой длины была змея, когда умелый бот понял, что не успевает, а сбросить хвост нечем. */
const gaveUp = new WeakMap<Snake, { task: Task; length: number }>();

/**
 * Что боту жать ради события: номер кнопки, 0, если жать нечего, и null, если событие ему сейчас не указ.
 * Берётся он за дело в последние секунды: раньше нельзя, время мог съесть игрок, пока писал код.
 */
export function trialButton(world: World, s: Snake): number | null {
  const { task, n, left } = world.trial;
  if (!task || !world.lastCall) return null;
  const luck = makeRng(s.id * 7919 + n * 104729)();
  if (luck < ASLEEP) return null;
  const doing = s.run?.method.name;
  if (doing === 'solve' || doing === 'drop' || task.score(s.body) >= task.pass) return 0;
  if (luck < CLUMSY) return press(s, solution(task, false));

  const known = gaveUp.get(s);
  if (known?.task === task && s.body.length >= known.length) return 0;
  // умелый берёт решение подешевле: почти готовую змею вставками поправить быстрее
  const time = Math.floor(left * world.rules.cpu), costs = [true, false].map((good) => ticksOf(solution(task, good), s.body, time));
  if (Math.min(...costs) < time) return press(s, solution(task, costs[0] <= costs[1]));
  // не успевает: короче змея, дешевле порядок
  const drop = s.buttons.findIndex((m) => m.name === 'drop');
  if (drop >= 0 && s.body.length > 8) return drop + 1;
  gaveUp.set(s, { task, length: s.body.length });
  return 0;
}

/** Решение ложится на кнопку вместо прошлого. */
function press(s: Snake, method: Method): number {
  let at = s.buttons.indexOf(method);
  if (at < 0) {
    s.buttons = [...s.buttons.filter((m) => m.name !== 'solve'), method];
    at = s.buttons.length - 1;
  }
  return at + 1;
}
