import { simulate } from './sim';
import type { Patch } from '../engine/content';
import type { BotId } from '../engine/bots';

export interface SimJob {
  job: number;
  patch: Patch;
  bot: BotId;
  start: number;
  count: number;
}

self.onmessage = (ev: MessageEvent<SimJob>) => {
  const { job, patch, bot, start, count } = ev.data;
  const agg = simulate(patch, bot, start, count);
  (self as unknown as Worker).postMessage({ job, start, agg });
};
