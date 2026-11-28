// Card / enemy / encounter editor. Edits are saved in this browser and, when the whole set
// is valid, handed to the game (next new run) and the balance lab (next simulation).

import { buildContent, defaultCards, defaultEncounters, defaultEnemies, defaultPlayer, LOCKED_CARDS, relicList, stripArt, validateCards, validateEnemies, validatePlayer } from '../engine/content';
import type { CardDef, CustomSet, Effect, EncounterDef, EnemyDef, EnemyEffect, IntentKind, PlayerDef, PoseArt, StatusId } from '../engine/types';
import { cardFxKind, effectSvg, ENEMY_BODIES, enemyArt, generatedArt, iconNames, localArt, moveFxKind, playerArt, poseArt, setLocalArt, spriteHtml } from './art';
import type { ArtItem } from './artgen';
import { encodeShare, makeShare, readShare, shareLink } from './share';
import type { Share, ShareParts } from './share';
import { cardHtml } from './game';
import { cardText, INTENT_NAME, RARITY_NAME, STATUS_NAME, TYPE_NAME } from './text';

const KEY = 'decklab.set.v1';

export interface FullSet {
  player: PlayerDef;
  cards: CardDef[];
  enemies: EnemyDef[];
  encounters: EncounterDef[];
}

function defaults(): FullSet {
  return { player: defaultPlayer(), cards: defaultCards(), enemies: defaultEnemies(), encounters: defaultEncounters() };
}

function load(): FullSet | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (Array.isArray(s.cards) && Array.isArray(s.enemies) && Array.isArray(s.encounters)) {
      if (!s.player) {
        // saved before the player part existed: the starting deck was a per-card count
        s.player = defaultPlayer();
        const counted = (s.cards as (CardDef & { startCount?: number })[]).filter((c) => c.startCount);
        if (counted.length) s.player.deck = counted.map((c) => ({ id: c.id, n: c.startCount! }));
      }
      for (const c of s.cards) delete c.startCount;
      return s;
    }
  } catch {
    /* storage unavailable or broken: start from the built-in set */
  }
  return null;
}

/** false when the browser refused (usually: storage full because of large pictures) */
function save(s: FullSet | null) {
  try {
    if (s) localStorage.setItem(KEY, JSON.stringify(s));
    else localStorage.removeItem(KEY);
    return true;
  } catch {
    return false;
  }
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const uid = (p: string) => `${p}_${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 2).toString(36)}`;

const STATUSES = Object.keys(STATUS_NAME) as StatusId[];
const CARD_FX: Record<Effect['k'], { label: string; make: () => Effect }> = {
  dmg: { label: '피해', make: () => ({ k: 'dmg', n: 6 }) },
  block: { label: '방어막', make: () => ({ k: 'block', n: 5 }) },
  draw: { label: '카드 뽑기', make: () => ({ k: 'draw', n: 1 }) },
  energy: { label: '에너지 얻기', make: () => ({ k: 'energy', n: 1 }) },
  apply: { label: '대상에게 상태', make: () => ({ k: 'apply', s: 'vuln', n: 2 }) },
  self: { label: '자신에게 상태', make: () => ({ k: 'self', s: 'str', n: 1 }) },
  heal: { label: 'HP 회복', make: () => ({ k: 'heal', n: 4 }) },
  loseHp: { label: 'HP 잃기', make: () => ({ k: 'loseHp', n: 2 }) },
  dmgPer: { label: '상태 1당 피해', make: () => ({ k: 'dmgPer', s: 'corrode', per: 2 }) },
  dmgBlock: { label: '방어막만큼 피해', make: () => ({ k: 'dmgBlock', pct: 100 }) },
  double: { label: '상태 두 배', make: () => ({ k: 'double', s: 'corrode' }) },
};
const ENEMY_FX: Record<EnemyEffect['k'], { label: string; make: () => EnemyEffect }> = {
  atk: { label: '공격', make: () => ({ k: 'atk', n: 6 }) },
  block: { label: '방어막', make: () => ({ k: 'block', n: 6 }) },
  blockAll: { label: '모든 적 방어막', make: () => ({ k: 'blockAll', n: 4 }) },
  buff: { label: '자신에게 상태', make: () => ({ k: 'buff', s: 'str', n: 2 }) },
  debuff: { label: '플레이어에게 상태', make: () => ({ k: 'debuff', s: 'weak', n: 1 }) },
  junk: { label: '찌꺼기 카드 넣기', make: () => ({ k: 'junk', id: 'sludge', n: 1 }) },
  heal: { label: 'HP 회복', make: () => ({ k: 'heal', n: 6 }) },
};
const POOL_NAME = { easy: '초반 전투 (1~3층)', hard: '후반 전투 (4층~)', elite: '엘리트', boss: '보스' } as const;
const TIER_NAME = { normal: '일반', elite: '엘리트', boss: '보스' } as const;
const BODY_NAME: Record<(typeof ENEMY_BODIES)[number], string> = { blob: '점액', wisp: '연기', flask: '플라스크', gear: '톱니', crystal: '유리 거미', moth: '나방', crab: '게', snake: '뱀', rat: '쥐', owl: '부엉이', knight: '기사', crucible: '도가니' };

function opts<T extends string>(list: readonly T[], cur: string, label: (v: T) => string) {
  return list.map((v) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${esc(label(v))}</option>`).join('');
}

function num(f: string, v: number | undefined, min = 0, max = 999, w = 58) {
  return `<input type="number" data-f="${f}" value="${v ?? ''}" min="${min}" max="${max}" style="width:${w}px">`;
}

function getPath(obj: unknown, path: string): unknown {
  return path.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], obj);
}

function setPath(obj: unknown, path: string, value: unknown) {
  const parts = path.split('.');
  let o = obj as Record<string, unknown>;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]] as Record<string, unknown>;
  o[parts[parts.length - 1]] = value;
}

/** sets (or with undefined, removes) a picture at a dotted path, creating parent objects */
function setArtPath(obj: object, path: string, value: PoseArt | undefined) {
  const parts = path.split('.');
  let o = obj as Record<string, unknown>;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!o[parts[i]] || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
    o = o[parts[i]] as Record<string, unknown>;
  }
  const last = parts[parts.length - 1];
  if (value) o[last] = value;
  else delete o[last];
}

function fxOnTargetLabel(kind: ReturnType<typeof moveFxKind>) {
  return kind === 'slash' || kind === 'debuff' || kind === 'curse' ? '플레이어 위에 재생' : '자기 위에 재생';
}

/** upload slot for one picture / sprite sheet: preview, upload, clear, frames and fps */
function artSlot(path: string, art: PoseArt | string | undefined, label: string, fallback: string, loop = false, small = false) {
  const a = poseArt(art);
  const ctl = a
    ? `<div class="sprctl"><label>프레임 <input type="number" min="1" max="64" value="${a.frames}" data-imgf="${path}|frames"></label><label>fps <input type="number" min="1" max="60" value="${a.fps}" data-imgf="${path}|fps"></label></div>
       <span class="muted">${a.frames > 1 ? `${a.frames}프레임 · ${(a.frames / a.fps).toFixed(2)}초${loop ? ' 반복' : ''}` : '한 장'}</span>`
    : `<span class="muted">${small ? '기본 이펙트' : '기본 그림'}</span>`;
  return `<div class="imgslot ${small ? 'small' : ''}"><div class="imgbox">${a ? spriteHtml(a, true) : fallback}</div><b>${label}</b>
    <div class="slotbtns"><label class="ghost small upl">${a ? '바꾸기' : '올리기'}<input type="file" multiple accept="image/png,image/jpeg,image/webp,image/gif" data-img="${path}" hidden></label>
    ${a ? `<button class="ghost small" data-a="img-clear" data-k="${path}">지우기</button>` : ''}</div>${ctl}</div>`;
}

export class EditorUI {
  set: FullSet;
  tab: 'player' | 'cards' | 'enemies' | 'encounters' = 'player';
  dialog: null | { kind: 'export'; name: string; parts: Record<keyof ShareParts, boolean>; images: boolean; link?: string } | { kind: 'import'; share: Share; mode: Record<keyof ShareParts, 'replace' | 'merge' | 'skip'> } = null;
  selCard = 0;
  pickQ = '';
  pickType: 'all' | 'attack' | 'skill' | 'power' = 'all';
  selEnemy = 0;
  errors: string[] = [];
  saveFailed = false;
  /** pictures in the browser changed (after an import) */
  onArtChanged: (() => void) | null = null;
  /** asks the art window to generate a picture from an item's description */
  onGenerateArt: ((it: ArtItem) => void) | null = null;
  isArtBusy: (id: string) => boolean = () => false;
  /** called with the set to use (or {} for the built-in content) whenever a valid edit is made */
  onApply: ((set: CustomSet) => void) | null = null;
  private timer = 0;

  constructor(public root: HTMLElement) {
    this.set = load() ?? defaults();
    this.errors = this.validate();
    root.addEventListener('click', (ev) => this.onClick(ev));
    root.addEventListener('change', (ev) => this.onChange(ev));
    root.addEventListener('input', (ev) => {
      const t = ev.target as HTMLInputElement;
      if (t.id !== 'pick-q') return;
      this.pickQ = t.value.trim();
      this.filterPicker();
    });
  }

  /** the set to hand to the game at start-up */
  current(): CustomSet {
    return this.errors.length || !load() ? {} : this.set;
  }

  isCustom() {
    return !!load() && !this.errors.length;
  }

  private validate() {
    return [...validatePlayer(this.set.player, this.set.cards), ...validateCards(this.set.cards), ...validateEnemies(this.set.enemies, this.set.encounters)];
  }

  private changed(rerender = true) {
    this.errors = this.validate();
    this.saveFailed = !save(this.set);
    if (rerender) this.render();
    clearTimeout(this.timer);
    if (!this.errors.length) this.timer = window.setTimeout(() => this.onApply?.(this.set), 250);
  }

  // ---------------------------------------------------------------------------
  // events

  private onChange(ev: Event) {
    const t = ev.target as HTMLInputElement | HTMLSelectElement;
    if (t.id === 'ed-import') return this.importFile(t as HTMLInputElement);
    if (t.dataset.dlg !== undefined) return this.onDialogChange(t);
    if (t.dataset.img !== undefined) return void this.uploadImage(t as HTMLInputElement);
    if (t.dataset.imgf !== undefined) {
      const [path, field] = t.dataset.imgf.split('|') as [string, 'frames' | 'fps'];
      const item = this.currentItem();
      const a = poseArt(getPath(item, path) as PoseArt | string | undefined);
      if (!item || !a) return;
      const max = field === 'frames' ? 64 : 60;
      const sheetW = a.fw * a.frames;
      a[field] = Math.max(1, Math.min(max, Math.round(Number(t.value) || 1)));
      if (field === 'frames') a.fw = Math.max(1, Math.round(sheetW / a.frames)); // same sheet, new frame width
      setArtPath(item, path, a);
      return this.changed();
    }
    if (t.id === 'pick-q') return;
    if (t.dataset.deck !== undefined) {
      const id = t.dataset.deck;
      const n = Math.max(0, Math.min(20, Number(t.value) || 0));
      const deck = this.set.player.deck;
      const row = deck.find((d) => d.id === id);
      if (row) row.n = n;
      else if (n > 0) deck.push({ id, n });
      this.set.player.deck = deck.filter((d) => d.n > 0);
      return this.changed();
    }
    if (t.dataset.deckAdd !== undefined) {
      if (t.value && !this.set.player.deck.some((d) => d.id === t.value)) this.set.player.deck.push({ id: t.value, n: 1 });
      return this.changed();
    }
    const item = this.tab === 'player' ? this.set.player : this.tab === 'cards' ? this.set.cards[this.selCard] : this.set.enemies[this.selEnemy];
    if (t.dataset.kind) {
      // effect type changed: replace the effect with that type's defaults
      const table = this.tab === 'cards' ? CARD_FX : ENEMY_FX;
      setPath(item, t.dataset.kind, (table as Record<string, { make: () => unknown }>)[t.value].make());
      return this.changed();
    }
    if (t.dataset.encPool !== undefined) {
      this.set.encounters[Number(t.dataset.encPool)].pool = t.value as EncounterDef['pool'];
      return this.changed();
    }
    if (t.dataset.encAdd !== undefined) {
      if (t.value) this.set.encounters[Number(t.dataset.encAdd)].enemies.push(t.value);
      return this.changed();
    }
    if (t.dataset.aiKind !== undefined && this.tab === 'enemies') {
      const e = item as EnemyDef;
      const moves = Object.keys(e.moves);
      e.ai = t.value === 'cycle' ? { kind: 'cycle', seq: moves.slice() } : { kind: 'weighted', w: Object.fromEntries(moves.map((m) => [m, 50])), noRepeat: true };
      return this.changed();
    }
    const f = t.dataset.f;
    if (!f || !item) return;
    let v: unknown = t.value;
    if (t instanceof HTMLInputElement && t.type === 'checkbox') v = t.checked;
    else if (t instanceof HTMLInputElement && (t.type === 'number' || t.type === 'range')) v = t.value === '' ? 0 : Number(t.value);
    if (f === 'first') v = t.value || undefined;
    setPath(item, f, v);
    this.changed(t.type !== 'text' || t.dataset.live === undefined);
  }

  private onClick(ev: MouseEvent) {
    const el = (ev.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
    if (!el) return;
    const a = el.dataset.a!;
    const d = el.dataset;
    const s = this.set;
    const card = s.cards[this.selCard];
    const enemy = s.enemies[this.selEnemy];
    switch (a) {
      case 'tab':
        this.tab = d.t as EditorUI['tab'];
        return this.render();
      case 'pick-card':
        this.selCard = Number(d.i);
        return this.render();
      case 'pick-enemy':
        this.selEnemy = Number(d.i);
        return this.render();
      case 'card-new':
        s.cards.push({ id: uid('c'), name: '새 카드', cost: 1, type: 'attack', rarity: 'common', target: 'enemy', fx: [{ k: 'dmg', n: 7 }], icon: 'flask', art: '' });
        this.selCard = s.cards.length - 1;
        return this.changed();
      case 'card-dup': {
        const c = JSON.parse(JSON.stringify(card)) as CardDef;
        c.id = uid('c');
        c.name += ' 복사';
        s.cards.splice(this.selCard + 1, 0, c);
        this.selCard++;
        return this.changed();
      }
      case 'card-del':
        if (LOCKED_CARDS.has(card.id)) return;
        s.cards.splice(this.selCard, 1);
        s.player.deck = s.player.deck.filter((x) => x.id !== card.id);
        this.selCard = Math.max(0, this.selCard - 1);
        return this.changed();
      case 'fx-add': {
        const list = getPath(card, d.l!) as Effect[];
        list.push(CARD_FX.dmg.make());
        return this.changed();
      }
      case 'fx-del':
        (getPath(card, d.l!) as Effect[]).splice(Number(d.i), 1);
        return this.changed();
      case 'up-toggle':
        if (card.up) delete card.up;
        else card.up = { fx: JSON.parse(JSON.stringify(card.fx)) };
        return this.changed();
      case 'enemy-new': {
        const id = uid('e');
        s.enemies.push({ id, name: '새 적', tier: 'normal', hp: [20, 24], moves: { m1: { name: '공격', intent: 'attack', fx: [{ k: 'atk', n: 6 }] } }, ai: { kind: 'cycle', seq: ['m1'] }, look: { body: 'blob', hue: Math.floor(Math.random() * 360), eyes: 2 }, art: '' });
        s.encounters.push({ id: uid('x'), pool: 'easy', enemies: [id] });
        this.selEnemy = s.enemies.length - 1;
        return this.changed();
      }
      case 'enemy-dup': {
        const e = JSON.parse(JSON.stringify(enemy)) as EnemyDef;
        e.id = uid('e');
        e.name += ' 복사';
        s.enemies.splice(this.selEnemy + 1, 0, e);
        this.selEnemy++;
        return this.changed();
      }
      case 'enemy-del': {
        const id = enemy.id;
        s.enemies.splice(this.selEnemy, 1);
        for (const enc of s.encounters) enc.enemies = enc.enemies.filter((x) => x !== id);
        s.encounters = s.encounters.filter((enc) => enc.enemies.length);
        this.selEnemy = Math.max(0, this.selEnemy - 1);
        return this.changed();
      }
      case 'move-add': {
        let k = 1;
        while (enemy.moves[`m${k}`]) k++;
        const id = `m${k}`;
        enemy.moves[id] = { name: '새 행동', intent: 'attack', fx: [{ k: 'atk', n: 6 }] };
        if (enemy.ai.kind === 'cycle') enemy.ai.seq.push(id);
        else enemy.ai.w[id] = 50;
        return this.changed();
      }
      case 'move-del': {
        const m = d.m!;
        if (Object.keys(enemy.moves).length <= 1) return;
        delete enemy.moves[m];
        const strip = (ai: EnemyDef['ai']) => {
          if (ai.kind === 'cycle') ai.seq = ai.seq.filter((x) => x !== m);
          else delete ai.w[m];
        };
        strip(enemy.ai);
        if (enemy.phase2) {
          strip(enemy.phase2.ai);
          if (enemy.phase2.enter === m) delete enemy.phase2.enter;
        }
        if (enemy.first === m) delete enemy.first;
        return this.changed();
      }
      case 'mfx-add':
        enemy.moves[d.m!].fx.push(ENEMY_FX.atk.make());
        return this.changed();
      case 'mfx-del':
        enemy.moves[d.m!].fx.splice(Number(d.i), 1);
        return this.changed();
      case 'seq-add':
        if (enemy.ai.kind === 'cycle') enemy.ai.seq.push(Object.keys(enemy.moves)[0]);
        return this.changed();
      case 'seq-del':
        if (enemy.ai.kind === 'cycle') enemy.ai.seq.splice(Number(d.i), 1);
        return this.changed();
      case 'enc-new':
        s.encounters.push({ id: uid('x'), pool: 'hard', enemies: [s.enemies.find((e) => e.tier === 'normal')?.id ?? s.enemies[0].id] });
        return this.changed();
      case 'enc-del':
        s.encounters.splice(Number(d.i), 1);
        return this.changed();
      case 'enc-rm':
        s.encounters[Number(d.i)].enemies.splice(Number(d.j), 1);
        return this.changed();
      case 'reset':
        if (!confirm('카드·적·조우를 모두 처음 값으로 되돌립니다. 지금까지 고친 내용은 사라집니다.')) return;
        this.set = defaults();
        save(null);
        this.errors = [];
        this.selCard = 0;
        this.selEnemy = 0;
        this.render();
        this.onApply?.({});
        return;
      case 'export':
        this.dialog = { kind: 'export', name: this.set.player.name, parts: { player: true, cards: true, enemies: true, art: Object.keys(localArt()).length > 0 }, images: true };
        return this.render();
      case 'dlg-close':
        this.dialog = null;
        return this.render();
      case 'exp-file':
        return this.exportFile();
      case 'exp-link':
        return void this.exportLink();
      case 'exp-copy': {
        const inp = this.root.querySelector<HTMLInputElement>('#ed-link');
        if (inp) {
          inp.select();
          navigator.clipboard?.writeText(inp.value).catch(() => document.execCommand('copy'));
          el.textContent = '복사했습니다';
        }
        return;
      }
      case 'imp-apply':
        return this.applyImport();
      case 'pick-add':
      case 'pick-sub': {
        const deck = s.player.deck;
        const row = deck.find((x) => x.id === d.id);
        const n = Math.max(0, Math.min(20, (row?.n ?? 0) + (a === 'pick-add' ? 1 : -1)));
        if (row) row.n = n;
        else if (n > 0) deck.push({ id: d.id!, n });
        s.player.deck = deck.filter((x) => x.n > 0);
        return this.changed();
      }
      case 'pf':
        this.pickType = d.t as EditorUI['pickType'];
        return this.render();
      case 'gen-art': {
        const item = this.tab === 'cards' ? card : enemy;
        if (!item) return;
        this.onGenerateArt?.({ id: item.id, kind: this.tab === 'cards' ? 'card' : 'enemy', name: item.name, art: item.art });
        return this.render();
      }
      case 'img-clear': {
        const item = this.currentItem();
        if (item) setArtPath(item, d.k!, undefined);
        return this.changed();
      }
      case 'deck-rm':
        s.player.deck = s.player.deck.filter((x) => x.id !== d.id);
        return this.changed();
      case 'import':
        this.root.querySelector<HTMLInputElement>('#ed-import')!.click();
        return;
    }
  }

  private async importFile(input: HTMLInputElement) {
    const file = input.files?.[0];
    if (!file) return;
    try {
      this.openImport(readShare(JSON.parse(await file.text())));
    } catch (err) {
      alert(`가져오지 못했습니다: ${(err as Error).message}`);
    }
    input.value = '';
  }

  // ---------------------------------------------------------------------------
  // rendering

  render() {
    const listScroll = this.root.querySelector('.edlist')?.scrollTop ?? 0;
    const formScroll = this.root.querySelector('.edform')?.scrollTop ?? 0;
    const status = this.errors.length
      ? `<div class="edstatus bad"><b>적용 안 됨</b> — 고칠 것 ${this.errors.length}개:<ul>${this.errors.slice(0, 6).map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`
      : this.saveFailed
        ? `<div class="edstatus bad"><b>브라우저에 저장하지 못했습니다</b> — 저장 공간(보통 5MB)이 모자랍니다. 큰 그림이나 프레임이 많은 스프라이트를 줄이거나 지우고, 내보내기로 파일을 남겨 두세요. 지금 화면의 내용은 이 창을 닫기 전까지 적용됩니다.</div>`
        : `<div class="edstatus ok">${load() ? '고친 내용이 적용되었습니다. 다음 새 판과 다음 시뮬레이션부터 씁니다.' : '처음 값입니다. 고치면 자동으로 저장되고 적용됩니다.'}</div>`;
    const tabs = (['player', 'cards', 'enemies', 'encounters'] as const)
      .map((t) => `<button data-a="tab" data-t="${t}" class="${this.tab === t ? 'on' : ''}">${{ player: '플레이어', cards: `카드 ${this.set.cards.filter((c) => !LOCKED_CARDS.has(c.id)).length}`, enemies: `적 ${this.set.enemies.length}`, encounters: `조우 ${this.set.encounters.length}` }[t]}</button>`)
      .join('');
    let body = '';
    if (this.tab === 'player') body = this.playerView();
    else if (this.tab === 'cards') body = this.cardsView();
    else if (this.tab === 'enemies') body = this.enemiesView();
    else body = this.encountersView();
    this.root.innerHTML = `<div class="edhead">
        <div><h2>플레이어·카드·적 편집</h2><p>추가·삭제·수치 변경은 이 브라우저에 저장되고, 게임과 밸런스 실험실이 같은 내용을 씁니다. 내보내기로 파일이나 링크를 만들어 다른 사람과 나눌 수 있습니다.</p></div>
        <div class="edbtns"><button class="primary" data-a="export">내보내기·공유</button><button class="ghost" data-a="import">파일 가져오기</button><button class="ghost" data-a="reset">처음 값으로</button><input type="file" id="ed-import" accept="application/json" hidden></div>
      </div>
      ${status}
      <div class="edtabs">${tabs}</div>
      ${body}${this.dialogView()}`;
    const l = this.root.querySelector('.edlist');
    const f = this.root.querySelector('.edform');
    if (l) l.scrollTop = listScroll;
    if (f) f.scrollTop = formScroll;
  }

  private fxRows(list: Effect[], listPath: string) {
    return list
      .map((fx, i) => {
        const p = `${listPath}.${i}`;
        let fields = '';
        if ('s' in fx) fields += `<select data-f="${p}.s">${opts(STATUSES, fx.s, (v) => STATUS_NAME[v])}</select>`;
        if ('n' in fx) fields += num(`${p}.n`, fx.n, 0, 999);
        if (fx.k === 'dmg') fields += `<span class="x">×</span>${num(`${p}.times`, fx.times ?? 1, 1, 10, 48)}<span class="u">번</span>`;
        if (fx.k === 'dmgPer') fields += `<span class="u">1당</span>${num(`${p}.per`, fx.per, 0, 99)}`;
        if (fx.k === 'dmgBlock') fields += `${num(`${p}.pct`, fx.pct, 0, 500)}<span class="u">%</span>`;
        return `<div class="fxrow"><select data-kind="${p}">${opts(Object.keys(CARD_FX) as Effect['k'][], fx.k, (v) => CARD_FX[v].label)}</select>${fields}<button class="del" data-a="fx-del" data-l="${listPath}" data-i="${i}" title="효과 삭제">×</button></div>`;
      })
      .join('');
  }

  private cardsView() {
    const s = this.set;
    if (this.selCard >= s.cards.length) this.selCard = 0;
    const content = buildContent([], { cards: s.cards });
    const list = s.cards
      .map((c, i) => {
        const n = s.player.deck.find((x) => x.id === c.id)?.n ?? 0;
        return `<button class="edrow ${i === this.selCard ? 'on' : ''} t-${c.type}" data-a="pick-card" data-i="${i}"><span class="ec">${c.type === 'junk' ? '–' : c.cost}</span><span class="en">${esc(c.name)}</span><span class="er">${RARITY_NAME[c.rarity]}${n ? ` · 시작 덱 ${n}` : ''}</span></button>`;
      })
      .join('');
    const c = s.cards[this.selCard];
    if (!c) return `<div class="edbody"><div class="edlist">${list}<button class="ghost" data-a="card-new">+ 새 카드</button></div></div>`;
    const locked = LOCKED_CARDS.has(c.id);
    const preview = `<div class="edprev">${cardHtml(content, { id: c.id, up: false }, { cls: 'big' })}${c.up ? `<div class="uplbl">강화하면</div>${cardHtml(content, { id: c.id, up: true }, {})}` : ''}</div>`;
    const form = locked
      ? `<p class="muted">적이 덱에 넣는 찌꺼기 카드라서 지울 수 없고 효과도 없습니다. 이름과 그림 설명만 바꿀 수 있습니다.</p>
         <div class="fgrid"><label>이름 <input type="text" data-f="name" value="${esc(c.name)}"></label><label class="wide">그림 설명 <input type="text" data-f="art" value="${esc(c.art)}"></label></div>`
      : `<div class="fgrid">
          <label>이름 <input type="text" data-f="name" value="${esc(c.name)}" maxlength="16"></label>
          <label>비용 ${num('cost', c.cost, 0, 9)}</label>
          <label>종류 <select data-f="type">${opts(['attack', 'skill', 'power'] as const, c.type, (v) => TYPE_NAME[v])}</select></label>
          <label>희귀도 <select data-f="rarity">${opts(['starter', 'common', 'uncommon', 'rare'] as const, c.rarity, (v) => RARITY_NAME[v] + (v === 'starter' ? ' (보상에 안 나옴)' : ''))}</select></label>
          <label>대상 <select data-f="target">${opts(['enemy', 'all', 'self'] as const, c.target, (v) => ({ enemy: '적 하나', all: '모든 적', self: '자신' })[v])}</select></label>
          <label>시작 덱 장수 <input type="number" data-deck="${c.id}" value="${s.player.deck.find((x) => x.id === c.id)?.n ?? 0}" min="0" max="20" style="width:58px"></label>
          <label class="chk"><input type="checkbox" data-f="exhaust" ${c.exhaust ? 'checked' : ''}> 내면 소멸</label>
          <label>아이콘 <select data-f="icon">${opts(iconNames(), c.icon, (v) => v)}</select></label>
          <label class="wide">그림 설명 <span class="inline"><input type="text" data-f="art" value="${esc(c.art)}" placeholder="예: 푸른 불꽃이 튀는 유리 플라스크">${this.genButton(c.id)}</span></label>
        </div>
        <h4>효과 <small>위에서부터 차례로 일어납니다</small></h4>
        ${this.fxRows(c.fx, 'fx')}
        <button class="ghost small" data-a="fx-add" data-l="fx">+ 효과 추가</button>
        <h4>이펙트 <small>카드를 낼 때 ${c.type === 'attack' || cardFxKind(c) === 'debuff' ? '대상 적' : '플레이어'} 위에 한 번 재생합니다. 그림 한 장이나 스프라이트를 올리고, 없으면 기본 이펙트를 씁니다</small></h4>
        <div class="imgslots">${artSlot('fxArt', c.fxArt, '카드 이펙트', effectSvg(cardFxKind(c)), false, true)}</div>
        <h4>강화 <small>휴식에서 정제하면 바뀌는 값</small></h4>
        <label class="chk"><input type="checkbox" data-a="up-toggle" ${c.up ? 'checked' : ''}> 강화할 수 있음</label>
        ${c.up ? `<div class="fgrid"><label>강화 비용 ${num('up.cost', c.up.cost ?? c.cost, 0, 9)}</label></div>${this.fxRows(c.up.fx ?? (c.up.fx = JSON.parse(JSON.stringify(c.fx))), 'up.fx')}<button class="ghost small" data-a="fx-add" data-l="up.fx">+ 강화 효과 추가</button>` : ''}`;
    return `<div class="edbody">
      <div class="edlist">${list}<div class="edlistbtns"><button class="ghost" data-a="card-new">+ 새 카드</button></div></div>
      <div class="edform"><div class="edformhead"><h3>${esc(c.name)}</h3><span class="muted">id ${c.id}</span><span class="sp"></span><button class="ghost small" data-a="card-dup">복제</button>${locked ? '' : '<button class="ghost small danger" data-a="card-del">삭제</button>'}</div>${form}</div>
      ${preview}
    </div>`;
  }

  private enemiesView() {
    const s = this.set;
    if (this.selEnemy >= s.enemies.length) this.selEnemy = 0;
    const list = s.enemies
      .map((e, i) => `<button class="edrow ${i === this.selEnemy ? 'on' : ''}" data-a="pick-enemy" data-i="${i}"><span class="ei">${enemyArt(e)}</span><span class="en">${esc(e.name)}</span><span class="er">${TIER_NAME[e.tier]} · HP ${e.hp[0]}~${e.hp[1]}</span></button>`)
      .join('');
    const e = s.enemies[this.selEnemy];
    if (!e) return `<div class="edbody"><div class="edlist">${list}<button class="ghost" data-a="enemy-new">+ 새 적</button></div></div>`;
    const moveIds = Object.keys(e.moves);
    const moves = moveIds
      .map((m) => {
        const mv = e.moves[m];
        const fxs = mv.fx
          .map((fx, i) => {
            const p = `moves.${m}.fx.${i}`;
            let fields = '';
            if ('s' in fx) fields += `<select data-f="${p}.s">${opts(STATUSES, fx.s, (v) => STATUS_NAME[v])}</select>`;
            fields += num(`${p}.n`, fx.n, 0, 999);
            if (fx.k === 'atk') fields += `<span class="x">×</span>${num(`${p}.times`, fx.times ?? 1, 1, 10, 48)}<span class="u">번</span>`;
            if (fx.k === 'junk') fields += '<span class="u">장</span>';
            return `<div class="fxrow"><select data-kind="${p}">${opts(Object.keys(ENEMY_FX) as EnemyEffect['k'][], fx.k, (v) => ENEMY_FX[v].label)}</select>${fields}<button class="del" data-a="mfx-del" data-m="${m}" data-i="${i}" title="효과 삭제">×</button></div>`;
          })
          .join('');
        return `<div class="move">
          <div class="movehead"><input type="text" data-f="moves.${m}.name" value="${esc(mv.name)}" maxlength="12"><select data-f="moves.${m}.intent">${opts(Object.keys(INTENT_NAME) as IntentKind[], mv.intent, (v) => `표시: ${INTENT_NAME[v]}`)}</select>
          ${e.ai.kind === 'weighted' ? `<label>확률 ${num(`ai.w.${m}`, e.ai.w[m] ?? 0, 0, 999, 56)}</label>` : ''}<span class="sp"></span><button class="ghost small danger" data-a="move-del" data-m="${m}" ${moveIds.length <= 1 ? 'disabled' : ''}>행동 삭제</button></div>
          ${fxs}<button class="ghost small" data-a="mfx-add" data-m="${m}">+ 효과</button>
          <div class="movefx">${artSlot(`moves.${m}.fxArt`, mv.fxArt, `이펙트 (${fxOnTargetLabel(moveFxKind(mv))})`, effectSvg(moveFxKind(mv)), false, true)}</div>
        </div>`;
      })
      .join('');
    const seq =
      e.ai.kind === 'cycle'
        ? `<div class="seq">${e.ai.seq.map((m, i) => `<span class="step"><b>${i + 1}</b><select data-f="ai.seq.${i}">${opts(moveIds, m, (v) => e.moves[v].name)}</select><button class="del" data-a="seq-del" data-i="${i}">×</button></span>`).join('<span class="arrow">→</span>')}<button class="ghost small" data-a="seq-add">+ 단계</button></div>`
        : `<label class="chk"><input type="checkbox" data-f="ai.noRepeat" ${e.ai.noRepeat ? 'checked' : ''}> 같은 행동을 두 번 연속 하지 않음</label>`;
    const appears = s.encounters.filter((x) => x.enemies.includes(e.id)).map((x) => POOL_NAME[x.pool]);
    return `<div class="edbody">
      <div class="edlist">${list}<div class="edlistbtns"><button class="ghost" data-a="enemy-new">+ 새 적</button></div></div>
      <div class="edform"><div class="edformhead"><h3>${esc(e.name)}</h3><span class="muted">id ${e.id}</span><span class="sp"></span><button class="ghost small" data-a="enemy-dup">복제</button><button class="ghost small danger" data-a="enemy-del">삭제</button></div>
        <div class="fgrid">
          <label>이름 <input type="text" data-f="name" value="${esc(e.name)}" maxlength="12"></label>
          <label>등급 <select data-f="tier">${opts(['normal', 'elite', 'boss'] as const, e.tier, (v) => TIER_NAME[v])}</select></label>
          <label>HP (최소 ~ 최대) <span class="inline">${num('hp.0', e.hp[0], 1, 9999, 70)} ~ ${num('hp.1', e.hp[1], 1, 9999, 70)}</span></label>
          <label>모양 <select data-f="look.body">${opts(ENEMY_BODIES, e.look.body, (v) => BODY_NAME[v])}</select></label>
          <label>색 <input type="range" data-f="look.hue" min="0" max="359" value="${e.look.hue}"></label>
          <label>눈 ${num('look.eyes', e.look.eyes, 1, 4, 48)}</label>
          <label class="wide">그림 설명 <span class="inline"><input type="text" data-f="art" value="${esc(e.art)}" placeholder="예: 등에 톱니바퀴가 달린 거대한 두꺼비">${this.genButton(e.id)}</span></label>
        </div>
        <h4>그림·스프라이트 <small>올리지 않으면 코드로 그린 적이 공격할 때 앞으로 튀어나오고, 맞을 때 뒤로 밀립니다</small></h4>
        <div class="imgslots">${artSlot('images.idle', e.images?.idle, '기본', enemyArt(e), true)}${artSlot('images.attack', e.images?.attack, '행동할 때', enemyArt(e))}${artSlot('images.hit', e.images?.hit, '피격 (피해를 받을 때)', enemyArt(e))}</div>
        <p class="muted">나오는 곳: ${appears.length ? appears.join(', ') : '<b class="warn">어느 조우에도 없어서 게임에 나오지 않습니다 — 조우 탭에서 넣습니다</b>'}</p>
        <h4>행동</h4>${moves}<button class="ghost small" data-a="move-add">+ 행동 추가</button>
        <h4>행동 고르는 방식</h4>
        <div class="fgrid"><label>방식 <select data-ai-kind>${opts(['cycle', 'weighted'] as const, e.ai.kind, (v) => (v === 'cycle' ? '정한 순서대로 반복' : '확률로 고르기'))}</select></label>
          <label>첫 턴 행동 <select data-f="first"><option value="">방식대로</option>${opts(moveIds, e.first ?? '', (v) => e.moves[v].name)}</select></label></div>
        ${seq}
        ${e.phase2 ? '<p class="muted">HP가 절반 아래로 내려가면 쓰는 2단계 행동 순서는 그대로 유지됩니다.</p>' : ''}
      </div>
      <div class="edprev enemyprev">${e.images?.idle ? `<div class="prevbox">${spriteHtml(e.images.idle, true)}</div>` : enemyArt(e)}<b>${esc(e.name)}</b><span>${TIER_NAME[e.tier]} · HP ${e.hp[0]}~${e.hp[1]}</span></div>
    </div>`;
  }

  private playerView() {
    const p = this.set.player;
    const names = new Map(this.set.cards.map((c) => [c.id, c.name]));
    const total = p.deck.reduce((n, d) => n + d.n, 0);
    const deck = p.deck
      .map((d) => `<div class="deckrow"><span class="${names.has(d.id) ? '' : 'warn'}">${esc(names.get(d.id) ?? `${d.id} (없는 카드)`)}</span><input type="number" data-deck="${esc(d.id)}" value="${d.n}" min="0" max="20" style="width:58px"><span class="u">장</span><button class="del" data-a="deck-rm" data-id="${esc(d.id)}">×</button></div>`)
      .join('');
    const content = buildContent([], { cards: this.set.cards });
    const picker = this.set.cards
      .filter((c) => !LOCKED_CARDS.has(c.id))
      .map((c) => {
        const n = p.deck.find((d) => d.id === c.id)?.n ?? 0;
        const hidden = (this.pickType !== 'all' && c.type !== this.pickType) || (this.pickQ && !c.name.toLowerCase().includes(this.pickQ.toLowerCase()));
        return `<div class="ptile t-${c.type} ${n ? 'in' : ''}" data-a="pick-add" data-id="${esc(c.id)}" data-type="${c.type}" data-name="${esc(c.name)}" ${hidden ? 'style="display:none"' : ''} title="누르면 1장 넣기">
          <span class="pc">${c.cost}</span><b>${esc(c.name)}</b><small>${cardText(content, { id: c.id, up: false })}</small>
          ${n ? `<span class="pn">×${n}</span><button class="psub" data-a="pick-sub" data-id="${esc(c.id)}" title="1장 빼기">−</button>` : ''}
        </div>`;
      })
      .join('');
    const slots =
      artSlot('images.idle', p.images?.idle, '기본', playerArt(p.hue, 'idle'), true) +
      artSlot('images.attack', p.images?.attack, '타격 (공격 카드를 낼 때)', playerArt(p.hue, 'attack')) +
      artSlot('images.hit', p.images?.hit, '피격 (피해를 받을 때)', playerArt(p.hue, 'hit'));
    const relics = relicList();
    return `<div class="edbody playerform">
      <div class="edform">
        <div class="edformhead"><h3>${esc(p.name)}</h3><span class="muted">게임에서 조작하는 캐릭터</span></div>
        <div class="fgrid">
          <label>이름 <input type="text" data-f="name" value="${esc(p.name)}" maxlength="12"></label>
          <label>최대 HP ${num('hp', p.hp, 1, 999, 70)}</label>
          <label>턴마다 에너지 ${num('energy', p.energy, 1, 10)}</label>
          <label>턴마다 뽑는 카드 ${num('handSize', p.handSize, 1, 10)}</label>
          <label>시작 골드 ${num('gold', p.gold, 0, 9999, 70)}</label>
          <label>휴식 회복 (최대 HP의 %) ${num('restHealPct', p.restHealPct, 0, 100)}</label>
          <label class="wide">시작 유물 <select data-f="relic"><option value="">없음</option>${relics.map((r) => `<option value="${r.id}" ${r.id === p.relic ? 'selected' : ''}>${esc(r.name)} — ${esc(r.text)}</option>`).join('')}</select></label>
          <label>망토 색 <input type="range" data-f="hue" min="0" max="359" value="${p.hue}"></label>
        </div>
        <h4>그림·스프라이트 <small>한 장, 프레임을 가로로 이어 붙인 스프라이트 시트, 또는 프레임 파일 여러 개(파일 이름 순서)를 올립니다. 프레임은 높이 320px 이하로 줄여 저장합니다. 올리지 않으면 코드로 그린 그림을 씁니다</small></h4>
        <div class="imgslots">${slots}</div>
        <h4>시작 덱 <small>${total}장 · 카드를 누르면 1장 넣고, −로 1장 뺍니다</small></h4>
        <div class="decklist">${deck || '<span class="warn">비어 있습니다</span>'}</div>
        <div class="pickbar"><input type="text" id="pick-q" placeholder="카드 이름 찾기" value="${esc(this.pickQ)}">${(['all', 'attack', 'skill', 'power'] as const).map((t) => `<button class="ghost small ${this.pickType === t ? 'on' : ''}" data-a="pf" data-t="${t}">${t === 'all' ? '전체' : TYPE_NAME[t]}</button>`).join('')}</div>
        <div class="picker">${picker}</div>
      </div>
      <div class="edprev enemyprev">${p.images?.idle ? `<div class="prevbox">${spriteHtml(p.images.idle, true)}</div>` : playerArt(p.hue)}<b>${esc(p.name)}</b><span>HP ${p.hp} · 에너지 ${p.energy} · 카드 ${p.handSize}장 · 덱 ${total}장</span></div>
    </div>`;
  }

  private currentItem(): object | undefined {
    if (this.tab === 'player') return this.set.player;
    if (this.tab === 'cards') return this.set.cards[this.selCard];
    if (this.tab === 'enemies') return this.set.enemies[this.selEnemy];
    return undefined;
  }

  private genButton(id: string) {
    const busy = this.isArtBusy(id);
    return `<button class="ghost small nowrap" data-a="gen-art" ${busy ? 'disabled' : ''} title="그림 설명 문장으로 그림을 만듭니다 (로컬 개발 서버 + Cursor API Key)">${busy ? '만드는 중…' : generatedArt(id) ? '설명으로 다시 생성' : '이 설명으로 그림 생성'}</button>`;
  }

  private filterPicker() {
    const q = this.pickQ.toLowerCase();
    this.root.querySelectorAll<HTMLElement>('.ptile').forEach((el) => {
      const okType = this.pickType === 'all' || el.dataset.type === this.pickType;
      const okText = !q || (el.dataset.name ?? '').toLowerCase().includes(q);
      el.style.display = okType && okText ? '' : 'none';
    });
  }

  /**
   * One file: a single picture, or a sprite sheet whose frames sit side by side
   * (frame count guessed from width / height, editable afterwards).
   * Several files: frames in file-name order, joined into one sheet.
   * Frames are shrunk to at most 320 px tall and stored as a webp data URL.
   */
  private async uploadImage(input: HTMLInputElement) {
    const files = [...(input.files ?? [])].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const path = input.dataset.img!;
    const item = this.currentItem();
    const isFx = path.endsWith('fxArt');
    const maxH = isFx ? 256 : 320;
    if (!files.length || !item) return;
    try {
      const bmps = await Promise.all(files.map((f) => createImageBitmap(f)));
      let frames: number;
      let fw: number;
      let fh: number;
      const cv = document.createElement('canvas');
      const g = cv.getContext('2d')!;
      if (bmps.length === 1) {
        const b = bmps[0];
        frames = b.width >= b.height * 1.5 ? Math.max(1, Math.round(b.width / b.height)) : 1;
        const scale = Math.min(1, maxH / (frames > 1 ? b.height : Math.max(b.width, b.height)), 8192 / b.width);
        cv.width = Math.max(1, Math.round(b.width * scale));
        cv.height = Math.max(1, Math.round(b.height * scale));
        g.drawImage(b, 0, 0, cv.width, cv.height);
        fw = cv.width / frames;
        fh = cv.height;
      } else {
        frames = Math.min(64, bmps.length);
        fh = Math.min(maxH, Math.max(...bmps.map((b) => b.height)));
        fw = Math.round(Math.max(...bmps.map((b) => (b.width * fh) / b.height)));
        fw = Math.min(fw, Math.floor(8192 / frames));
        cv.width = fw * frames;
        cv.height = fh;
        bmps.slice(0, frames).forEach((b, i) => {
          const s = Math.min(fw / b.width, fh / b.height);
          const w = b.width * s;
          const h = b.height * s;
          g.drawImage(b, i * fw + (fw - w) / 2, fh - h, w, h);
        });
      }
      let url = cv.toDataURL('image/webp', 0.85);
      if (!url.startsWith('data:image/webp')) url = cv.toDataURL('image/png');
      const old = poseArt(getPath(item, path) as PoseArt | undefined);
      setArtPath(item, path, { src: url, frames, fps: old?.fps ?? (path.endsWith('idle') ? 6 : isFx ? 14 : 12), fw: Math.round(fw), fh: Math.round(fh) });
      this.changed();
    } catch (err) {
      alert(`그림을 읽지 못했습니다: ${(err as Error).message}`);
    }
    input.value = '';
  }

  // ---------------------------------------------------------------------------
  // export / import

  private shareParts(): ShareParts {
    const d = this.dialog;
    if (!d || d.kind !== 'export') return {};
    const parts: ShareParts = {};
    const s = JSON.parse(JSON.stringify(this.set)) as FullSet;
    const src = d.images ? s : (stripArt(s) as FullSet);
    if (d.parts.player) parts.player = src.player;
    if (d.parts.cards) parts.cards = src.cards;
    if (d.parts.enemies) parts.enemies = { enemies: src.enemies, encounters: s.encounters };
    if (d.parts.art) {
      const art = localArt();
      if (Object.keys(art).length) parts.art = art;
    }
    return JSON.parse(JSON.stringify(parts));
  }

  private exportFile() {
    const d = this.dialog;
    if (!d || d.kind !== 'export') return;
    const parts = this.shareParts();
    if (!Object.keys(parts).length) return;
    const blob = new Blob([JSON.stringify(makeShare(d.name, parts), null, 2)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    const tag = (['player', 'cards', 'enemies', 'art'] as const).filter((k) => parts[k]).join('-');
    link.download = `decklab-${tag}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  private async exportLink() {
    const d = this.dialog;
    if (!d || d.kind !== 'export') return;
    const parts = this.shareParts();
    if (!Object.keys(parts).length) return;
    d.link = shareLink(await encodeShare(makeShare(d.name, parts)));
    this.render();
  }

  /** shows what a share holds and lets the user pick, per part, replace / merge / skip */
  openImport(share: Share) {
    this.dialog = {
      kind: 'import',
      share,
      mode: { player: share.parts.player ? 'replace' : 'skip', cards: share.parts.cards ? 'merge' : 'skip', enemies: share.parts.enemies ? 'merge' : 'skip', art: share.parts.art ? 'merge' : 'skip' },
    };
    this.render();
  }

  private onDialogChange(t: HTMLInputElement | HTMLSelectElement) {
    const d = this.dialog;
    if (!d) return;
    const key = t.dataset.dlg!;
    if (d.kind === 'export') {
      if (key === 'name') d.name = t.value;
      else if (key === 'images') d.images = (t as HTMLInputElement).checked;
      else d.parts[key as keyof ShareParts] = (t as HTMLInputElement).checked;
      d.link = undefined;
    } else {
      d.mode[key as keyof ShareParts] = t.value as 'replace' | 'merge' | 'skip';
    }
    this.render();
  }

  private applyImport() {
    const d = this.dialog;
    if (!d || d.kind !== 'import') return;
    const p = JSON.parse(JSON.stringify(d.share.parts)) as ShareParts;
    const s = this.set;
    const mergeById = <T extends { id: string }>(mine: T[], theirs: T[]) => {
      const out = mine.slice();
      for (const t of theirs) {
        const i = out.findIndex((x) => x.id === t.id);
        if (i >= 0) out[i] = t;
        else out.push(t);
      }
      return out;
    };
    if (p.player && d.mode.player !== 'skip') s.player = p.player;
    if (p.cards && d.mode.cards === 'replace') s.cards = p.cards;
    if (p.cards && d.mode.cards === 'merge') s.cards = mergeById(s.cards, p.cards);
    if (p.enemies && d.mode.enemies === 'replace') {
      s.enemies = p.enemies.enemies;
      s.encounters = p.enemies.encounters;
    }
    if (p.enemies && d.mode.enemies === 'merge') {
      s.enemies = mergeById(s.enemies, p.enemies.enemies);
      s.encounters = mergeById(s.encounters, p.enemies.encounters);
    }
    if (p.art && d.mode.art !== 'skip') {
      if (d.mode.art === 'replace') for (const id of Object.keys(localArt())) setLocalArt(id, null);
      for (const [id, url] of Object.entries(p.art)) setLocalArt(id, url);
      this.onArtChanged?.();
    }
    this.dialog = null;
    this.selCard = 0;
    this.selEnemy = 0;
    this.changed();
  }

  private dialogView() {
    const d = this.dialog;
    if (!d) return '';
    const s = this.set;
    if (d.kind === 'export') {
      const row = (k: keyof ShareParts, title: string, info: string) => `<label class="partrow"><input type="checkbox" data-dlg="${k}" ${d.parts[k] ? 'checked' : ''}><b>${title}</b><span>${info}</span></label>`;
      const any = d.parts.player || d.parts.cards || d.parts.enemies || d.parts.art;
      const artN = Object.keys(localArt()).length;
      const deckN = s.player.deck.reduce((n, x) => n + x.n, 0);
      const hasArt =
        (d.parts.player && !!s.player.images && Object.values(s.player.images).some(Boolean)) ||
        (d.parts.cards && s.cards.some((c) => c.fxArt)) ||
        (d.parts.enemies && s.enemies.some((e) => e.images || Object.values(e.moves).some((m) => m.fxArt)));
      return `<div class="eddialog"><div class="modalbox">
        <div class="modalhead"><h3>내보내기·공유</h3><button class="ghost" data-a="dlg-close">닫기</button></div>
        <p class="muted">나눌 부분만 고릅니다. 받는 사람은 부분마다 자기 것과 바꿀지, 합칠지, 뺄지 고를 수 있습니다. 예: 플레이어와 카드만 보내면 받는 사람이 자기 적과 싸워 볼 수 있습니다.</p>
        <label class="field2">이름 <input type="text" data-dlg="name" value="${esc(d.name)}" maxlength="30"></label>
        ${row('player', '플레이어', `${esc(s.player.name)} · HP ${s.player.hp} · 에너지 ${s.player.energy} · 시작 덱 ${deckN}장`)}
        ${row('cards', '카드', `${s.cards.filter((c) => !LOCKED_CARDS.has(c.id)).length}장`)}
        ${row('enemies', '적·조우', `적 ${s.enemies.length}종 · 조우 ${s.encounters.length}개`)}
        ${artN ? row('art', '그림', `이 브라우저에서 만들거나 올린 그림 ${artN}장 (파일로만 나눌 수 있음)`) : ''}
        ${hasArt ? `<label class="chk"><input type="checkbox" data-dlg="images" ${d.images ? 'checked' : ''}> 올린 그림·스프라이트·이펙트도 넣기 (링크가 길어집니다)</label>` : ''}
        ${d.parts.player && !d.parts.cards ? '<p class="warn">플레이어만 보내면 시작 덱의 카드가 받는 사람에게 없을 수 있습니다. 카드도 함께 보내는 것을 권합니다.</p>' : ''}
        <div class="patchbtns"><button class="primary" data-a="exp-link" ${any && !d.parts.art ? '' : 'disabled'} title="${d.parts.art ? '그림이 들어가면 링크가 너무 길어서 파일로만 저장합니다' : ''}">공유 링크 만들기</button><button class="ghost" data-a="exp-file" ${any ? '' : 'disabled'}>파일로 저장 (.json)</button></div>
        ${d.link ? `<div class="linkrow"><input id="ed-link" type="text" readonly value="${esc(d.link)}"><button class="ghost" data-a="exp-copy">복사</button></div><p class="muted">링크에 내용이 압축되어 들어 있습니다(${d.link.length.toLocaleString()}자). 서버 없이 이 주소를 열면 가져오기 창이 뜹니다.</p>` : ''}
      </div></div>`;
    }
    const p = d.share.parts;
    const modeSel = (k: keyof ShareParts, merge: boolean) =>
      `<select data-dlg="${k}">${opts((merge ? ['replace', 'merge', 'skip'] : ['replace', 'skip']) as ('replace' | 'merge' | 'skip')[], d.mode[k], (v) => ({ replace: '내 것과 바꾸기', merge: '내 것에 합치기 (같은 id는 가져온 것으로)', skip: '가져오지 않기' })[v])}</select>`;
    const rows: string[] = [];
    if (p.player) rows.push(`<div class="partrow"><b>플레이어</b><span>${esc(p.player.name)} · HP ${p.player.hp} · 에너지 ${p.player.energy} · 시작 덱 ${p.player.deck.reduce((n, x) => n + x.n, 0)}장</span>${modeSel('player', false)}</div>`);
    if (p.cards) rows.push(`<div class="partrow"><b>카드</b><span>${p.cards.length}장</span>${modeSel('cards', true)}</div>`);
    if (p.enemies) rows.push(`<div class="partrow"><b>적·조우</b><span>적 ${p.enemies.enemies.length}종 · 조우 ${p.enemies.encounters.length}개</span>${modeSel('enemies', true)}</div>`);
    if (p.art) rows.push(`<div class="partrow"><b>그림</b><span>${Object.keys(p.art).length}장 (이 브라우저에 저장)</span>${modeSel('art', true)}</div>`);
    return `<div class="eddialog"><div class="modalbox">
      <div class="modalhead"><h3>가져오기${d.share.name ? ` — ${esc(d.share.name)}` : ''}</h3><button class="ghost" data-a="dlg-close">취소</button></div>
      <p class="muted">부분마다 어떻게 가져올지 고릅니다. 가져온 뒤에도 편집할 수 있고, "처음 값으로"로 언제든 되돌릴 수 있습니다.</p>
      ${rows.join('')}
      <div class="patchbtns"><button class="primary" data-a="imp-apply">가져오기</button></div>
    </div></div>`;
  }

  private encountersView() {
    const s = this.set;
    const name = (id: string) => s.enemies.find((e) => e.id === id)?.name ?? id;
    const groups = (['easy', 'hard', 'elite', 'boss'] as const)
      .map((pool) => {
        const rows = s.encounters
          .map((enc, i) => ({ enc, i }))
          .filter(({ enc }) => enc.pool === pool)
          .map(({ enc, i }) => `<div class="encrow">
            <select data-enc-pool="${i}">${opts(['easy', 'hard', 'elite', 'boss'] as const, enc.pool, (v) => POOL_NAME[v])}</select>
            <div class="encmembers">${enc.enemies.map((id, j) => `<span class="chip2"><span class="ei">${s.enemies.find((e) => e.id === id) ? enemyArt(s.enemies.find((e) => e.id === id)!) : ''}</span>${esc(name(id))}<button class="del" data-a="enc-rm" data-i="${i}" data-j="${j}">×</button></span>`).join('')}
              ${enc.enemies.length < 3 ? `<select data-enc-add="${i}"><option value="">+ 적 넣기</option>${opts(s.enemies.map((e) => e.id), '', (v) => name(v))}</select>` : ''}</div>
            <button class="ghost small danger" data-a="enc-del" data-i="${i}">삭제</button></div>`)
          .join('');
        return `<div class="encgroup"><h4>${POOL_NAME[pool]}</h4>${rows || '<p class="warn">없음</p>'}</div>`;
      })
      .join('');
    return `<div class="encbody"><p class="muted">조우는 한 번의 전투에 함께 나오는 적 묶음입니다(최대 3마리). 지도의 칸에 들어가면 그 층에 맞는 묶음 중 하나가 무작위로 나옵니다.</p>${groups}<button class="ghost" data-a="enc-new">+ 조우 추가</button></div>`;
  }
}

