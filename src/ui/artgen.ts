// "그림 생성" window. With the local dev server and a Cursor API key, pictures are generated
// from each item's picture description by the Cursor agent CLI and saved to public/art/.
// Items can be ticked and generated in one go (one after another, with a stop button).
// Without a server or key, the window shows the descriptions and the game keeps the code-drawn art.

import { buildContent } from '../engine/content';
import type { CustomSet } from '../engine/types';
import { enemyArt, generatedArt, icon, setArt } from './art';

interface Status {
  server: boolean;
  hasKey: boolean;
  agent: boolean;
}

export interface ArtItem {
  id: string;
  kind: 'card' | 'enemy' | 'relic';
  name: string;
  art: string;
}

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const KIND_NAME = { enemy: '적', card: '카드', relic: '유물' } as const;

export class ArtGen {
  el: HTMLDivElement;
  status: Status = { server: false, hasKey: false, agent: false };
  checked = false;
  busy = new Set<string>();
  errors: Record<string, string> = {};
  selected = new Set<string>();
  filter: 'all' | 'card' | 'enemy' | 'relic' = 'all';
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
      if (t.dataset.sel === undefined) return;
      if (t.checked) this.selected.add(t.dataset.sel);
      else this.selected.delete(t.dataset.sel);
      this.render();
    });
  }

  items(): ArtItem[] {
    const c = buildContent([], this.getSet());
    return [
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
    return this.status.server && this.status.agent && this.status.hasKey;
  }

  async open() {
    this.el.classList.remove('hidden');
    if (!this.checked || !this.canGenerate()) {
      this.el.innerHTML = '<div class="modalbox"><p>확인하는 중…</p></div>';
      await this.checkStatus();
    }
    this.render();
  }

  /** called from the editor: generate one item from its description (asks for the key first if needed) */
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
        const res = await fetch('api/art/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...it, art: it.art.trim() || it.name }) });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? res.statusText);
        setArt(it.id, json.file);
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

  private thumb(it: ArtItem) {
    const gen = generatedArt(it.id);
    if (gen) return `<img src="${gen}" alt="">`;
    const c = buildContent([], this.getSet());
    if (it.kind === 'enemy') return enemyArt(c.enemies[it.id]);
    if (it.kind === 'card') return icon(c.cards[it.id].icon, '#6bc8ff');
    return icon(c.relics[it.id].icon, '#f2b84b');
  }

  render() {
    if (this.el.classList.contains('hidden')) return;
    const s = this.status;
    const canGen = this.canGenerate();
    let head = '';
    if (!s.server) {
      head = `<p>이 페이지는 서버 없이 열린 정적 빌드라서 그림을 만들 수 없습니다. 지금 보이는 그림은 코드로 그린 도형이고, 아래는 각 그림의 설명입니다.</p>
        <p class="muted">그림을 만들려면 <code>npm run dev</code>로 연 로컬 페이지에서 이 창을 엽니다.</p>`;
    } else if (!s.agent) {
      head = `<p>Cursor agent CLI를 찾지 못했습니다. 설치한 뒤 개발 서버를 다시 켜면 그림을 만들 수 있습니다. 그동안은 코드로 그린 도형과 아래 설명을 씁니다.</p>`;
    } else if (!s.hasKey) {
      head = `<p>Cursor API Key를 넣으면 로컬 개발 서버가 Cursor agent CLI로 그림 설명에 맞는 그림을 만들어 <code>public/art/</code>에 저장합니다. 키는 서버 메모리에만 두고, 고르면 <code>.env.local</code>(git에 안 들어감)에 저장합니다.</p>
        ${this.pending ? `<p>키를 등록하면 <b>${esc(this.pending.name)}</b> 그림부터 만듭니다.</p>` : ''}
        <form class="keyform" data-form="key">
          <input type="password" name="key" placeholder="Cursor API Key" autocomplete="off" required>
          <label><input type="checkbox" name="save"> 이 PC에 저장</label>
          <button class="primary" type="submit">등록</button>
          <button class="ghost" type="button" data-art="close">키 없이 쓰기 (코드로 그린 그림)</button>
        </form>`;
    } else {
      head = `<p>체크한 항목을 한꺼번에 만들 수 있습니다. 각 항목의 그림 설명 문장(비어 있으면 이름)으로 한 장씩 차례로 만들고, 한 장에 1~3분 걸리며 Cursor 사용량이 듭니다.</p>`;
    }
    const all = this.items();
    const shown = all.filter((it) => this.filter === 'all' || it.kind === this.filter);
    const nSel = all.filter((it) => this.selected.has(it.id)).length;
    const progress = this.running ? `<span class="prog">${this.done + 1} / ${this.total} 만드는 중…</span><button class="ghost small danger" data-art="stop">${this.stopRequested ? '지금 것까지만 만들고 멈춤' : '멈추기'}</button>` : '';
    const toolbar = `<div class="arttools">
      ${(['all', 'card', 'enemy', 'relic'] as const).map((f) => `<button class="ghost small ${this.filter === f ? 'on' : ''}" data-art="f-${f}">${f === 'all' ? '전체' : KIND_NAME[f]}</button>`).join('')}
      <span class="sp"></span>
      <button class="ghost small" data-art="sel-all">보이는 것 모두 선택</button>
      <button class="ghost small" data-art="sel-missing">그림 없는 것만 선택</button>
      <button class="ghost small" data-art="sel-none">선택 해제</button>
      ${canGen ? `<button class="primary" data-art="gen-sel" ${nSel ? '' : 'disabled'}>선택한 ${nSel}개 생성</button>` : `<span class="muted">${nSel}개 선택</span>`}
    </div>${progress ? `<div class="artprog">${progress}</div>` : ''}`;
    const rows = shown
      .map((it) => {
        const state = this.busy.has(it.id) ? '<span class="tag busy">만드는 중</span>' : this.queue.some((q) => q.id === it.id) ? '<span class="tag">대기</span>' : generatedArt(it.id) ? '<span class="tag ok">생성됨</span>' : '';
        const btn = canGen ? `<button class="ghost small" data-gen="${it.id}" ${this.isBusy(it.id) ? 'disabled' : ''}>${generatedArt(it.id) ? '다시 생성' : '생성'}</button>` : '';
        return `<div class="artrow sel"><input type="checkbox" data-sel="${it.id}" ${this.selected.has(it.id) ? 'checked' : ''}><div class="artthumb">${this.thumb(it)}</div><div><b>${esc(it.name)}</b> <em>${KIND_NAME[it.kind]}</em> ${state}<p>${esc(it.art) || '<span class="muted">(설명 없음 — 이름으로 만듭니다)</span>'}</p>${this.errors[it.id] ? `<p class="err">${esc(this.errors[it.id])}</p>` : ''}</div>${btn}</div>`;
      })
      .join('');
    const scroll = this.el.querySelector('.artlist')?.scrollTop ?? 0;
    this.el.innerHTML = `<div class="modalbox wide"><div class="modalhead"><h3>그림 생성</h3><button class="ghost" data-art="close">닫기</button></div>${head}${toolbar}<div class="artlist">${rows}</div></div>`;
    const list = this.el.querySelector('.artlist');
    if (list) list.scrollTop = scroll;
    const form = this.el.querySelector<HTMLFormElement>('form[data-form="key"]');
    form?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fd = new FormData(form);
      const res = await fetch('api/art/key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: fd.get('key'), save: fd.get('save') === 'on' }) });
      if (res.ok) this.status.hasKey = true;
      const p = this.pending;
      this.pending = null;
      this.render();
      if (p && this.canGenerate()) this.enqueue([p]);
    });
  }

  private onClick(ev: MouseEvent) {
    const t = (ev.target as HTMLElement).closest('[data-art],[data-gen]') as HTMLElement | null;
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
    if (a === 'close') this.close();
    else if (a?.startsWith('f-')) {
      this.filter = a.slice(2) as ArtGen['filter'];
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
