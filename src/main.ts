import './style.css';
import { greedyBot } from './engine/bots';
import { buildContent } from './engine/content';
import type { Action } from './engine/types';
import { loadArtManifest } from './ui/art';
import { ArtGen } from './ui/artgen';
import { GameUI } from './ui/game';
import { LabUI } from './ui/lab';
import { SimPool } from './sim/pool';
import { summarize } from './sim/sim';
import type { BotId } from './engine/bots';

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <header class="appbar">
    <div class="logo"><span class="mark">◆</span> DECK LAB <small>덱빌더 + 밸런스 시뮬레이터</small></div>
    <div class="viewtabs">
      <button data-view="play">플레이</button>
      <button data-view="lab">플레이 + 밸런스 실험실</button>
    </div>
    <div class="appctl">
      <label>시드 <input id="seed" type="number" min="1" max="99999999"></label>
      <button class="ghost" id="newrun">새 판</button>
      <span class="patchnote" id="patchnote"></span>
      <button class="ghost" id="artbtn">그림 생성</button>
    </div>
  </header>
  <main class="split">
    <section id="game" class="pane game"></section>
    <section id="lab" class="pane lab"></section>
  </main>`;

const params = new URLSearchParams(location.search);
const seedInput = document.querySelector<HTMLInputElement>('#seed')!;
const initialSeed = Number(params.get('seed')) || 1 + Math.floor(Math.random() * 99999);
seedInput.value = String(initialSeed);

await loadArtManifest();
let content = buildContent();
const game = new GameUI(document.querySelector('#game')!, content);
const lab = new LabUI(document.querySelector('#lab')!);
const art = new ArtGen(() => game.render());

function newRun() {
  game.start(Number(seedInput.value) || 1, content);
}
game.onNewRun = () => {
  seedInput.value = String(1 + Math.floor(Math.random() * 99999));
  newRun();
};
document.querySelector('#newrun')!.addEventListener('click', newRun);
document.querySelector('#artbtn')!.addEventListener('click', () => art.open());
lab.onPatch = (patch) => {
  content = buildContent(patch);
  document.querySelector('#patchnote')!.textContent = patch.length ? '조정한 수치는 다음 새 판부터 적용됩니다' : '';
};
newRun();

// views: the game alone, or the game next to the balance lab
type View = 'play' | 'lab';
function setView(v: View) {
  app.dataset.view = v;
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  const url = new URL(location.href);
  url.searchParams.set('view', v);
  history.replaceState(null, '', url);
  game.render();
  if (v === 'lab') requestAnimationFrame(() => lab.draw());
}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view as View)));
setView(params.get('view') === 'lab' ? 'lab' : 'play');

// hooks for scripted recording and debugging
function selectorsFor(a: Action): string[] {
  switch (a.t) {
    case 'travel':
      return [`[data-node="${a.node}"]`];
    case 'play': {
      const c = game.run.combat!;
      const alive = c.enemies.filter((e) => e.hp > 0).length;
      const needs = content.cards[c.hand[a.hand].id].target === 'enemy';
      return needs && alive > 1 ? [`[data-card="${a.hand}"]`, `[data-enemy="${a.target}"]`] : [`[data-card="${a.hand}"]`];
    }
    case 'end':
      return ['[data-act="end"]'];
    case 'pick':
      return [`[data-pick="${a.i}"]`];
    case 'skip':
      return ['[data-act="skip"]'];
    case 'heal':
      return ['[data-act="heal"]'];
    case 'upgrade':
      return ['[data-act="upgrade"]', `[data-deck="${a.deck}"]`];
    case 'buy':
      return [`[data-act="buy:${a.i}"]`];
    case 'remove':
      return ['[data-act="remove"]', `[data-deck="${a.deck}"]`];
    case 'leave':
      return ['[data-act="leave"]'];
  }
}

const helper = greedyBot(12345);
Object.assign(window, {
  __dl: {
    game,
    lab,
    get phase() {
      return game.run.phase;
    },
    get busy() {
      return !!game.frozen;
    },
    botAction: () => helper.decide(game.run),
    selectorsFor,
    nextSelectors: () => selectorsFor(helper.decide(game.run)),
    // measures browser throughput with a fresh pool of `workers` Web Workers
    async bench(runs: number, bot: BotId, workers: number) {
      const pool = new SimPool(workers);
      await pool.run({ patch: [], bot, seedStart: 900000, runs: workers * 20 }, () => {}); // warm-up
      const r = await pool.run({ patch: [], bot, seedStart: 1, runs }, () => {});
      pool.workers.forEach((w) => w.terminate());
      const s = summarize(buildContent(), r.agg);
      return { runs: r.agg.runs, wallMs: r.wallMs, workers: r.workers, winRate: s.winRate, avgTurns: s.avgTurns, hw: navigator.hardwareConcurrency, ua: navigator.userAgent };
    },
  },
});
