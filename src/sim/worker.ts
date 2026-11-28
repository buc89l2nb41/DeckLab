import { simulate } from './sim';
import { simulatePopulation } from './evolve';
import type { PopJob } from './evolve';
import type { Patch } from '../engine/content';
import type { BotId } from '../engine/bots';
import type { CustomSet } from '../engine/types';

export interface SimJob {
  job: number;
  patch: Patch;
  bot: BotId;
  start: number;
  count: number;
  set?: CustomSet;
}

type Msg = (SimJob & { kind?: 'sim' }) | (PopJob & { kind: 'pop'; job: number; part: number });

self.onmessage = (ev: MessageEvent<Msg>) => {
  const m = ev.data;
  if (m.kind === 'pop') {
    const out = simulatePopulation(m);
    (self as unknown as Worker).postMessage({ job: m.job, part: m.part, pop: out });
    return;
  }
  const agg = simulate(m.patch, m.bot, m.start, m.count, undefined, 100, m.set);
  (self as unknown as Worker).postMessage({ job: m.job, start: m.start, agg });
};
