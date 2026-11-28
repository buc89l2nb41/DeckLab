import { cardView, intentDamage, maxEnergy, needsTarget } from '../engine/combat';
import { act, newRun, reachableNodes, restCanHeal, upgradable } from '../engine/run';
import type { Action, CardInst, CombatEvent, CombatState, Content, EnemyDef, PlayerDef, PoseArt, RunState, StatusId } from '../engine/types';
import { cardFxKind, effectSvg, energyOrb, labScene, notebookScene, enemyArt, fxOnTarget, generatedArt, icon, moveFxKind, NODE_COLOR, NODE_ICON, NODE_NAME, playerArt, poseArt, spriteHtml } from './art';
import type { FxKind } from './art';
import { notebook, TYPE_ACCENT } from './theme';
import type { Pose } from './art';
import { cardText, cardTip, moveTip, RARITY_NAME, STATUS_NAME, statusDesc, tipAttr, TYPE_NAME } from './text';

const TYPE_COLOR = TYPE_ACCENT;

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

export function cardHtml(content: Content, inst: CardInst, opts: { idx?: number; cls?: string; playable?: boolean; price?: number; keyHint?: string; style?: string } = {}) {
  const v = cardView(content, inst);
  const d = v.def;
  const color = TYPE_COLOR[d.type];
  const tips = cardTip(content, inst);
  const gen = generatedArt(d.id);
  const art = gen ? `<img src="${gen}" alt="">` : icon(d.icon, color);
  return `<div class="card ${d.type} r-${d.rarity} ${opts.cls ?? ''} ${opts.playable === false ? 'unplayable' : ''}" ${opts.idx !== undefined ? `data-card="${opts.idx}"` : ''} ${tips.length ? `data-tip="${tipAttr([`${d.name}${inst.up ? '+' : ''} — ${TYPE_NAME[d.type]} · ${RARITY_NAME[d.rarity]}`, ...tips])}" data-tip-side="card"` : ''} style="--tc:${color};${opts.style ?? ''}">
    <div class="cost">${v.cost < 0 ? '–' : v.cost}</div>
    <div class="cname">${d.name}${inst.up ? '<span class="plus">+</span>' : ''}</div>
    <div class="cart">${art}</div>
    <div class="ctype">${TYPE_NAME[d.type]} · ${RARITY_NAME[d.rarity]}</div>
    <div class="ctext"><span>${cardText(content, inst)}</span></div>
    ${opts.price !== undefined ? `<div class="price">${opts.price} 골드</div>` : ''}
    ${opts.keyHint ? `<div class="keyhint">${opts.keyHint}</div>` : ''}
  </div>`;
}

function statusChips(st: Partial<Record<StatusId, number>>) {
  return Object.entries(st)
    .filter(([, n]) => (n ?? 0) > 0)
    .map(([k, n]) => `<span class="chip s-${k}" data-tip="${tipAttr([`${STATUS_NAME[k as StatusId]} ${n}`, statusDesc(k as StatusId, n)])}">${STATUS_NAME[k as StatusId]} ${n}</span>`)
    .join('');
}

const INTENT_SVG: Record<string, string> = {
  attack: '<svg viewBox="0 0 32 32"><path d="M6 26 L22 10 L26 6 L26 10 L10 26Z M8 20 L12 24" stroke="#fff" stroke-width="2" fill="#ff6b5e"/></svg>',
  defend: '<svg viewBox="0 0 32 32"><path d="M16 4 L27 8 V15 C27 22 22 26 16 28 C10 26 5 22 5 15 V8Z" fill="#6bc8ff" stroke="#fff" stroke-width="2"/></svg>',
  buff: '<svg viewBox="0 0 32 32"><path d="M16 4 L26 16 H20 V28 H12 V16 H6Z" fill="#ffd36b" stroke="#fff" stroke-width="2"/></svg>',
  debuff: '<svg viewBox="0 0 32 32"><path d="M16 28 L26 16 H20 V4 H12 V16 H6Z" fill="#c89cf0" stroke="#fff" stroke-width="2"/></svg>',
  curse: '<svg viewBox="0 0 32 32"><path d="M4 22 C6 14 12 16 14 12 C16 8 22 10 23 14 C26 13 30 16 30 22 C30 28 4 28 4 22Z" fill="#8a8f94" stroke="#fff" stroke-width="2"/></svg>',
};

export class GameUI {
  /** ms after ending the turn before the first enemy acts (the banner shows first) */
  static ENEMY_START = 520;
  run!: RunState;
  selected: number | null = null;
  path: number[] = [];
  modal: null | { kind: 'deck' | 'upgrade' | 'remove' } = null;
  onAction: (() => void) | null = null;
  onNewRun: (() => void) | null = null;
  lastAction = 0;
  frozen: CombatState | null = null;
  /** uploaded player pictures from the editor */
  playerImages: NonNullable<PlayerDef['images']> = {};
  pose: Pose = 'idle';
  private poseTimer = 0;
  enemyPoses: Record<number, Pose> = {};
  /** HP bar widths last shown, for the draining trail */
  private hpPrev: Record<string, number> = {};
  private enemyTimers: Record<number, number> = {};
  private frozenTimer = 0;

  constructor(public root: HTMLElement, public content: Content) {
    root.addEventListener('click', (ev) => this.onClick(ev));
    root.addEventListener('mousemove', (ev) => {
      const card = (ev.target as HTMLElement).closest<HTMLElement>('.hand .card, .choice .card');
      if (!card) return;
      const r = card.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width - 0.5;
      const y = (ev.clientY - r.top) / r.height - 0.5;
      card.style.setProperty('--ry', `${(x * 18).toFixed(1)}deg`);
      card.style.setProperty('--rx', `${(-y * 14).toFixed(1)}deg`);
      card.style.setProperty('--mx', `${((x + 0.5) * 100).toFixed(0)}%`);
    });
    window.addEventListener('keydown', (ev) => this.onKey(ev));
  }

  start(seed: number, content?: Content) {
    if (content) this.content = content;
    this.run = newRun(seed, this.content, { log: true });
    this.selected = null;
    this.path = [];
    this.modal = null;
    this.render();
  }

  do(a: Action) {
    const run = this.run;
    if (this.frozen) return false;
    const before = this.snapshot();
    const prevCombat = run.combat;
    const evStart = prevCombat?.events?.length ?? 0;
    const cardEl = a.t === 'play' ? this.root.querySelector<HTMLElement>(`[data-card="${a.hand}"]`) : null;
    const ghost = cardEl ? { rect: cardEl.getBoundingClientRect(), html: cardEl.outerHTML } : null;
    const ok = act(run, a);
    if (!ok) return false;
    const events = prevCombat?.events?.slice(evStart) ?? [];
    if (a.t === 'travel') {
      this.path.push(a.node);
      this.enemyPoses = {};
      this.hpPrev = {};
    }
    this.selected = null;
    this.lastAction = performance.now();
    if (prevCombat && run.phase !== 'combat') {
      // keep the finished fight on screen for a moment so the last hit is visible
      this.frozen = prevCombat;
      this.render();
      this.landCard(ghost, events, prevCombat, () => {
        this.floats(before, prevCombat, events);
        this.animate(events, before, prevCombat);
      });
      clearTimeout(this.frozenTimer);
      this.frozenTimer = window.setTimeout(() => {
        this.frozen = null;
        this.render();
      }, 1300);
    } else {
      this.render();
      const c = run.combat;
      this.landCard(ghost, events, c, () => {
        this.floats(before, c, events);
        if (c) this.animate(events, before, c);
      });
    }
    this.onAction?.();
    return true;
  }

  /** the played card flies from the hand to its target; `then` runs on impact */
  private landCard(ghost: { rect: DOMRect; html: string } | null, events: CombatEvent[], c: CombatState | null, then: () => void) {
    const ev = events.find((e): e is Extract<CombatEvent, { k: 'card' }> => e.k === 'card');
    if (!ghost || !ev || !c) return then();
    const def = this.run.content.cards[ev.id];
    const kind = cardFxKind(def);
    const target = fxOnTarget(kind)
      ? ev.all
        ? this.root.querySelector('.enemies')
        : this.root.querySelector(`[data-ei="${ev.target}"] .eart`)
      : this.root.querySelector('.player .eart');
    if (!target) return then();
    const t = target.getBoundingClientRect();
    const r = ghost.rect;
    const dx = t.left + t.width / 2 - (r.left + r.width / 2);
    const dy = t.top + t.height / 2 - (r.top + r.height / 2);
    const g = document.createElement('div');
    g.className = 'ghostcard';
    g.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    g.innerHTML = ghost.html;
    document.body.appendChild(g);
    const lift = fxOnTarget(kind) ? -160 : -90;
    const anim = g.animate(
      [
        { transform: 'translate(0, 0) rotate(0deg) scale(1)', opacity: 1, filter: 'brightness(1)' },
        { transform: `translate(${dx * 0.45}px, ${dy * 0.45 + lift}px) rotate(${dx > 0 ? 10 : -10}deg) scale(0.92)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx}px, ${dy}px) rotate(${dx > 0 ? 24 : -24}deg) scale(0.32)`, opacity: 0.85, filter: 'brightness(2.2)' },
      ],
      { duration: 300, easing: 'cubic-bezier(0.45, 0, 0.8, 0.4)' },
    );
    anim.onfinish = () => {
      g.remove();
      const flash = document.createElement('div');
      flash.className = `impact ${fxOnTarget(kind) ? 'hot' : 'cool'}`;
      flash.style.cssText = `left:${t.left + t.width / 2}px;top:${t.top + t.height / 2}px`;
      document.body.appendChild(flash);
      window.setTimeout(() => flash.remove(), 450);
      then();
    };
  }

  /** a short banner across the arena ("적의 턴", "3턴") */
  private banner(text: string, cls = '') {
    const arena = this.root.querySelector('.arena');
    if (!arena) return;
    const b = document.createElement('div');
    b.className = `turnbanner ${cls}`;
    b.textContent = text;
    arena.appendChild(b);
    window.setTimeout(() => b.remove(), 900);
  }

  private shake(strength: 's' | 'l') {
    const el = this.root;
    el.classList.remove('shake-s', 'shake-l');
    void el.offsetWidth;
    el.classList.add(`shake-${strength}`);
    window.setTimeout(() => el.classList.remove(`shake-${strength}`), 360);
  }

  /** shows the attack / hit picture for a moment, then goes back to the standing one */
  setPose(p: Pose, ms: number) {
    this.pose = p;
    clearTimeout(this.poseTimer);
    this.poseTimer = window.setTimeout(() => {
      this.pose = 'idle';
      const el = this.root.querySelector('.player .eart');
      if (el) {
        el.className = 'eart pose-idle';
        el.innerHTML = this.playerPicture('idle');
      }
    }, ms);
  }

  /**
   * Plays what just happened: card effects on their targets, the player's attack pose,
   * enemies' hit poses, then each enemy's move one after another (pose + move effect).
   */
  private animate(events: CombatEvent[], before: ReturnType<GameUI['snapshot']>, c: CombatState) {
    if (!before) return;
    const content = this.run.content;
    const playerEl = () => this.root.querySelector('.player .eart');
    const enemyEl = (i: number) => this.root.querySelector(`[data-ei="${i}"] .eart`);
    const enemyTurn = events.filter((e): e is Extract<CombatEvent, { k: 'enemy' }> => e.k === 'enemy');
    for (const ev of events) {
      if (ev.k !== 'card') continue;
      const def = content.cards[ev.id];
      const kind = cardFxKind(def);
      if (def.type === 'attack') this.setPose('attack', this.poseMs('attack', 480));
      if (fxOnTarget(kind)) {
        const targets = ev.all ? c.enemies.map((_, i) => i) : [ev.target];
        for (const i of targets) this.playFx(enemyEl(i), def.fxArt, kind);
      } else this.playFx(playerEl(), def.fxArt, kind);
    }
    if (!enemyTurn.length) {
      before.enemies.forEach((b, i) => {
        if (c.enemies[i] && c.enemies[i].hp < b.hp) this.setEnemyPose(i, 'hit');
      });
      if (c.player.hp < before.hp) this.setPose('hit', this.poseMs('hit', 650));
      return;
    }
    const playerHurt = c.player.hp < before.hp;
    let hurtShown = false;
    this.banner('적의 턴', 'enemy');
    if (!c.over) window.setTimeout(() => this.banner(`${c.turn}턴`, 'mine'), GameUI.ENEMY_START + enemyTurn.length * 420 + 150);
    enemyTurn.forEach((ev, j) => {
      window.setTimeout(() => {
        const e = c.enemies[ev.i];
        if (!e) return;
        const move = content.enemies[e.def].moves[ev.move];
        if (!move) return;
        const kind = moveFxKind(move);
        this.setEnemyPose(ev.i, 'attack');
        this.playFx(fxOnTarget(kind) ? playerEl() : enemyEl(ev.i), move.fxArt, kind);
        if (kind === 'slash' && playerHurt && !hurtShown) {
          hurtShown = true;
          this.setPose('hit', this.poseMs('hit', 650));
        }
      }, GameUI.ENEMY_START + j * 420);
    });
  }

  /** an effect picture/sprite (or the built-in drawing) over an element, played once */
  private playFx(el: Element | null, art: PoseArt | undefined, kind: FxKind) {
    if (!el) return;
    const r = el.getBoundingClientRect();
    const size = Math.max(140, Math.min(260, r.width));
    const a = poseArt(art);
    const ms = a && a.frames > 1 ? (a.frames / a.fps) * 1000 : 650;
    const f = document.createElement('div');
    f.className = `fxlayer ${a ? 'own' : `fx-${kind}`}`;
    f.style.cssText = `left:${r.left + r.width / 2 - size / 2}px;top:${r.top + r.height / 2 - size / 2}px;width:${size}px;height:${size}px;--ms:${ms}ms`;
    f.innerHTML = a ? spriteHtml(a, false) : effectSvg(kind);
    document.body.appendChild(f);
    window.setTimeout(() => f.remove(), ms + 80);
  }

  private enemyPicture(def: EnemyDef, pose: Pose) {
    const own = def.images?.[pose];
    if (own) return spriteHtml(own, pose === 'idle');
    if (def.images?.idle) return spriteHtml(def.images.idle, true);
    return enemyArt(def);
  }

  /** an enemy's 'attack' (acting) or 'hit' pose for a moment, then back to idle */
  private setEnemyPose(i: number, p: Pose) {
    const c = this.frozen ?? this.run.combat;
    const e = c?.enemies[i];
    if (!e) return;
    const def = this.run.content.enemies[e.def];
    const a = poseArt(def.images?.[p]);
    const ms = a && a.frames > 1 ? Math.max(480, (a.frames / a.fps) * 1000) : p === 'hit' ? 420 : 480;
    const apply = (pose: Pose) => {
      this.enemyPoses[i] = pose;
      const el = this.root.querySelector(`[data-ei="${i}"] .eart`);
      if (!el) return;
      el.className = `eart pose-${pose}`;
      el.innerHTML = this.enemyPicture(def, pose);
    };
    apply(p);
    clearTimeout(this.enemyTimers[i]);
    this.enemyTimers[i] = window.setTimeout(() => apply('idle'), ms);
  }

  /** an uploaded sprite plays all its frames before going back to idle */
  private poseMs(p: Pose, base: number) {
    const a = poseArt(this.playerImages[p]);
    return a && a.frames > 1 ? Math.max(base, (a.frames / a.fps) * 1000) : base;
  }

  playerPicture(p: Pose) {
    const own = this.playerImages[p];
    if (own) return spriteHtml(own, p === 'idle');
    if (this.playerImages.idle) return spriteHtml(this.playerImages.idle, true);
    const gen = generatedArt(`player_${p}`) ?? generatedArt('player_idle');
    if (gen) return `<img class="gen-art" src="${gen}" alt="">`;
    return playerArt(this.run.content.params.playerHue, p);
  }

  private snapshot() {
    const c = this.run.combat;
    if (!c) return null;
    return { enemies: c.enemies.map((e) => ({ hp: e.hp, block: e.block })), hp: c.player.hp, block: c.player.block, turn: c.turn };
  }

  private floats(before: ReturnType<GameUI['snapshot']>, c: CombatState | null, events: CombatEvent[] = []) {
    if (!before) return;
    const enemyTurn = events.some((e) => e.k === 'enemy');
    const spawn = (el: Element | null, text: string, cls: string) => {
      if (!el) return;
      const r = el.getBoundingClientRect();
      const f = document.createElement('div');
      f.className = `float ${cls}`;
      f.textContent = text;
      f.style.left = `${r.left + r.width / 2 + (Math.random() * 30 - 15)}px`;
      f.style.top = `${r.top + r.height * 0.35}px`;
      document.body.appendChild(f);
      setTimeout(() => f.remove(), 1100);
    };
    const enemiesNow = c ? c.enemies : null;
    before.enemies.forEach((b, i) => {
      const el = this.root.querySelector(`[data-ei="${i}"]`);
      const now = enemiesNow ? enemiesNow[i] : { hp: 0, block: 0 };
      const lost = b.hp - now.hp;
      if (lost > 0) {
        spawn(el?.querySelector('.eart') ?? el, `-${lost}`, lost >= 12 ? 'dmg crit' : 'dmg');
        if (!enemyTurn) {
          this.shake(lost >= 12 ? 'l' : 's');
          this.root.querySelector('.arena')?.classList.add('punch');
          window.setTimeout(() => this.root.querySelector('.arena')?.classList.remove('punch'), 130);
        }
      }
    });
    if (c) {
      const pel = this.root.querySelector('.player .eart');
      const lost = before.hp - c.player.hp;
      const firstHit = events.findIndex((e) => e.k === 'enemy');
      const delay = enemyTurn ? GameUI.ENEMY_START + Math.max(0, firstHit - events.findIndex((e) => e.k === 'enemy')) * 420 : 0;
      if (lost > 0) {
        window.setTimeout(() => {
          spawn(this.root.querySelector('.player .eart'), `-${lost}`, lost >= 12 ? 'dmg crit' : 'dmg');
          this.shake(lost >= 10 ? 'l' : 's');
        }, delay);
      }
      const gained = c.player.block - before.block;
      if (gained > 0 && c.turn === before.turn) spawn(pel, `+${gained}`, 'blk');
    }
  }

  private onKey(ev: KeyboardEvent) {
    if ((ev.target as HTMLElement)?.tagName === 'INPUT') return;
    const run = this.run;
    if (!run || run.phase !== 'combat' || this.modal || this.frozen) return;
    if (ev.key === 'e' || ev.key === 'E' || ev.key === 'Enter') {
      this.do({ t: 'end' });
      return;
    }
    if (ev.key === 'Escape') {
      this.selected = null;
      this.render();
      return;
    }
    const n = ev.key === '0' ? 10 : parseInt(ev.key, 10);
    if (n >= 1 && n <= 10) this.selectCard(n - 1);
  }

  selectCard(i: number) {
    const c = this.run.combat!;
    const inst = c.hand[i];
    if (!inst) return;
    const v = cardView(this.content, inst);
    if (v.cost < 0 || v.cost > c.energy) return;
    if (!needsTarget(this.content, inst)) {
      this.do({ t: 'play', hand: i, target: -1 });
      return;
    }
    const alive = c.enemies.map((e, j) => (e.hp > 0 ? j : -1)).filter((j) => j >= 0);
    if (alive.length === 1) {
      this.do({ t: 'play', hand: i, target: alive[0] });
      return;
    }
    this.selected = this.selected === i ? null : i;
    this.render();
  }

  private onClick(ev: MouseEvent) {
    const t = ev.target as HTMLElement;
    const el = t.closest('[data-act],[data-card],[data-enemy],[data-node],[data-pick],[data-deck]') as HTMLElement | null;
    if (!el || this.frozen) return;
    const run = this.run;
    if (el.dataset.node !== undefined) {
      this.do({ t: 'travel', node: Number(el.dataset.node) });
      return;
    }
    if (el.dataset.card !== undefined && run.phase === 'combat') {
      this.selectCard(Number(el.dataset.card));
      return;
    }
    if (el.dataset.enemy !== undefined && run.phase === 'combat' && this.selected !== null) {
      this.do({ t: 'play', hand: this.selected, target: Number(el.dataset.enemy) });
      return;
    }
    if (el.dataset.pick !== undefined) {
      this.do({ t: 'pick', i: Number(el.dataset.pick) });
      return;
    }
    if (el.dataset.deck !== undefined && this.modal) {
      const i = Number(el.dataset.deck);
      const kind = this.modal.kind;
      this.modal = null;
      if (kind === 'upgrade') this.do({ t: 'upgrade', deck: i });
      else if (kind === 'remove') this.do({ t: 'remove', deck: i });
      else this.render();
      return;
    }
    const a = el.dataset.act;
    if (!a) return;
    if (a === 'newrun') this.onNewRun?.();
    else if (a === 'end') this.do({ t: 'end' });
    else if (a === 'skip') this.do({ t: 'skip' });
    else if (a === 'heal') this.do({ t: 'heal' });
    else if (a === 'leave') this.do({ t: 'leave' });
    else if (a.startsWith('buy:')) this.do({ t: 'buy', i: Number(a.slice(4)) });
    else if (a === 'deck' || a === 'upgrade' || a === 'remove') {
      this.modal = { kind: a };
      this.render();
    } else if (a === 'close') {
      this.modal = null;
      this.render();
    }
  }

  // -------------------------------------------------------------------------

  render() {
    const run = this.run;
    const top = this.topBar();
    let body = '';
    switch (this.frozen ? 'combat' : run.phase) {
      case 'map':
        body = this.mapView();
        break;
      case 'combat':
        body = this.combatView();
        break;
      case 'reward':
        body = this.rewardView();
        break;
      case 'rest':
        body = this.restView();
        break;
      case 'shop':
        body = this.shopView();
        break;
      case 'treasure':
        body = this.treasureView();
        break;
      case 'won':
      case 'lost':
        body = this.endView();
        break;
    }
    this.root.innerHTML = `${top}<div class="stage phase-${this.frozen ? 'combat' : run.phase}">${body}</div>${this.modalView()}`;
    if (!this.frozen && run.phase === 'map') this.scrollMap();
    // let the HP trail show the lost chunk for a moment, then drain
    window.setTimeout(() => {
      this.root.querySelectorAll<HTMLElement>('.hpbar .trail').forEach((t) => (t.style.width = `${t.dataset.to}%`));
    }, 380);
  }

  private topBar() {
    const run = this.run;
    const hp = run.combat ? run.combat.player.hp : this.frozen ? Math.max(0, this.frozen.player.hp) : run.hp;
    const relics = run.relics
      .map((id) => {
        const r = this.content.relics[id];
        const gen = generatedArt(id);
        return `<span class="relic" data-tip="${tipAttr([r.name, r.text])}">${gen ? `<img src="${gen}" alt="">` : icon(r.icon, '#f2b84b')}</span>`;
      })
      .join('');
    const floor = run.floor < 0 ? '출발 전' : `${run.floor + 1} / ${run.map.cols}층`;
    return `<div class="runbar">
      <div class="who"><span class="hero-dot"></span>${esc(run.content.params.playerName)}</div>
      <div class="stat hp"><span class="lbl">HP</span><b>${hp}</b>/${run.maxHp}</div>
      <div class="stat gold"><span class="lbl">골드</span><b>${run.gold}</b></div>
      <div class="stat"><span class="lbl">위치</span><b>${floor}</b></div>
      <div class="relics">${relics}</div>
      <button class="ghost" data-act="deck">덱 ${run.deck.length}장</button>
    </div>`;
  }

  private mapView() {
    const run = this.run;
    const m = run.map;
    // floors go from the bottom (1) to the top (boss)
    const W = 620, step = 92, H = 110 + step * (m.cols - 1);
    const px = (row: number) => 110 + (row * (W - 180)) / (m.rows - 1);
    const py = (col: number) => H - 60 - col * step;
    const reach = new Set(reachableNodes(run));
    const visited = new Set(this.path);
    let edges = '';
    for (const n of m.nodes) {
      for (const id of n.next) {
        const b = m.nodes[id];
        const x1 = px(n.row), y1 = py(n.col), x2 = px(b.row), y2 = py(b.col);
        const my = (y1 + y2) / 2;
        const on = visited.has(n.id) && (visited.has(b.id) || (n.id === run.node && reach.has(b.id)));
        const d = `M${x1} ${y1} C${x1} ${my} ${x2} ${my} ${x2} ${y2}`;
        edges += `<path d="${d}" class="pipe-out"/><path d="${d}" class="pipe ${on ? 'on' : ''} ${n.id === run.node && reach.has(b.id) ? 'next' : ''}"/>`;
      }
    }
    if (run.node < 0) {
      // entrance below the first floor
      const ex = px(1.5), ey = H - 8;
      for (const id of reach) {
        const b = m.nodes[id];
        const d = `M${ex} ${ey} C${ex} ${ey - 30} ${px(b.row)} ${py(0) + 30} ${px(b.row)} ${py(0)}`;
        edges += `<path d="${d}" class="pipe-out"/><path d="${d}" class="pipe next"/>`;
      }
    }
    let nodes = '';
    for (const n of m.nodes) {
      const x = px(n.row), y = py(n.col);
      const r = n.type === 'boss' ? 40 : n.type === 'elite' ? 27 : 23;
      const cls = `${reach.has(n.id) ? 'reach' : ''} ${visited.has(n.id) ? 'visited' : ''} ${n.id === run.node ? 'here' : ''}`;
      const ic = icon(NODE_ICON[n.type], NODE_COLOR[n.type]).replace('<svg ', `<svg x="${x - r * 0.72}" y="${y - r * 0.72}" width="${r * 1.44}" height="${r * 1.44}" `);
      nodes += `<g class="mnode ${cls}" ${reach.has(n.id) ? `data-node="${n.id}"` : ''} style="--nc:${NODE_COLOR[n.type]}">
        <circle cx="${x}" cy="${y}" r="${r + 6}" class="halo"/>
        <circle cx="${x}" cy="${y}" r="${r}" class="flaskbg"/>
        ${ic}
      </g>`;
    }
    const floors = Array.from({ length: m.cols }, (_, c) => `<text x="30" y="${py(c) + 5}" class="coltxt ${c === run.floor ? 'cur' : ''}">${c === m.cols - 1 ? '보스' : `${c + 1}층`}</text>`).join('');
    const legend = (Object.keys(NODE_NAME) as (keyof typeof NODE_NAME)[])
      .map((k) => `<span class="lg"><span class="lgi" style="color:#cfe">${icon(NODE_ICON[k], NODE_COLOR[k])}</span>${NODE_NAME[k]}</span>`)
      .join('');
    const mbg = generatedArt('bg_map');
    return `<div class="mapwrap" ${mbg ? `style="--mapbg:url('${mbg}')"` : ''}>
      <div class="mapside">
        <div class="maphead"><h2>실험실 지도</h2><p>${run.node < 0 ? '아래 입구에서 시작해 위쪽 보스까지 올라갑니다. 빛나는 칸을 골라 이동합니다.' : '이어진 관을 따라 위층의 다음 칸을 고릅니다.'}</p></div>
        <div class="legend">${legend}</div>
      </div>
      <div class="mapscroll"><svg class="map" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${edges}${nodes}${floors}</svg></div>
    </div>`;
  }

  /** keeps the floor you can move to in view (the map is taller than the screen) */
  private scrollMap() {
    const box = this.root.querySelector<HTMLElement>('.mapscroll');
    const target = this.root.querySelector<SVGGElement>('.mnode.reach') ?? this.root.querySelector<SVGGElement>('.mnode.here');
    if (!box || !target) return;
    const b = box.getBoundingClientRect();
    const t = target.getBoundingClientRect();
    box.scrollTop += t.top + t.height / 2 - (b.top + b.height * 0.62);
  }

  private combatView() {
    const run = this.run;
    const c = (this.frozen ?? run.combat)!;
    const content = this.content;
    const enemies = c.enemies
      .map((e, i) => {
        const def = content.enemies[e.def];
        const dead = e.hp <= 0;
        const move = def.moves[e.intent];
        const dmg = intentDamage(content, c, e);
        let intentNum = '';
        if (dmg.times > 0) intentNum = dmg.times > 1 ? `${dmg.per}×${dmg.times}` : `${dmg.per}`;
        const kind = move.intent;
        const icons = kind === 'attackDefend' ? INTENT_SVG.attack + INTENT_SVG.defend : kind === 'attackDebuff' ? INTENT_SVG.attack + INTENT_SVG.debuff : INTENT_SVG[kind];
        const target = this.selected !== null && !dead;
        return `<div class="enemy ${dead ? 'dead' : ''} ${target ? 'targetable' : ''} tier-${def.tier}" data-ei="${i}" ${dead ? '' : `data-enemy="${i}"`}>
          ${dead ? '' : `<div class="intent" data-tip="${tipAttr(moveTip(content, e.def, e.intent, dmg.per))}">${icons}<b>${intentNum}</b><span>${move.name}</span></div>`}
          <div class="eart pose-${this.enemyPoses[i] ?? 'idle'}">${this.enemyPicture(def, this.enemyPoses[i] ?? 'idle')}</div>
          <div class="ename">${def.name}${def.tier !== 'normal' ? `<em>${def.tier === 'boss' ? '보스' : '엘리트'}</em>` : ''}</div>
          ${this.hpBar(e.hp, e.maxHp, e.block, `e${i}`)}
          <div class="chips">${statusChips(e.st)}</div>
        </div>`;
      })
      .join('');
    const p = c.player;
    const hand = c.hand
      .map((inst, i) => {
        const v = cardView(content, inst);
        const playable = v.cost >= 0 && v.cost <= c.energy;
        const off = i - (c.hand.length - 1) / 2;
        return cardHtml(content, inst, { idx: i, playable, cls: this.selected === i ? 'selected' : '', keyHint: i < 10 ? String((i + 1) % 10) : '', style: `--o:${off.toFixed(2)};--o2:${(off * off).toFixed(2)}` });
      })
      .join('');
    const fan = c.hand.length;
    const logLines = (c.log ?? []).slice(-6).map((l) => `<div>${esc(l)}</div>`).join('');
    const bg = generatedArt('bg_combat');
    return `<div class="scene">${bg ? `<img class="gen-bg" src="${bg}" alt="">` : notebook ? notebookScene(this.run.floor, this.run.map.cols) : labScene(c.turn, this.run.floor, this.run.map.cols)}</div><div class="arena">
        <div class="clog">${logLines}</div>
        <div class="player ${this.selected !== null ? 'dim' : ''}">
          <div class="eart pose-${this.pose}">${this.playerPicture(this.pose)}</div>
          <div class="ename">${esc(run.content.params.playerName)}</div>
          ${this.hpBar(p.hp, p.maxHp, p.block, 'p')}
          <div class="chips">${statusChips(p.st)}</div>
        </div>
        <div class="enemies n${c.enemies.length}">${enemies}</div>
        ${this.frozen ? `<div class="banner ${c.over}">${c.over === 'won' ? '승리' : '쓰러짐'}</div>` : ''}
      </div>
      <div class="tray">
        ${energyOrb(c.energy, maxEnergy(run) + (p.st.philo ?? 0))}
        <div class="pile" title="뽑을 카드">뽑기<b>${c.draw.length}</b></div>
        <div class="hand" style="--n:${fan}">${hand}</div>
        <div class="pile" title="버린 카드">버림<b>${c.discard.length}</b></div>
        <button class="endturn" data-act="end">턴 종료<small>E</small></button>
      </div>
      <div class="turninfo">${c.turn}턴 · ${this.selected !== null ? '대상을 고르세요' : '카드를 누르거나 숫자키로 냅니다'}</div>`;
  }

  private hpBar(hp: number, max: number, block: number, key = '') {
    const pct = Math.max(0, (hp / max) * 100);
    const prev = key && this.hpPrev[key] !== undefined ? this.hpPrev[key] : pct;
    if (key) this.hpPrev[key] = pct;
    return `<div class="hpbar ${block > 0 ? 'blocked' : ''}"><div class="trail" style="width:${Math.max(prev, pct)}%" data-to="${pct}"></div><div class="fill" style="width:${pct}%"></div><span>${hp} / ${max}</span>${block > 0 ? `<div class="blk">${block}</div>` : ''}</div>`;
  }

  private rewardView() {
    const r = this.run.reward!;
    const relic = r.relic ? this.content.relics[r.relic] : null;
    return `<div class="center">
      <h2>전투 승리</h2>
      <p class="sub">골드 +${r.gold}${relic ? ` · 유물 <b>${relic.name}</b> 획득 — ${relic.text}` : ''}</p>
      <p class="sub">덱에 넣을 카드를 하나 고릅니다.</p>
      <div class="choices">${r.cards.map((id, i) => `<div class="choice" data-pick="${i}">${cardHtml(this.content, { id, up: false }, { cls: 'big' })}</div>`).join('')}</div>
      <button class="ghost" data-act="skip">건너뛰기</button>
    </div>`;
  }

  private restView() {
    const run = this.run;
    const heal = Math.floor((run.maxHp * run.content.params.restHealPct) / 100);
    const canHeal = restCanHeal(run);
    return `<div class="center">
      <h2>휴식 — 작은 증류기 옆</h2>
      <div class="options">
        <button class="opt" data-act="heal" ${canHeal ? '' : 'disabled'}>${icon('n_rest', '#f2b84b')}<b>쉬기</b><span>${canHeal ? `HP ${heal} 회복` : '플라스크 거치대 때문에 회복할 수 없습니다'}</span></button>
        <button class="opt" data-act="upgrade" ${run.deck.some((d) => upgradable(run, d)) ? '' : 'disabled'}>${icon('hammer', '#6bc8ff')}<b>정제</b><span>카드 1장 강화</span></button>
      </div>
    </div>`;
  }

  private shopView() {
    const run = this.run;
    const s = run.shop!;
    const cards = s.items
      .map((it, i) => {
        if (it.kind !== 'card') return '';
        return `<div class="shopitem ${it.sold ? 'sold' : ''} ${it.price > run.gold ? 'poor' : ''}" ${it.sold || it.price > run.gold ? '' : `data-act="buy:${i}"`}>${cardHtml(this.content, { id: it.id, up: false }, { price: it.price })}</div>`;
      })
      .join('');
    const relics = s.items
      .map((it, i) => {
        if (it.kind !== 'relic') return '';
        const r = this.content.relics[it.id];
        return `<div class="shoprelic ${it.sold ? 'sold' : ''} ${it.price > run.gold ? 'poor' : ''}" ${it.sold || it.price > run.gold ? '' : `data-act="buy:${i}"`} title="${esc(r.art)}">${icon(r.icon, '#f2b84b')}<div><b>${r.name}</b><span>${r.text}</span><em>${it.price} 골드</em></div></div>`;
      })
      .join('');
    return `<div class="center shop">
      <h2>상점 — 떠돌이 약재상</h2>
      <div class="shopcards">${cards}</div>
      <div class="shoprow">${relics}
        <div class="shoprelic ${s.removeUsed || run.gold < run.removeCost ? 'poor' : ''}" ${s.removeUsed || run.gold < run.removeCost ? '' : 'data-act="remove"'}>${icon('sludge', '#8a8f94')}<div><b>카드 제거</b><span>덱에서 카드 1장을 뺍니다</span><em>${s.removeUsed ? '사용함' : `${run.removeCost} 골드`}</em></div></div>
      </div>
      <button class="ghost" data-act="leave">나가기</button>
    </div>`;
  }

  private treasureView() {
    const id = this.run.treasure;
    const r = id ? this.content.relics[id] : null;
    return `<div class="center">
      <h2>보물 — 잠긴 시약장</h2>
      ${r ? `<div class="treasure">${icon(r.icon, '#f2b84b')}<b>${r.name}</b><span>${r.text}</span></div>` : '<p class="sub">비어 있습니다.</p>'}
      <button class="primary" data-act="leave">${r ? '가져가기' : '떠나기'}</button>
    </div>`;
  }

  private endView() {
    const run = this.run;
    const won = run.phase === 'won';
    const killer = run.killer ? this.content.enemies[run.killer].name : '';
    return `<div class="center">
      <h2>${won ? '실험 성공 — 대도가니를 식혔습니다' : '실험 실패'}</h2>
      <p class="sub">${won ? `남은 HP ${run.hp} · ` : `${run.floor + 1}층에서 ${killer}에게 쓰러졌습니다 · `}전투 턴 ${run.turns} · 덱 ${run.deck.length}장 · 시드 ${run.seed}</p>
      <button class="primary" data-act="newrun">새 판</button>
    </div>`;
  }

  private modalView() {
    if (!this.modal) return '';
    const run = this.run;
    const kind = this.modal.kind;
    const title = kind === 'upgrade' ? '강화할 카드를 고릅니다' : kind === 'remove' ? `뺄 카드를 고릅니다 (${run.removeCost} 골드)` : `덱 ${run.deck.length}장`;
    const cards = run.deck
      .map((d, i) => {
        if (kind === 'upgrade' && !upgradable(run, d)) return '';
        const shown = kind === 'upgrade' ? { id: d.id, up: true } : d;
        return `<div class="choice" ${kind === 'deck' ? '' : `data-deck="${i}"`}>${cardHtml(this.content, shown)}</div>`;
      })
      .join('');
    return `<div class="modal"><div class="modalbox"><div class="modalhead"><h3>${title}</h3><button class="ghost" data-act="close">닫기</button></div><div class="deckgrid">${cards}</div></div></div>`;
  }
}
