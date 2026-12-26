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
  охотник: { food: 1, taste: 1.5, minFood: 2.45, bite: 2.5, from: 0.3, thrift: 0.06, duel: 1, fear: 269.4, care: 8.21, maxLength: 999, dropBelow: 25.1, hunt: 'reverse', calm: 'light', flee: 'reload' },
  сборщик: { food: 2, taste: 1.5, minFood: 2.45, bite: 0.23, from: 0.39, thrift: 0.06, duel: 0, fear: 269.4, care: 8.21, maxLength: 999, dropBelow: 25.1, hunt: 'reverse', calm: 'light', flee: 'reload' },
  черепаха: { food: 2, taste: 1.42, minFood: 30, bite: 1, from: 0.78, thrift: 0.92, duel: 0, fear: 248.9, care: 2.62, maxLength: 999, dropBelow: 14.06, hunt: 'insertion', calm: 'light', flee: 'quick' },
  сортировщик: { food: 2.54, taste: 1.06, minFood: 30, bite: 1.32, from: 0.78, thrift: 0.18, duel: 0, fear: 248.9, care: 1.49, maxLength: 999, dropBelow: 14.06, hunt: 'insertion', calm: 'insertion', flee: 'quick' },
  хвостоед: { food: 2, taste: 1.42, minFood: 30, bite: 2, from: 0.78, thrift: 0.92, duel: 0, fear: 248.9, care: 2.62, maxLength: 999, dropBelow: 14.06, hunt: 'insertion', calm: 'light', flee: 'quick' },
  шустрый: { food: 1.31, taste: 1.5, minFood: 2.05, bite: 0.23, from: 0.1, thrift: 0.06, duel: 0, fear: 325.97, care: 8.87, maxLength: 999, dropBelow: 25.1, hunt: 'reverse', calm: 'light', flee: null },
} satisfies Record<string, Tactic>;
export type TacticName = keyof typeof TACTICS;

/**
 * Характер тактики: что при настройке менять нельзя, иначе охотник превратится в сборщика.
 * У чисел это границы, у методов список разрешённых.
 */
export type Character = { [K in keyof Tactic]?: Tactic[K] extends number ? [number, number] : (MethodName | null)[] };
/** Мелкое вперёд: ползает и собирает с самой мелкой клеткой в голове, крупную достаёт только для охоты. */
export const LIGHT: Character = { calm: ['light'], flee: ['light', null] };
export const CHARACTER: Record<TacticName, Character> = {
  охотник: { bite: [2.5, 4], food: [0, 1], duel: [1, 3], from: [0, 0.3] },
  сборщик: { bite: [0, 0.3], duel: [0, 0], food: [2, 4] },
  черепаха: { minFood: [30, 60], bite: [0, 1] },
  сортировщик: { calm: ['insertion', 'quick'], hunt: ['insertion', 'quick'], flee: ['insertion', 'quick', null] },
  хвостоед: { from: [0.66, 0.9], bite: [2, 4] },
  шустрый: LIGHT,
};
export const TACTIC_NAMES = Object.keys(TACTICS) as TacticName[];
