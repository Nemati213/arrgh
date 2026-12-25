import type { MethodName } from './methods.ts';

/**
 * Тактика это набор чисел и методов, а рулит всеми один и тот же мозг.
 * Поэтому взломщик может перебирать тактики так же, как их задаём мы.
 */
export interface Tactic {
  /** Тяга к еде. */
  food: number;
  /** 0: брать ближайшую, 1: бежать за крупной. */
  taste: number;
  /** Мельче этого к еде не сворачивать. */
  minFood: number;
  /** Тяга к укусам. */
  bite: number;
  /** Кусать только дальше этой доли чужого тела. */
  from: number;
  /** Насколько жалко тратить голову на укус. */
  thrift: number;
  /** Тяга идти лоб в лоб на слабых. */
  duel: number;
  /** На каком расстоянии удирать от головы, которая сильнее. */
  fear: number;
  /** С каким запасом обходить опасные клетки. */
  care: number;
  /** Что жать, когда рядом добыча, когда спокойно и когда опасно. */
  hunt: MethodName | null;
  calm: MethodName | null;
  flee: MethodName | null;
  /** Длиннее этого сбрасывать хвост. */
  maxLength: number;
  /** Сбрасывать хвост, если вся последняя четверть мельче этого. */
  dropBelow: number;
}

const BASE: Tactic = {
  food: 1, taste: 0.5, minFood: 0, bite: 1, from: 0, thrift: 1, duel: 0.5, fear: 170, care: 8,
  hunt: null, calm: null, flee: null, maxLength: 999, dropBelow: 0,
};

export const TACTICS = {
  охотник: { ...BASE, food: 0.8, bite: 3, duel: 2, fear: 120, hunt: 'reload', calm: 'reload', flee: 'reload' },
  сборщик: { ...BASE, food: 3, bite: 0.2, duel: 0, fear: 260, care: 14, calm: 'light', flee: 'light' },
  черепаха: { ...BASE, food: 2, taste: 1, minFood: 35, bite: 0.6, fear: 110, calm: 'insertion', dropBelow: 20 },
  сортировщик: { ...BASE, food: 2, bite: 1.5, calm: 'insertion', hunt: 'insertion' },
  хвостоед: { ...BASE, food: 1.2, bite: 2.5, from: 0.66, calm: 'reload', hunt: 'reload' },
} satisfies Record<string, Tactic>;
export type TacticName = keyof typeof TACTICS;

/**
 * Характер тактики: что при настройке менять нельзя, иначе охотник превратится в сборщика.
 * У чисел это границы, у методов список разрешённых.
 */
export const CHARACTER: Record<TacticName, { [K in keyof Tactic]?: Tactic[K] extends number ? [number, number] : (MethodName | null)[] }> = {
  охотник: { bite: [2.5, 4], food: [0, 1], duel: [1, 3], from: [0, 0.3] },
  сборщик: { bite: [0, 0.3], duel: [0, 0], food: [2, 4] },
  черепаха: { minFood: [30, 60], bite: [0, 1] },
  сортировщик: { calm: ['insertion', 'quick'], hunt: ['insertion', 'quick'], flee: ['insertion', 'quick', null] },
  хвостоед: { from: [0.66, 0.9], bite: [2, 4] },
};
export const TACTIC_NAMES = Object.keys(TACTICS) as TacticName[];
