// "그림 생성" window. Two ways to make pictures from each item's description:
//  - 이 브라우저에서: the user's own image API key (OpenAI Images) is used straight from the
//    browser; the picture is shrunk and kept in this browser (IndexedDB). Works on the
//    deployed static site, costs the user's own key, and can be exported in a share file.
//  - 로컬 개발 서버: with `npm run dev` and a Cursor API key, the Cursor agent CLI draws the
//    picture into public/art/ (deploying those files shares them with every visitor).
// Any item can also take an uploaded picture. Items can be ticked and made in one go.

import { buildContent } from '../engine/content';
import type { CustomSet } from '../engine/types';
import { artPrompt } from '../artprompt';
import { deployedArt, enemyArt, generatedArt, hasLocalArt, icon, playerArt, setArt, setLocalArt } from './art';
import { KEEP_SIZE, shrinkPicture } from './artstore';

interface Status {
  server: boolean;
  hasKey: boolean;
  agent: boolean;
}

export interface ArtItem {
  id: string;
  kind: 'card' | 'enemy' | 'relic' | 'player' | 'scene';
  name: string;
  art: string;
}

type Backend = 'browser' | 'dev';

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const KIND_NAME = { enemy: '적', card: '카드', relic: '유물', player: '플레이어', scene: '배경' } as const;
const KEY_STORE = 'decklab.imagekey';

/** a first batch to settle the style: the player, three enemies, two cards */
export const PILOT = ['player_idle', 'crucible', 'ember_moth', 'furnace_knight', 'acid_shot', 'mirror_flask'];

function readKey(): { key: string; model: string; remember: boolean } {
  try {
    const raw = localStorage.getItem(KEY_STORE) ?? sessionStorage.getItem(KEY_STORE);
    if (raw) return { ...JSON.parse(raw), remember: !!localStorage.getItem(KEY_STORE) };
  } catch {
    /* no storage */
  }
  return { key: '', model: 'gpt-image-1', remember: false };
}

function writeKey(key: string, model: string, remember: boolean) {
  try {
    localStorage.removeItem(KEY_STORE);
    sessionStorage.removeItem(KEY_STORE);
    if (key) (remember ? localStorage : sessionStorage).setItem(KEY_STORE, JSON.stringify({ key, model }));
  } catch {
    /* no storage */
  }
}

export class ArtGen {
  el: HTMLDivElement;
  status: Status = { server: false, hasKey: false, agent: false };
  checked = false;
  backend: Backend = 'browser';
  browserKey = readKey();
  busy = new Set<string>();
  errors: Record<string, string> = {};
  selected = new Set<string>();
  filter: 'all' | 'player' | 'scene' | 'card' | 'enemy' | 'relic' = 'all';
  queue: ArtItem[] = [];
  running = false;
  done = 0;
  total = 0;
  stopRequested = false;
  /** item asked for from the editor while no key was set yet */
  private pending: ArtItem | null = null;

  constructor(private onChange: () => void, private getSet: () => CustomSet = () => ({})) {
    this.el = document.createElement('div');
    this.el.className = 'modal artmodal hidden';
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (ev) => this.onClick(ev));
    this.el.addEventListener('change', (ev) => {
      const t = ev.target as HTMLInputElement;
      if (t.dataset.sel !== undefined) {
        if (t.checked) this.selected.add(t.dataset.sel);
        else this.selected.delete(t.dataset.sel);
        this.render();
      } else if (t.dataset.up !== undefined) void this.upload(t);
    });
  }

  items(): ArtItem[] {
    const c = buildContent([], this.getSet());
    const pn = c.params.playerName;
    return [
      { id: 'player_idle', kind: 'player' as const, name: `${pn} — 기본`, art: '두건 달린 망토와 둥근 놋쇠 고글을 쓴 젊은 연금술사가 작은 플라스크를 들고 서 있는 모습' },
      { id: 'player_attack', kind: 'player' as const, name: `${pn} — 타격`, art: '같은 연금술사가 몸을 앞으로 기울이며 초록 약병을 힘껏 던지는 순간, 약이 튀는 모습' },
      { id: 'player_hit', kind: 'player' as const, name: `${pn} — 피격`, art: '같은 연금술사가 충격을 받아 뒤로 밀리며 팔로 얼굴을 가리는 모습, 고글이 비뚤어짐' },
      { id: 'bg_combat', kind: 'scene' as const, name: '전투 배경', art: '연금술 실험실을 스케치한 노트 펼침면: 선반의 유리병, 증류관, 창문, 여백의 메모가 아주 흐리게 그려진 종이' },
      { id: 'bg_map', kind: 'scene' as const, name: '지도 배경', art: '실험실 층을 아래에서 위로 그린 노트 단면도: 계단과 관, 방 칸막이가 아주 흐리게 그려진 종이' },
      ...c.cardIds.filter((id) => c.cards[id].type !== 'junk').map((id) => ({ id, kind: 'card' as const, name: c.cards[id].name, art: c.cards[id].art })),
      ...c.enemyIds.map((id) => ({ id, kind: 'enemy' as const, name: c.enemies[id].name, art: c.enemies[id].art })),
      ...Object.values(c.relics).map((r) => ({ id: r.id, kind: 'relic' as const, name: r.name, art: r.art })),
    ];
  }

  private async checkStatus() {
    try {
      const res = await fetch('api/art/status');
      const json = res.ok && res.headers.get('content-type')?.includes('json') ? await res.json() : null;
      this.status = json ?? { server: false, hasKey: false, agent: false };
    } catch {
      this.status = { server: false, hasKey: false, agent: false };
    }
    this.checked = true;
  }

  canGenerate() {
    if (this.backend === 'dev') return this.status.server && this.status.agent && this.status.hasKey;
    return !!this.browserKey.key;
  }

  async open() {
    this.el.classList.remove('hidden');
    if (!this.checked) {
      this.el.innerHTML = '<div class="modalbox"><p>확인하는 중…</p></div>';
      await this.checkStatus();
    }
    this.render();
  }

  /** called from the editor: generate one item from its description (asks for a key first if needed) */
  async request(item: ArtItem) {
    if (!this.checked) await this.checkStatus();
    if (!this.canGenerate()) {
      this.pending = item;
      this.selected.add(item.id);
      await this.open();
      return;
    }
    this.enqueue([item]);
  }

  isBusy(id: string) {
    return this.busy.has(id) || this.queue.some((q) => q.id === id);
  }

  close() {
    this.el.classList.add('hidden');
  }

  private enqueue(items: ArtItem[]) {
    for (const it of items) if (!this.isBusy(it.id)) this.queue.push(it);
    this.total = this.done + this.queue.length + this.busy.size;
    this.onChange();
    this.render();
    if (!this.running) void this.drain();
  }

  /** the user's key, straight from the browser to the image API; returns a data URL */
  private async generateInBrowser(it: ArtItem): Promise<string> {
    const { key, model } = this.browserKey;
    const wide = it.kind === 'card' || it.kind === 'scene';
    const body: Record<string, unknown> = { model, prompt: artPrompt(it.kind, it.name, it.art.trim()), n: 1, size: wide ? (model.startsWith('dall-e') ? '1792x1024' : '1536x1024') : '1024x1024' };
    if (model.startsWith('dall-e')) body.response_format = 'b64_json';
    const res = await fetch('https://api.openai.com/v1/images/generations', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(json?.error?.message ?? `${res.status} ${res.statusText}`);
    const d = json?.data?.[0];
    const src = d?.b64_json ? `data:image/png;base64,${d.b64_json}` : d?.url;
    if (!src) throw new Error('응답에 그림이 없습니다');
    const [w, h] = KEEP_SIZE[it.kind] ?? [512, 512];
    return shrinkPicture(src, w, h);
  }

  private async drain() {
    this.running = true;
    this.stopRequested = false;
    while (this.queue.length && !this.stopRequested) {
      const it = this.queue.shift()!;
      this.busy.add(it.id);
      delete this.errors[it.id];
      this.render();
      this.onChange();
      try {
        if (this.backend === 'browser') {
          setLocalArt(it.id, await this.generateInBrowser(it));
        } else {
          const res = await fetch('api/art/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...it, art: it.art.trim() || it.name }) });
          const json = await res.json();
          if (!res.ok) throw new Error(json.error ?? res.statusText);
          setArt(it.id, json.file);
        }
        this.selected.delete(it.id);
      } catch (err) {
        this.errors[it.id] = String((err as Error).message ?? err);
      }
      this.busy.delete(it.id);
      this.done++;
      this.render();
      this.onChange();
    }
    if (this.stopRequested) this.queue = [];
    this.running = false;
    this.done = 0;
    this.total = 0;
    this.render();
    this.onChange();
  }

  private async upload(input: HTMLInputElement) {
    const id = input.dataset.up!;
    const it = this.items().find((x) => x.id === id);
    const file = input.files?.[0];
    if (!it || !file) return;
    try {
      const [w, h] = KEEP_SIZE[it.kind] ?? [512, 512];
      setLocalArt(id, await shrinkPicture(file, w, h));
      delete this.errors[id];
    } catch (err) {
      this.errors[id] = `그림을 읽지 못했습니다: ${(err as Error).message}`;
    }
    this.render();
    this.onChange();
  }

  private thumb(it: ArtItem) {
    const gen = generatedArt(it.id);
    if (gen) return `<img src="${gen}" alt="">`;
    const c = buildContent([], this.getSet());
    if (it.kind === 'enemy') return enemyArt(c.enemies[it.id]);
    if (it.kind === 'card') return icon(c.cards[it.id].icon, '#6bc8ff');
    if (it.kind === 'player') return playerArt(c.params.playerHue, it.id === 'player_attack' ? 'attack' : it.id === 'player_hit' ? 'hit' : 'idle');
    if (it.kind === 'scene') return icon('book', '#b07d2b');
    return icon(c.relics[it.id].icon, '#f2b84b');
  }

  private headView() {
    const s = this.status;
    const devOk = s.server && s.agent;
    const tabs = `<div class="seg artseg"><button class="${this.backend === 'browser' ? 'on' : ''}" data-art="be-browser">이 브라우저에서 (내 이미지 API 키)</button><button class="${this.backend === 'dev' ? 'on' : ''}" data-art="be-dev" ${devOk ? '' : 'title="npm run dev로 연 로컬 페이지에서만 쓸 수 있습니다"'}>로컬 개발 서버 (Cursor 키)</button></div>`;
    if (this.backend === 'browser') {
      const k = this.browserKey;
      return `${tabs}
        <p>내 OpenAI 이미지 API 키로 이 브라우저에서 바로 그림을 만듭니다. 만든 그림은 이 브라우저에만 저장되고, <b>편집·공유 → 내보내기</b>에서 "그림"을 고르면 파일에 담아 다른 사람과 나눌 수 있습니다. 키는 OpenAI로만 보내고 이 사이트의 서버로는 보내지 않습니다.</p>
        <form class="keyform" data-form="bkey">
          <input type="password" name="key" placeholder="이미지 API 키 (sk-…)" autocomplete="off" value="${esc(k.key)}">
          <input type="text" name="model" value="${esc(k.model)}" title="모델 이름 (예: gpt-image-1)" style="width:140px">
          <label><input type="checkbox" name="remember" ${k.remember ? 'checked' : ''}> 이 브라우저에 기억</label>
          <button class="primary" type="submit">${k.key ? '바꾸기' : '등록'}</button>
          ${k.key ? '<button class="ghost" type="button" data-art="forget">키 지우기</button>' : ''}
        </form>
        <p class="muted small">공용 PC에서는 "기억"을 켜지 마세요. 기억을 끄면 이 탭을 닫을 때 키가 지워집니다. 한 장마다 키 주인의 사용료가 듭니다.</p>
        ${this.pending ? `<p>키를 등록하면 <b>${esc(this.pending.name)}</b> 그림부터 만듭니다.</p>` : ''}`;
    }
    if (!s.server) return `${tabs}<p>이 페이지는 서버 없이 열린 배포 사이트라서 로컬 개발 서버 방식을 쓸 수 없습니다. "이 브라우저에서"를 쓰거나 그림을 직접 올립니다.</p>`;
    if (!s.agent) return `${tabs}<p>Cursor agent CLI를 찾지 못했습니다. 설치한 뒤 개발 서버를 다시 켜면 쓸 수 있습니다.</p>`;
    if (!s.hasKey)
      return `${tabs}<p>로컬 개발 서버가 Cursor agent CLI로 그림을 만들어 <code>public/art/</code>에 저장합니다. 이 파일들을 배포에 넣으면 모든 방문자가 같은 그림을 봅니다. 키는 서버 메모리에만 두고, 고르면 <code>.env.local</code>(git에 안 들어감)에 저장합니다.</p>
        ${this.pending ? `<p>키를 등록하면 <b>${esc(this.pending.name)}</b> 그림부터 만듭니다.</p>` : ''}
        <form class="keyform" data-form="key">
          <input type="password" name="key" placeholder="Cursor API Key" autocomplete="off" required>
          <label><input type="checkbox" name="save"> 이 PC에 저장</label>
          <button class="primary" type="submit">등록</button>
        </form>`;
    return `${tabs}<p>Cursor 키가 등록되어 있습니다. 만든 그림은 <code>public/art/</code>에 저장되어 배포하면 모든 방문자에게 보입니다. 한 장에 1~3분 걸립니다.</p>`;
  }

  render() {
    if (this.el.classList.contains('hidden')) return;
    const canGen = this.canGenerate();
    const all = this.items();
    const shown = all.filter((it) => this.filter === 'all' || it.kind === this.filter);
    const nSel = all.filter((it) => this.selected.has(it.id)).length;
    const progress = this.running ? `<span class="prog">${this.done + 1} / ${this.total} 만드는 중…</span><button class="ghost small danger" data-art="stop">${this.stopRequested ? '지금 것까지만 만들고 멈춤' : '멈추기'}</button>` : '';
    const toolbar = `<div class="arttools">
      ${(['all', 'player', 'scene', 'card', 'enemy', 'relic'] as const).map((f) => `<button class="ghost small ${this.filter === f ? 'on' : ''}" data-art="f-${f}">${f === 'all' ? '전체' : KIND_NAME[f]}</button>`).join('')}
      <span class="sp"></span>
      <button class="ghost small" data-art="sel-pilot" title="스타일을 먼저 맞춰 볼 6장: 플레이어, 적 3, 카드 2">파일럿 6장</button>
      <button class="ghost small" data-art="sel-all">보이는 것 모두</button>
      <button class="ghost small" data-art="sel-missing">그림 없는 것만</button>
      <button class="ghost small" data-art="sel-none">선택 해제</button>
      ${canGen ? `<button class="primary" data-art="gen-sel" ${nSel ? '' : 'disabled'}>선택한 ${nSel}개 생성</button>` : `<span class="muted">${nSel}개 선택 · 키를 등록하면 생성할 수 있습니다</span>`}
    </div>${progress ? `<div class="artprog">${progress}</div>` : ''}`;
    const rows = shown
      .map((it) => {
        const mine = hasLocalArt(it.id);
        const state = this.busy.has(it.id) ? '<span class="tag busy">만드는 중</span>' : this.queue.some((q) => q.id === it.id) ? '<span class="tag">대기</span>' : mine ? '<span class="tag ok">내 그림</span>' : deployedArt(it.id) ? '<span class="tag">기본 그림</span>' : '';
        const gen = canGen ? `<button class="ghost small" data-gen="${it.id}" ${this.isBusy(it.id) ? 'disabled' : ''}>${generatedArt(it.id) ? '다시 생성' : '생성'}</button>` : '';
        const up = `<label class="ghost small upl">올리기<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-up="${it.id}" hidden></label>`;
        const del = mine ? `<button class="ghost small" data-del="${it.id}" title="이 브라우저에 저장한 그림을 지웁니다">지우기</button>` : '';
        return `<div class="artrow sel"><input type="checkbox" data-sel="${it.id}" ${this.selected.has(it.id) ? 'checked' : ''}><div class="artthumb">${this.thumb(it)}</div><div><b>${esc(it.name)}</b> <em>${KIND_NAME[it.kind]}</em> ${state}<p>${esc(it.art) || '<span class="muted">(설명 없음 — 이름으로 만듭니다)</span>'}</p>${this.errors[it.id] ? `<p class="err">${esc(this.errors[it.id])}</p>` : ''}</div><div class="artbtns">${gen}${up}${del}</div></div>`;
      })
      .join('');
    const scroll = this.el.querySelector('.artlist')?.scrollTop ?? 0;
    this.el.innerHTML = `<div class="modalbox wide"><div class="modalhead"><h3>그림</h3><button class="ghost" data-art="close">닫기</button></div>${this.headView()}${toolbar}<div class="artlist">${rows}</div></div>`;
    const list = this.el.querySelector('.artlist');
    if (list) list.scrollTop = scroll;
    const dev = this.el.querySelector<HTMLFormElement>('form[data-form="key"]');
    dev?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fd = new FormData(dev);
      const res = await fetch('api/art/key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: fd.get('key'), save: fd.get('save') === 'on' }) });
      if (res.ok) this.status.hasKey = true;
      this.afterKey();
    });
    const br = this.el.querySelector<HTMLFormElement>('form[data-form="bkey"]');
    br?.addEventListener('submit', (ev) => {
      ev.preventDefault();
      const fd = new FormData(br);
      const key = String(fd.get('key') ?? '').trim();
      const model = String(fd.get('model') ?? '').trim() || 'gpt-image-1';
      const remember = fd.get('remember') === 'on';
      this.browserKey = { key, model, remember };
      writeKey(key, model, remember);
      this.afterKey();
    });
  }

  private afterKey() {
    const p = this.pending;
    this.pending = null;
    this.render();
    if (p && this.canGenerate()) this.enqueue([p]);
  }

  private onClick(ev: MouseEvent) {
    const t = (ev.target as HTMLElement).closest('[data-art],[data-gen],[data-del]') as HTMLElement | null;
    if (!t) {
      if (ev.target === this.el) this.close();
      return;
    }
    const a = t.dataset.art;
    const all = this.items();
    const shown = all.filter((it) => this.filter === 'all' || it.kind === this.filter);
    if (t.dataset.gen) {
      const it = all.find((x) => x.id === t.dataset.gen);
      if (it) this.enqueue([it]);
      return;
    }
    if (t.dataset.del) {
      setLocalArt(t.dataset.del, null);
      this.render();
      this.onChange();
      return;
    }
    if (a === 'close') this.close();
    else if (a === 'be-browser' || a === 'be-dev') {
      this.backend = a === 'be-dev' ? 'dev' : 'browser';
      this.render();
    } else if (a === 'forget') {
      this.browserKey = { key: '', model: this.browserKey.model, remember: false };
      writeKey('', '', false);
      this.render();
    } else if (a?.startsWith('f-')) {
      this.filter = a.slice(2) as ArtGen['filter'];
      this.render();
    } else if (a === 'sel-pilot') {
      this.selected = new Set(PILOT);
      this.render();
    } else if (a === 'sel-all') {
      for (const it of shown) this.selected.add(it.id);
      this.render();
    } else if (a === 'sel-missing') {
      this.selected.clear();
      for (const it of shown) if (!generatedArt(it.id)) this.selected.add(it.id);
      this.render();
    } else if (a === 'sel-none') {
      this.selected.clear();
      this.render();
    } else if (a === 'gen-sel') {
      this.enqueue(all.filter((it) => this.selected.has(it.id)));
    } else if (a === 'stop') {
      this.stopRequested = true;
      this.render();
    }
  }
}
