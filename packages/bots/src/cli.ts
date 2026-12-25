import { RULES, type Rules } from '@slice/core';

/** Разбирает --имя значение и --set правило=число. */
export function parseArgs(argv: string[], known: Record<string, number>): { options: Record<string, number>; rules: Partial<Rules> } {
  const options = { ...known };
  const rules: Record<string, number | boolean> = {};
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i].replace(/^--/, ''), value = argv[i + 1];
    if (value === undefined) throw new Error(`у ${argv[i]} нет значения`);
    if (name === 'set') {
      for (const part of value.split(',')) {
        const [key, raw] = part.split('=');
        if (!(key in RULES)) throw new Error(`нет такого правила: ${key}. Есть: ${Object.keys(RULES).join(', ')}`);
        rules[key] = typeof RULES[key as keyof Rules] === 'boolean' ? raw === 'true' : Number(raw);
        if (Number.isNaN(rules[key])) throw new Error(`не число: ${part}`);
      }
    } else if (name in known) options[name] = Number(value);
    else throw new Error(`не знаю ${argv[i]}. Есть: ${Object.keys(known).map((k) => '--' + k).join(', ')}, --set`);
  }
  return { options, rules: rules as Partial<Rules> };
}

export const percent = (x: number): string => (x * 100).toFixed(1).replace('.', ',') + '%';
/** Погрешность доли на уровне 95%. */
export const margin = (p: number, n: number): number => 1.96 * Math.sqrt((p * (1 - p)) / n);
