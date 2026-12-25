import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { runMatch, type MatchResult, type MatchSetup } from './match.ts';

/** Гоняет бои на всех ядрах, кроме нескольких, чтобы компьютером можно было пользоваться. */
export class Pool {
  private workers: Worker[] = [];

  constructor(size = Math.max(1, availableParallelism() - 4)) {
    for (let i = 0; i < size; i++) this.workers.push(new Worker(new URL(import.meta.url)));
  }

  /** Результаты в том же порядке, что и бои. */
  run(setups: MatchSetup[]): Promise<MatchResult[]> {
    return new Promise((resolve, reject) => {
      const results = new Array<MatchResult>(setups.length);
      let next = 0, left = setups.length;
      if (!left) resolve(results);
      for (const w of this.workers) {
        w.removeAllListeners();
        const give = (): void => {
          if (next < setups.length) w.postMessage({ i: next, setup: setups[next++] });
        };
        w.on('error', reject);
        w.on('message', ({ i, result }: { i: number; result: MatchResult }) => {
          results[i] = result;
          if (--left === 0) resolve(results);
          else give();
        });
        give();
      }
    });
  }

  async close(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.terminate()));
  }
}

if (!isMainThread && parentPort) {
  const port = parentPort;
  port.on('message', ({ i, setup }: { i: number; setup: MatchSetup }) => port.postMessage({ i, result: runMatch(setup) }));
}
