import type { KeeperName } from './keepers.ts';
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
  /** Рывком удирать от сильной головы, которая ползёт на тебя, если она ближе этого. */
  escape: number;
  /** Рывком догонять добычу, если до места встречи с ней меньше этого. */
  chase: number;
  /** Рывком бросаться к еде не мельче этого, больше 99 значит никогда. */
  treat: number;
  /** Что жать, когда рядом добыча, когда спокойно и когда опасно. */
  hunt: MethodName | null;
  calm: MethodName | null;
  flee: MethodName | null;
  /** Длиннее этого сбрасывать хвост. */
  maxLength: number;
  /** Сбрасывать хвост, если вся последняя четверть мельче этого. */
  dropBelow: number;
  /** Чем ставить щит, если он включён правилами. */
  keep: KeeperName;
}

/** Настроены через npm run tune под нынешние правила. Меняются правила, тактики надо настроить заново. */
export const TACTICS = {
  охотник: { food: 1, taste: 1.5, minFood: 30, bite: 2.5, from: 0.3, thrift: 0.85, duel: 1.75, fear: 248.9, care: 15.19, escape: 165.83, chase: 250, treat: 118.91, maxLength: 999, dropBelow: 24.15, hunt: 'insertion', calm: 'light', flee: 'quick', keep: 'lead' },
  сборщик: { food: 2, taste: 1.29, minFood: 14.49, bite: 0, from: 0.4, thrift: 0, duel: 0, fear: 269.4, care: 8.21, escape: 200, chase: 189.7, treat: 100, maxLength: 999, dropBelow: 28.3, hunt: 'insertion', calm: 'light', flee: 'reload', keep: 'near' },
  черепаха: { food: 2, taste: 1.16, minFood: 30, bite: 0.23, from: 0.65, thrift: 0.06, duel: 0, fear: 269.4, care: 8.21, escape: 200, chase: 250, treat: 100, maxLength: 999, dropBelow: 25.1, hunt: null, calm: 'light', flee: 'reload', keep: 'lead' },
  сортировщик: { food: 2, taste: 1.36, minFood: 14.49, bite: 0, from: 0.79, thrift: 0.06, duel: 0.41, fear: 269.4, care: 16.11, escape: 200, chase: 369.87, treat: 100, maxLength: 999, dropBelow: 37.12, hunt: 'insertion', calm: 'insertion', flee: 'insertion', keep: 'aim' },
  хвостоед: { food: 2, taste: 1.16, minFood: 30, bite: 2, from: 0.66, thrift: 0.06, duel: 0, fear: 269.4, care: 8.21, escape: 200, chase: 250, treat: 100, maxLength: 999, dropBelow: 25.1, hunt: null, calm: 'light', flee: 'reload', keep: 'near' },
  шустрый: { food: 1, taste: 1.46, minFood: 30, bite: 2.5, from: 0.3, thrift: 0.85, duel: 1.75, fear: 266.69, care: 15.19, escape: 165.83, chase: 250, treat: 103.57, maxLength: 999, dropBelow: 24.15, hunt: 'insertion', calm: 'light', flee: 'light', keep: 'aim' },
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
  охотник: { bite: [2.5, 4], food: [0, 1], duel: [1, 3], from: [0, 0.3], chase: [200, 600] },
  сборщик: { bite: [0, 0.3], duel: [0, 0], food: [2, 4] },
  черепаха: { minFood: [30, 60], bite: [0, 1] },
  сортировщик: { calm: ['insertion', 'quick'], hunt: ['insertion', 'quick'], flee: ['insertion', 'quick', null] },
  хвостоед: { from: [0.66, 0.9], bite: [2, 4] },
  шустрый: LIGHT,
};
export const TACTIC_NAMES = Object.keys(TACTICS) as TacticName[];
