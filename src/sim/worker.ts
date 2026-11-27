import { simulate } from './sim';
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

self.onmessage = (ev: MessageEvent<SimJob>) => {
  const { job, patch, bot, start, count, set } = ev.data;
  const agg = simulate(patch, bot, start, count, undefined, 100, set);
  (self as unknown as Worker).postMessage({ job, start, agg });
};
