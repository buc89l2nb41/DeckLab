import { parentPort } from 'node:worker_threads';
import { simulate } from '../src/sim/sim';

parentPort!.on('message', (m) => {
  parentPort!.postMessage(simulate(m.patch, m.bot, m.start, m.count));
});
