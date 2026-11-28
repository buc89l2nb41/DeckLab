import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource/gowun-batang/korean-400.css';
import '@fontsource/gowun-batang/korean-700.css';
import '@fontsource/gowun-batang/400.css';
import '@fontsource/gowun-batang/700.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/600.css';
import { notebook as nbTheme } from './ui/theme';
import './style.css';
import './notebook.css';
import { greedyBot } from './engine/bots';
import { buildContent } from './engine/content';
import type { Action } from './engine/types';
import { loadArtManifest } from './ui/art';
import { ArtGen } from './ui/artgen';
import { GameUI } from './ui/game';
import { LabUI } from './ui/lab';
import { HeatView } from './ui/heat';
import { JarUI } from './ui/jar';
import { installTooltips } from './ui/tooltip';
import { EditorUI } from './ui/editor';
import { decodeShare } from './ui/share';
import type { CustomSet } from './engine/types';
import type { Patch } from './engine/content';
import { SimPool } from './sim/pool';
import { summarize } from './sim/sim';
import type { BotId } from './engine/bots';

const app = document.querySelector<HTMLDivElement>('#app')!;
installTooltips();
app.innerHTML = `
  <header class="appbar">
    <div class="logo">${nbTheme ? '<span class="wordmark">Deck <i>Lab</i></span><small>연금술 덱빌더 · 밸런스 실험 기록</small>' : '<span class="mark">◆</span> DECK LAB <small>덱빌더 + 밸런스 시뮬레이터</small>'}</div>
    <div class="viewtabs">
      <button data-view="jar">덱 생태계 수조</button>
      <button data-view="play">플레이</button>
      <button data-view="lab">플레이 + 밸런스 실험실</button>
      <button data-view="edit">편집·공유</button>
    </div>
    <div class="appctl">
      <label>시드 <input id="seed" type="number" min="1" max="99999999"></label>
      <button class="ghost dice" id="randseed" title="시드를 무작위로 바꾸고 새 판을 시작합니다">${nbTheme ? '무작위' : '🎲'}</button>
      <button class="ghost" id="newrun">새 판</button>
      <span class="patchnote" id="patchnote"></span>
      <button class="ghost" id="artbtn">그림 생성</button>
    </div>
  </header>
  <main class="split">
    <section id="game" class="pane game"></section>
    <section id="lab" class="pane lab"></section>
    <section id="editor" class="pane editor"></section>
    <section id="jar" class="pane jar"></section>
  </main>`;

const params = new URLSearchParams(location.search);
const seedInput = document.querySelector<HTMLInputElement>('#seed')!;
const initialSeed = Number(params.get('seed')) || 1 + Math.floor(Math.random() * 99999);
seedInput.value = String(initialSeed);

await loadArtManifest();
const editor = new EditorUI(document.querySelector('#editor')!);
let customSet: CustomSet = editor.current();
let patch: Patch = [];
let content = buildContent(patch, customSet);
const game = new GameUI(document.querySelector('#game')!, content);
game.playerImages = customSet.player?.images ?? {};
const lab = new LabUI(document.querySelector('#lab')!);
lab.set = customSet;
const art = new ArtGen(() => {
  game.render();
  if (app.dataset.view === 'edit') editor.render();
}, () => (editor.isCustom() ? customSet : editor.set));
editor.onGenerateArt = (it) => void art.request(it);
editor.onArtChanged = () => game.render();
const jar = new JarUI(document.querySelector('#jar')!, () => lab.ensurePool());
jar.set = customSet;
jar.reset();
jar.render();
const heat = new HeatView(document.querySelector('.split')!, document.querySelector('#game')!);
window.addEventListener('resize', () => {
  if (heat.visible) heat.el.style.width = `${document.querySelector('#game')!.getBoundingClientRect().width}px`;
});
lab.onResults = (before, after, running) => {
  // the map view opens by itself when a simulation starts in the play + lab view
  if (running && !heat.visible && app.dataset.view === 'lab') heat.show(game.run.map);
  heat.update(before, after, running);
};
lab.onShowHeat = () => {
  heat.show(game.run.map);
  heat.update(lab.before?.agg ?? null, lab.after?.agg ?? null, lab.running);
};
editor.isArtBusy = (id) => art.isBusy(id);
const note = () => {
  const parts: string[] = [];
  if (editor.isCustom()) parts.push('편집한 플레이어·카드·적 사용 중');
  if (patch.length) parts.push('조정한 수치는 다음 새 판부터 적용됩니다');
  document.querySelector('#patchnote')!.textContent = parts.join(' · ');
};
editor.onApply = (set) => {
  customSet = set;
  patch = [];
  content = buildContent(patch, customSet);
  lab.setContent(customSet);
  jar.setContent(customSet);
  game.playerImages = customSet.player?.images ?? {};
  note();
};

function newRun() {
  game.start(Number(seedInput.value) || 1, content);
}
function randomSeed() {
  seedInput.value = String(1 + Math.floor(Math.random() * 99999));
  newRun();
}
game.onNewRun = randomSeed;
document.querySelector('#newrun')!.addEventListener('click', newRun);
document.querySelector('#randseed')!.addEventListener('click', randomSeed);
document.querySelector('#artbtn')!.addEventListener('click', () => art.open());
lab.onPatch = (p) => {
  patch = p;
  content = buildContent(patch, customSet);
  note();
};
note();
newRun();

// views: the game alone, or the game next to the balance lab
type View = 'jar' | 'play' | 'lab' | 'edit';
function setView(v: View) {
  app.dataset.view = v;
  document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  const url = new URL(location.href);
  url.searchParams.set('view', v);
  history.replaceState(null, '', url);
  if (v === 'edit') editor.render();
  else if (v === 'jar') jar.render();
  else game.render();
  if (v === 'lab') requestAnimationFrame(() => lab.draw());
}
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach((b) => b.addEventListener('click', () => setView(b.dataset.view as View)));
const startView = params.get('view');
setView(startView === 'lab' || startView === 'edit' || startView === 'play' ? startView : 'jar');

// opened from a share link: show what it holds and let the user pick what to import
if (location.hash.startsWith('#share=')) {
  const code = location.hash.slice('#share='.length);
  history.replaceState(null, '', location.pathname + location.search);
  try {
    const share = await decodeShare(code);
    setView('edit');
    editor.openImport(share);
  } catch (err) {
    alert(`공유 링크를 읽지 못했습니다: ${(err as Error).message}`);
  }
}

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
    heat,
    jar,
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
