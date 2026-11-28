import { buildContent, stripArt } from '../engine/content';
import type { Patch } from '../engine/content';
import type { BotId } from '../engine/bots';
import type { CustomSet } from '../engine/types';
import { emptyAgg, mergeAgg } from './sim';
import type { Agg } from './sim';
import type { SimJob } from './worker';
import type { Genome } from '../engine/bots';
import { emptyPairs, itemList, mergePairs } from './evolve';
import type { GenomeResult, PairStats } from './evolve';

export interface PoolResult {
  agg: Agg;
  wallMs: number;
  workers: number;
}

// Runs seeds [seedStart, seedStart + runs) in chunks across Web Workers.
// Aggregates are sums, so the final result does not depend on chunk order.
export class SimPool {
  workers: Worker[] = [];
  private job = 0;
  private cancelled = false;

  constructor(public size = Math.max(1, Math.min(11, (navigator.hardwareConcurrency || 4) - 1))) {
    for (let i = 0; i < size; i++) this.workers.push(new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }));
  }

  cancel() {
    this.cancelled = true;
  }

  run(opts: { patch: Patch; bot: BotId; seedStart: number; runs: number; chunk?: number; set?: CustomSet }, onUpdate: (agg: Agg, wallMs: number) => void): Promise<PoolResult> {
    const chunk = opts.chunk ?? 100;
    const job = ++this.job;
    this.cancelled = false;
    const agg = emptyAgg(buildContent(opts.patch, opts.set));
    const set = opts.set ? stripArt(opts.set) : undefined;
    let next = 0;
    let done = 0;
    const total = opts.runs;
    const t0 = performance.now();
    return new Promise((resolve) => {
      const feed = (w: Worker) => {
        if (this.cancelled || next >= total) return false;
        const count = Math.min(chunk, total - next);
        const msg: SimJob = { job, patch: opts.patch, bot: opts.bot, start: opts.seedStart + next, count, set };
        next += count;
        w.postMessage(msg);
        return true;
      };
      let active = 0;
      for (const w of this.workers) {
        w.onmessage = (ev: MessageEvent<{ job: number; agg: Agg }>) => {
          if (ev.data.job !== job) return;
          mergeAgg(agg, ev.data.agg);
          done += ev.data.agg.runs;
          onUpdate(agg, performance.now() - t0);
          active--;
          if (feed(w)) active++;
          if (active === 0) resolve({ agg, wallMs: performance.now() - t0, workers: this.workers.length });
        };
        if (feed(w)) active++;
      }
      if (active === 0) resolve({ agg, wallMs: 0, workers: this.workers.length });
      void done;
    });
  }

  /**
   * One generation of the jar: the genomes are split across the workers;
   * returns per-genome results in order and the merged pair statistics.
   */
  runPop(opts: { patch: Patch; set?: CustomSet; genomes: Genome[]; runsEach: number; seedBase: number }): Promise<{ results: GenomeResult[]; pairs: PairStats; wallMs: number }> {
    const job = ++this.job;
    const set = opts.set ? stripArt(opts.set) : {};
    const n = this.workers.length;
    const per = Math.ceil(opts.genomes.length / n);
    const parts: { offset: number; genomes: Genome[] }[] = [];
    for (let i = 0; i < opts.genomes.length; i += per) parts.push({ offset: i, genomes: opts.genomes.slice(i, i + per) });
    const results: GenomeResult[] = new Array(opts.genomes.length);
    const pairs = emptyPairs(itemList(buildContent(opts.patch, opts.set)).length);
    const t0 = performance.now();
    return new Promise((resolve) => {
      let left = parts.length;
      parts.forEach((p, k) => {
        const w = this.workers[k % n];
        w.onmessage = (ev: MessageEvent<{ job: number; part: number; pop: { results: GenomeResult[]; pairs: PairStats } }>) => {
          if (ev.data.job !== job) return;
          const part = parts[ev.data.part];
          ev.data.pop.results.forEach((r, i) => (results[part.offset + i] = r));
          mergePairs(pairs, ev.data.pop.pairs);
          if (--left === 0) resolve({ results, pairs, wallMs: performance.now() - t0 });
        };
        w.postMessage({ kind: 'pop', job, part: k, patch: opts.patch, set, genomes: p.genomes, runsEach: opts.runsEach, seedBase: opts.seedBase, offset: p.offset });
      });
    });
  }
}
