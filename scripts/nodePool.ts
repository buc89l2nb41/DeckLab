// Node: run seeds across worker_threads (same engine code as the browser workers).
import { Worker } from 'node:worker_threads';
import os from 'node:os';
import type { BotId } from '../src/engine/bots';
import { buildContent } from '../src/engine/content';
import type { Patch } from '../src/engine/content';
import { emptyAgg, mergeAgg } from '../src/sim/sim';
import type { Agg } from '../src/sim/sim';

export function defaultThreads() {
  return Math.max(1, Math.min(11, os.cpus().length - 1));
}

export async function runParallel(patch: Patch, bot: BotId, start: number, runs: number, threads = defaultThreads(), chunk = 250): Promise<{ agg: Agg; wallMs: number; threads: number }> {
  const agg = emptyAgg(buildContent(patch));
  const workers = Array.from({ length: threads }, () => new Worker(new URL('./nodeWorker.ts', import.meta.url), { execArgv: ['--import', 'tsx'] }));
  // warm up: load modules before timing
  await Promise.all(workers.map((w) => new Promise<void>((res) => { w.once('message', () => res()); w.postMessage({ patch, bot, start: 0, count: 0 }); })));
  let next = 0;
  const t0 = performance.now();
  await Promise.all(
    workers.map(
      (w) =>
        new Promise<void>((resolve) => {
          const feed = () => {
            if (next >= runs) return resolve();
            const count = Math.min(chunk, runs - next);
            const s = start + next;
            next += count;
            w.postMessage({ patch, bot, start: s, count });
          };
          w.on('message', (a: Agg) => {
            mergeAgg(agg, a);
            feed();
          });
          feed();
        }),
    ),
  );
  const wallMs = performance.now() - t0;
  await Promise.all(workers.map((w) => w.terminate()));
  return { agg, wallMs, threads };
}
