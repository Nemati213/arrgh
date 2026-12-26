import { MAX_CELL } from './rules.ts';

/**
 * Рабочая копия тела, с которой возится метод игрока.
 * Считает, чем её набор чисел отличается от набора клеток тела. Пока отличий нет, тело повторяет её порядок.
 */
export class WorkingCopy {
  values: number[] = [];
  /** Менялась ли копия с прошлой сверки. */
  dirty = false;
  /** Сколько клеток каждого числа есть на самом деле. */
  private have = new Int32Array(MAX_CELL + 1);
  /** На сколько каждого числа в копии больше, чем есть. */
  private delta = new Map<number, number>();
  private off = 0;
  /** Разрешены ли merge и split. */
  readonly canMerge: boolean;

  constructor(body: readonly number[], canMerge = false) {
    this.canMerge = canMerge;
    this.reset(body);
  }

  /** Заново списать тело, например после чужого укуса. */
  reset(body: readonly number[]): void {
    this.values = body.slice();
    this.have.fill(0);
    for (const v of body) this.have[v]++;
    this.delta.clear();
    this.off = 0;
    this.dirty = false;
  }

  get length(): number { return this.values.length; }
  get(i: number): number { return this.values[i]; }

  private count(v: number, by: number): void {
    const was = this.delta.get(v) ?? 0, now = was + by;
    if (now) this.delta.set(v, now); else this.delta.delete(v);
    if (!was && now) this.off++;
    if (was && !now) this.off--;
    this.dirty = true;
  }

  set(i: number, v: number): void {
    this.count(this.values[i], -1);
    this.values[i] = v;
    this.count(v, 1);
  }

  swap(i: number, j: number): void {
    const t = this.values[i];
    this.values[i] = this.values[j];
    this.values[j] = t;
    this.dirty = true;
  }

  append(v: number): void {
    this.values.push(v);
    this.count(v, 1);
  }

  pop(): number | undefined {
    const v = this.values.pop();
    if (v !== undefined) this.count(v, -1);
    return v;
  }

  private real(v: number, times: number): boolean {
    return Number.isInteger(v) && v >= 1 && v <= MAX_CELL && this.have[v] >= times;
  }

  /** Склеить клетку i со следующей. Нельзя больше 99 и нельзя клеить числа, которых в теле нет. */
  merge(i: number): boolean {
    const x = this.values[i], y = this.values[i + 1];
    if (!this.canMerge || y === undefined || x + y > MAX_CELL) return false;
    if (!this.real(x, x === y ? 2 : 1) || !this.real(y, 1)) return false;
    this.have[x]--;
    this.have[y]--;
    this.have[x + y]++;
    this.values.splice(i, 2, x + y);
    this.dirty = true;
    return true;
  }

  /** Разделить клетку i пополам, крупная половина впереди. */
  split(i: number): boolean {
    const x = this.values[i];
    if (!this.canMerge || !this.real(x, 1) || x < 2) return false;
    const small = x >> 1;
    this.have[x]--;
    this.have[small]++;
    this.have[x - small]++;
    this.values.splice(i, 1, x - small, small);
    this.dirty = true;
    return true;
  }

  /** В копии ровно те же числа, что в теле. */
  get matches(): boolean { return this.off === 0; }

  /** В копии есть числа, которых в теле нет. */
  get hasExtra(): boolean {
    for (const d of this.delta.values()) if (d > 0) return true;
    return false;
  }

  /** Числа, которые в теле есть, а из копии пропали. */
  missing(): number[] {
    const out: number[] = [];
    for (const [v, d] of this.delta) for (let k = d; k < 0; k++) out.push(v);
    return out;
  }
}
