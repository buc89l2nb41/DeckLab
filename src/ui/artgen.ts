// "그림 생성" window. With the local dev server and a Cursor API key, pictures are generated
// by the Cursor agent CLI and saved to public/art/. Without them, the window shows the
// picture descriptions and the game keeps using the shapes drawn in code.

import { buildContent } from '../engine/content';
import type { CustomSet } from '../engine/types';
import { enemyArt, generatedArt, icon, setArt } from './art';

interface Status {
  server: boolean;
  hasKey: boolean;
  agent: boolean;
}

interface Item {
  id: string;
  kind: 'card' | 'enemy' | 'relic';
  name: string;
  art: string;
}

export class ArtGen {
  el: HTMLDivElement;
  status: Status = { server: false, hasKey: false, agent: false };
  busy = new Set<string>();
  errors: Record<string, string> = {};

  constructor(private onChange: () => void, private getSet: () => CustomSet = () => ({})) {
    this.el = document.createElement('div');
    this.el.className = 'modal artmodal hidden';
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (ev) => this.onClick(ev));
  }

  items(): Item[] {
    const c = buildContent([], this.getSet());
    return [
      ...c.enemyIds.map((id) => ({ id, kind: 'enemy' as const, name: c.enemies[id].name, art: c.enemies[id].art })),
      ...c.cardIds.map((id) => ({ id, kind: 'card' as const, name: c.cards[id].name, art: c.cards[id].art })),
      ...Object.values(c.relics).map((r) => ({ id: r.id, kind: 'relic' as const, name: r.name, art: r.art })),
    ];
  }

  async open() {
    this.el.classList.remove('hidden');
    this.el.innerHTML = '<div class="modalbox"><p>확인하는 중…</p></div>';
    try {
      const res = await fetch('api/art/status');
      const json = res.ok && res.headers.get('content-type')?.includes('json') ? await res.json() : null;
      this.status = json ?? { server: false, hasKey: false, agent: false };
    } catch {
      this.status = { server: false, hasKey: false, agent: false };
    }
    this.render();
  }

  close() {
    this.el.classList.add('hidden');
  }

  private thumb(it: Item) {
    const gen = generatedArt(it.id);
    if (gen) return `<img src="${gen}" alt="">`;
    const c = buildContent([], this.getSet());
    if (it.kind === 'enemy') return enemyArt(c.enemies[it.id]);
    if (it.kind === 'card') return icon(c.cards[it.id].icon, '#6bc8ff');
    return icon(c.relics[it.id].icon, '#f2b84b');
  }

  render() {
    const s = this.status;
    let head = '';
    if (!s.server) {
      head = `<p>이 페이지는 서버 없이 열린 정적 빌드라서 그림을 만들 수 없습니다. 지금 보이는 그림은 코드로 그린 도형이고, 아래는 각 그림의 설명입니다.</p>
        <p class="muted">그림을 만들려면 <code>npm run dev</code>로 연 로컬 페이지에서 이 창을 엽니다.</p>`;
    } else if (!s.agent) {
      head = `<p>Cursor agent CLI를 찾지 못했습니다. 설치한 뒤 개발 서버를 다시 켜면 그림을 만들 수 있습니다. 그동안은 코드로 그린 도형과 아래 설명을 씁니다.</p>`;
    } else if (!s.hasKey) {
      head = `<p>Cursor API Key를 넣으면 로컬 개발 서버가 Cursor agent CLI로 그림을 만들어 <code>public/art/</code>에 저장합니다. 키는 서버 메모리에만 두고, 고르면 <code>.env.local</code>(git에 안 들어감)에 저장합니다.</p>
        <form class="keyform" data-form="key">
          <input type="password" name="key" placeholder="Cursor API Key" autocomplete="off" required>
          <label><input type="checkbox" name="save"> 이 PC에 저장</label>
          <button class="primary" type="submit">등록</button>
          <button class="ghost" type="button" data-art="close">키 없이 쓰기 (코드로 그린 그림)</button>
        </form>`;
    } else {
      head = `<p>키가 등록되어 있습니다. 항목마다 <b>생성</b>을 누르면 설명 문장으로 그림을 한 장 만듭니다. 한 장에 1~3분 걸리고 Cursor 사용량이 듭니다.</p>
        <p><button class="ghost" data-art="all">그림 없는 항목 모두 생성</button></p>`;
    }
    const canGen = s.server && s.agent && s.hasKey;
    const rows = this.items()
      .map((it) => {
        const kind = it.kind === 'enemy' ? '적' : it.kind === 'card' ? '카드' : '유물';
        const btn = canGen ? `<button class="ghost small" data-gen="${it.id}" ${this.busy.has(it.id) ? 'disabled' : ''}>${this.busy.has(it.id) ? '만드는 중…' : generatedArt(it.id) ? '다시 생성' : '생성'}</button>` : '';
        return `<div class="artrow"><div class="artthumb">${this.thumb(it)}</div><div><b>${it.name}</b> <em>${kind}</em><p>${it.art}</p>${this.errors[it.id] ? `<p class="err">${this.errors[it.id]}</p>` : ''}</div>${btn}</div>`;
      })
      .join('');
    this.el.innerHTML = `<div class="modalbox wide"><div class="modalhead"><h3>그림</h3><button class="ghost" data-art="close">닫기</button></div>${head}<div class="artlist">${rows}</div></div>`;
    const form = this.el.querySelector<HTMLFormElement>('form[data-form="key"]');
    form?.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      const fd = new FormData(form);
      const res = await fetch('api/art/key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: fd.get('key'), save: fd.get('save') === 'on' }) });
      if (res.ok) this.status.hasKey = true;
      this.render();
    });
  }

  private async generate(id: string) {
    const it = this.items().find((x) => x.id === id);
    if (!it || this.busy.has(id)) return;
    this.busy.add(id);
    delete this.errors[id];
    this.render();
    try {
      const res = await fetch('api/art/generate', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(it) });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? res.statusText);
      setArt(id, json.file);
      this.onChange();
    } catch (err) {
      this.errors[id] = String((err as Error).message ?? err);
    }
    this.busy.delete(id);
    this.render();
  }

  private async onClick(ev: MouseEvent) {
    const t = (ev.target as HTMLElement).closest('[data-art],[data-gen]') as HTMLElement | null;
    if (!t) {
      if (ev.target === this.el) this.close();
      return;
    }
    if (t.dataset.art === 'close') this.close();
    if (t.dataset.gen) this.generate(t.dataset.gen);
    if (t.dataset.art === 'all') {
      for (const it of this.items()) if (!generatedArt(it.id)) await this.generate(it.id);
    }
  }
}
