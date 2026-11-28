// Node version of the jar (same code and seeds as the browser screen).
// npm run jar -- --gens 40 --runs 40 [--seed 1] [--poke 25:down:chain_reaction]
// Writes docs/verify/jar.json and prints a summary.
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { buildContent } from '../src/engine/content';
import type { Patch } from '../src/engine/content';
import { cardFamily, FAMILIES, FAMILY_NAME } from '../src/engine/families';
import { emptyPairs, findCombos, itemList, jarRng, mergePairs, nextGeneration, POP, randomGenome, rank, seedBaseFor, simulatePopulation } from '../src/sim/evolve';
import type { Combo } from '../src/sim/evolve';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => (args.includes(`--${k}`) ? args[args.indexOf(`--${k}`) + 1] : d);
const gens = Number(opt('gens', '40'));
const runsEach = Number(opt('runs', '40'));
const seed = Number(opt('seed', '1'));
const poke = opt('poke', ''); // gen:kind:card  kind = up | down | ban

let patch: Patch = [];
const content0 = buildContent();
const items = itemList(content0);
const r = jarRng(seed);
let pop = Array.from({ length: POP }, () => randomGenome(r, items));
const pairs = emptyPairs(items.length);
const combos: Combo[] = [];
const history: { gen: number; best: number; avg: number; share: Record<string, number> }[] = [];
let pokeAt = -1;
const t0 = performance.now();
for (let gen = 0; gen < gens; gen++) {
  if (poke && gen === Number(poke.split(':')[0])) {
    const [, kind, id] = poke.split(':');
    const c = content0.cards[id];
    if (kind === 'ban') patch.push({ path: ['cards', id, 'weight'], value: 0 });
    else {
      const s = kind === 'up' ? 1.3 : 0.7;
      c.fx.forEach((fx, i) => { for (const key of ['n', 'per'] as const) { const v = (fx as unknown as Record<string, number>)[key]; if (typeof v === 'number' && fx.k !== 'loseHp') patch.push({ path: ['cards', id, 'fx', i, key], value: Math.max(1, Math.round(v * s)) }); } });
      c.up?.fx?.forEach((fx, i) => { for (const key of ['n', 'per'] as const) { const v = (fx as unknown as Record<string, number>)[key]; if (typeof v === 'number' && fx.k !== 'loseHp') patch.push({ path: ['cards', id, 'up', 'fx', i, key], value: Math.max(1, Math.round(v * s)) }); } });
    }
    pokeAt = gen;
  }
  const out = simulatePopulation({ patch, set: {}, genomes: pop, runsEach, seedBase: seedBaseFor(seed, gen), offset: 0 });
  mergePairs(pairs, out.pairs);
  const ranked = rank(pop, out.results);
  const share: Record<string, number> = {};
  for (const s of ranked) {
    const mx = Math.max(...s.res.fam);
    const fam = mx > 0 ? FAMILIES[s.res.fam.indexOf(mx)] : 'strike';
    share[fam] = (share[fam] ?? 0) + 1 / POP;
  }
  history.push({ gen, best: ranked[0].win, avg: ranked.reduce((a, s) => a + s.win, 0) / POP, share });
  findCombos(pairs, items, combos, gen);
  pop = nextGeneration(r, ranked);
}
const sec = (performance.now() - t0) / 1000;
const name = (id: string) => (id.startsWith('r:') ? content0.relics[id.slice(2)].name : content0.cards[id].name);
const top = combos.slice().sort((a, b) => b.lift - a.lift);
const avgShare = (from: number, to: number) => {
  const rows = history.filter((h) => h.gen >= from && h.gen < to);
  return Object.fromEntries(FAMILIES.map((f) => [f, rows.reduce((s, h) => s + (h.share[f] ?? 0), 0) / Math.max(1, rows.length)]));
};
const result = {
  seed, gens, runsEach, pop: POP, totalRuns: gens * POP * runsEach, seconds: +sec.toFixed(1), poke: poke || null,
  first: history[0], last: history[history.length - 1],
  combos: top.map((c) => ({ a: name(c.a), b: name(c.b), lift: +c.lift.toFixed(1), ci: +c.ci.toFixed(1), winTogether: +(c.wr * 100).toFixed(1), runs: c.n, foundGen: c.gen, hidden: c.hidden, families: [c.a, c.b].map((id) => (id.startsWith('r:') ? 'relic' : FAMILY_NAME[cardFamily(content0.cards[id])])) })),
  pokeEffect: pokeAt >= 0 ? { before: avgShare(pokeAt - 5, pokeAt), after: avgShare(gens - 5, gens) } : null,
};
mkdirSync('docs/verify', { recursive: true });
writeFileSync(path.join('docs/verify', poke ? 'jar-poke.json' : 'jar.json'), JSON.stringify(result, null, 2));
console.log(`${gens} gens x ${POP} bots x ${runsEach} runs = ${result.totalRuns} runs, ${sec.toFixed(1)}s (single thread)`);
console.log(`avg win ${(history[0].avg * 100).toFixed(1)}% -> ${(result.last.avg * 100).toFixed(1)}%, best ${(result.last.best * 100).toFixed(0)}%`);
console.log(`combos ${combos.length} (hidden ${combos.filter((c) => c.hidden).length})`);
for (const c of result.combos.slice(0, 8)) console.log(`  ${c.a} + ${c.b}: +${c.lift}%p ±${c.ci} (${c.runs} runs, gen ${c.foundGen}${c.hidden ? ', hidden' : ''})`);
if (result.pokeEffect) console.log('poke', JSON.stringify(result.pokeEffect));
