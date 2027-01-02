import { describe, expect, it } from 'vitest';
import { DT, RULES, TOUCH, angleDiff, insertion, radius, speedOf, sumOf, type Foe, type Keeper, type Op, type Rules, type Snake, type World } from '../src/index.ts';
import { flank, foodValues, present, put, quiet, steps, until } from './helpers.ts';

const SHIELD = { shield: 5 };
const BODY = [50, ...Array<number>(15).fill(20)];

/** Код щита, который думает столько тактов и посылает щит в эту клетку. */
const keeper = (at: number | null, ticks = 0, seen: Foe[][] = []): Keeper => ({
  name: 'проба', code: '',
  *run(_, foes): Generator<Op, number | null> {
    seen.push([...foes]);
    for (let k = 0; k < ticks; k++) yield [1, 0];
    return at;
  },
});
/** Щит уже стоит серединой в клетке at. */
function stand(w: World, s: Snake, at: number): void {
  w.arm(s, keeper(at));
  s.shieldAt = s.shieldTo = at;
}
/** Удар ровно в клетку at, щит жертвы стоит в клетке shieldAt. */
function strike(head: number[], at: number, shieldAt: number, rules: Partial<Rules> = SHIELD, body = BODY): ReturnType<typeof flank> & { before: number; events: string[] } {
  const f = flank(head, body, at, rules), before = present(f.w), events: string[] = [];
  stand(f.w, f.b, shieldAt);
  until(f.w, () => {
    for (const e of f.w.takeEvents()) events.push(e.type);
    return events.length > 0;
  }, 10);
  return { ...f, before, events };
}

describe('удар в щит', () => {
  it('тело цело, на поле ничего не падает, а голова нападающего потрачена', () => {
    const { w, a, b, before, events } = strike([45, 1], 6, 8);
    expect(events).toEqual(['block']);
    expect(b.body).toEqual(BODY);
    expect(a.body).toEqual([25, 1]);
    expect(w.food).toEqual([]);
    expect(present(w)).toBe(before - 20);
    expect(w.came - w.burned).toBe(present(w));
  });

  it('закрыты ровно пять клеток, соседняя уже нет', () => {
    for (const [shieldAt, type] of [[4, 'block'], [3, 'bite'], [8, 'block'], [9, 'bite']] as const) {
      expect(strike([45, 1], 6, shieldAt).events, String(shieldAt)).toEqual([type]);
    }
  });

  it('равная клетка сжигает голову нападающего, мелкая голова об щит гибнет', () => {
    const even = strike([20, 7, 1], 6, 6), small = strike([10, 1], 6, 6);
    expect([even.events, even.a.body, even.b.body]).toEqual([['block'], [7, 1], BODY]);
    expect([small.events, small.a.alive, small.b.body]).toEqual([['death'], false, BODY]);
  });

  it('метод жертвы работает дальше', () => {
    const { w, a, b } = flank([45, 1], BODY, 6, SHIELD);
    stand(w, b, 6);
    w.press(b, insertion);
    const { run } = b;
    until(w, () => a.body[0] === 25, 10);
    expect(w.takeEvents().map((e) => e.type)).toEqual(['block']);
    expect(b.run).toBe(run);
  });
});

describe('удар мимо щита', () => {
  it('режет хвост, как сейчас, а выбитая клетка прилипает к напавшему', () => {
    const { w, a, b, before, events } = strike([45, 1], 10, 3);
    expect(events).toEqual(['bite']);
    expect(b.body).toEqual(BODY.slice(0, 10));
    expect(a.body).toEqual([25, 1, 20]);
    expect(foodValues(w)).toEqual(Array(5).fill(20));
    expect(present(w)).toBe(before - 20);
  });

  it('под методом добыча ждёт его конца', () => {
    const { w, a, b } = flank([45, 1, 2, 3, 4, 5, 6, 7], BODY, 10, SHIELD);
    stand(w, b, 3);
    w.press(a, insertion);
    until(w, () => a.pending.length > 0, 10);
    expect(a.pending).toEqual([20]);
    until(w, () => !a.run, 300);
    expect(a.body.slice(0, 9)).toEqual([25, 7, 6, 5, 4, 3, 2, 1, 20]); // дальше то, что голова подобрала
  });

  it('двое выбили одну клетку разом: она сгорает, и порядок змей не важен', () => {
    for (const order of [1, -1]) {
      const w = quiet(SHIELD), b = put(w, 0, 0, 0, BODY), x = b.px[10] + speedOf(50, w.rules) * DT, y = (radius(45) + radius(20)) * TOUCH + 2;
      const [p, q] = [order, -order].map((side) => put(w, x, side * y, -side * Math.PI / 2, [45, 1]));
      stand(w, b, 3);
      until(w, () => b.body.length < BODY.length, 10);
      expect([b.body.length, p.body, q.body]).toEqual([10, [25, 1], [25, 1]]);
      expect(w.came - w.burned).toBe(present(w));
    }
  });
});

describe('щит выключен', () => {
  it('сам по себе в правилах его нет, и код щита ничего не меняет', () => {
    expect(RULES.shield).toBe(0);
    const { w, a, b, before, events } = strike([45, 1], 6, 6, {});
    expect(events).toEqual(['bite']);
    expect([b.body.length, a.body]).toEqual([6, [25, 1]]); // без добычи
    expect(present(w)).toBe(before - 40);
    expect([b.pass, b.lastPass]).toEqual([null, null]);
  });

  it('змея без кода щита открыта вся', () => {
    const w = quiet(SHIELD), s = put(w, 0, 0, 0, BODY);
    expect(BODY.some((_, i) => w.covered(s, i))).toBe(false);
  });
});

describe('щит на теле', () => {
  const at = (shieldAt: number, rules: Partial<Rules> = SHIELD): number[] => {
    const w = quiet(rules), s = put(w, 0, 0, 0, BODY);
    stand(w, s, shieldAt);
    return BODY.map((_, i) => i).filter((i) => w.covered(s, i));
  };

  it('голову не закрывает, а посреди тела держит всегда столько клеток, сколько в правилах', () => {
    expect(at(1)).toEqual([1, 2, 3]);
    expect(at(8)).toEqual([6, 7, 8, 9, 10]);
    expect(at(15)).toEqual([13, 14, 15]);
    for (const shield of [1, 2, 4, 5]) for (let x = 7; x < 8; x += 0.1) expect(at(x, { shield }).length).toBe(shield);
  });

  it('едет, а не прыгает: пять клеток в секунду', () => {
    const w = quiet(SHIELD), s = put(w, 0, 0, 0, BODY);
    put(w, s.px[5], 200, 0, [45, 1]);
    w.arm(s, keeper(11));
    steps(w, 31); // первый шаг уходит на то, чтобы решить
    expect(s.shieldAt).toBeCloseTo(1 + 5 * 31 * DT);
    steps(w, 60);
    expect(s.shieldAt).toBe(11);
  });

  it('за хвост и на голову не заезжает, а null оставляет его на месте', () => {
    for (const [to, want] of [[99, 15], [-7, 1], [null, 4]] as const) {
      const w = quiet({ ...SHIELD, slide: 300 }), s = put(w, 0, 0, 0, BODY);
      put(w, s.px[5], 200, 0, [45, 1]);
      w.arm(s, keeper(to));
      s.shieldAt = s.shieldTo = 4;
      steps(w, 30);
      expect(s.shieldAt).toBe(want);
    }
  });

  it('откусили хвост вместе с местом, где был щит, и он на последней клетке', () => {
    const { w, b } = strike([45, 1], 6, 14);
    w.step();
    expect(b.body.length).toBe(6);
    expect(b.shieldAt).toBe(5);
  });
});

describe('код щита', () => {
  it('спит, пока рядом никого, а потом платит те же 150 тактов в секунду', () => {
    const seen: Foe[][] = [], w = quiet(SHIELD), s = put(w, 0, 0, 0, BODY), e = put(w, s.px[5], 900, 0, [45, 1]);
    w.arm(s, keeper(3, 14, seen));
    steps(w, 30);
    expect([seen.length, s.pass]).toEqual([0, null]);
    w.place(e, s.px[5], 200, 0, [45, 1]);
    steps(w, 30);
    // проход стоит 14 тактов и ещё один за взгляд на поле
    expect(s.lastPass).toEqual({ ticks: 15, error: null });
    expect(seen.length).toBe(150 / 15);
  });

  it('делит процессор с кнопкой пополам', () => {
    const w = quiet(SHIELD), s = put(w, 0, 0, 0, Array.from({ length: 40 }, (_, i) => i + 1)), seen: Foe[][] = [];
    put(w, s.px[5], 200, 0, [45, 1]);
    w.arm(s, keeper(3, 14, seen));
    w.press(s, insertion);
    steps(w, 30);
    expect(s.run!.ticks).toBeGreaterThan(65); // остаток ждёт следующей дорогой операции
    expect(s.run!.ticks).toBeLessThanOrEqual(75);
    expect(seen.length).toBe(75 / 15);
  });

  it('видит число головы, ближайшую клетку, клетку по курсу и расстояние, в том числе через шов', () => {
    for (const y of [0, 5]) {
      const w = quiet(SHIELD), s = put(w, 400, y, 0, BODY), gone = put(w, s.px[6], y - 150, Math.PI / 2, [45, 1]);
      const [foe, ...rest] = w.foesOf(s), touch = (radius(45) + radius(20)) * TOUCH;
      expect(rest).toEqual([]);
      expect(foe).toEqual([45, 6, 6, Math.round(150 - touch)]);
      gone.dir = -Math.PI / 2;
      expect(w.foesOf(s)[0][2]).toBe(-1); // уползает
      gone.alive = false;
      expect(w.foesOf(s)).toEqual([]);
      expect(Math.abs(angleDiff(gone.dir, -Math.PI / 2))).toBeLessThan(1e-9);
    }
  });

  it('ошибка игру не роняет: щит стоит, где стоял, а следующий проход может и удаться', () => {
    const w = quiet(SHIELD), s = put(w, 0, 0, 0, BODY);
    put(w, s.px[5], 200, 0, [45, 1]);
    let broken = true;
    w.arm(s, { name: 'проба', code: '', *run(): Generator<Op, number> {
      yield [1, 0];
      if (broken) throw new Error('упал');
      return 9;
    } });
    s.shieldAt = s.shieldTo = 4;
    steps(w, 10);
    expect([s.shieldAt, s.lastPass!.error!.message]).toEqual([4, 'упал']);
    broken = false;
    steps(w, 60);
    expect([s.shieldAt, s.lastPass!.error]).toEqual([9, null]);
  });

  it('вечный цикл только тратит такты, а новый код его сразу сменяет', () => {
    const w = quiet(SHIELD), s = put(w, 0, 0, 0, BODY);
    put(w, s.px[5], 200, 0, [45, 1]);
    w.arm(s, keeper(9, Infinity));
    steps(w, 60);
    expect([s.shieldAt, s.pass!.ticks]).toEqual([1, 300]);
    w.arm(s, keeper(3));
    steps(w, 30);
    expect(s.shieldAt).toBe(3);
  });

  it('новая жизнь начинается со щитом у головы', () => {
    const w = quiet(SHIELD), s = put(w, 0, 0, 0, BODY);
    stand(w, s, 9);
    w.spawn(s);
    expect([s.shieldAt, s.shieldTo, s.pass, s.lastPass]).toEqual([1, 1, null, null]);
    expect(sumOf(s.body)).toBe(RULES.startSum);
  });
});
