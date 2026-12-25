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

/** Настроены через npm run tune под нынешние правила. Меняются правила, тактики надо настроить заново. */
export const TACTICS = {
  охотник: { food: 1, taste: 1.42, minFood: 13.65, bite: 2.5, from: 0.28, thrift: 0.92, duel: 1, fear: 364.19, care: 1.29, maxLength: 999, dropBelow: 13.29, hunt: 'insertion', calm: 'quick', flee: 'reload' },
  сборщик: { food: 2, taste: 1.42, minFood: 15.04, bite: 0.3, from: 0.54, thrift: 3.41, duel: 0, fear: 363.4, care: 2.22, maxLength: 999, dropBelow: 19.74, hunt: 'quick', calm: 'quick', flee: 'insertion' },
  черепаха: { food: 1, taste: 1.42, minFood: 30, bite: 1, from: 0.28, thrift: 0.92, duel: 1, fear: 364.19, care: 1.29, maxLength: 999, dropBelow: 13.29, hunt: 'insertion', calm: 'quick', flee: 'reload' },
  сортировщик: { food: 2, taste: 1.5, minFood: 30, bite: 0.18, from: 0, thrift: 0.92, duel: 0, fear: 280.48, care: 0, maxLength: 102.62, dropBelow: 0, hunt: 'insertion', calm: 'quick', flee: null },
  хвостоед: { food: 1, taste: 1.42, minFood: 13.65, bite: 2.5, from: 0.66, thrift: 0.92, duel: 1, fear: 364.19, care: 1.29, maxLength: 999, dropBelow: 13.29, hunt: 'insertion', calm: 'quick', flee: 'reload' },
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
