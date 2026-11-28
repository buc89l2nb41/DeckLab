// One hover box for the whole app. Elements opt in with:
//   data-tip="첫 줄(제목)&#10;설명 줄…"     — any element
//   class="kw" data-kw="weak|block|exhaust…" — a keyword inside card text
// Cards (data-tip-side="card") show the box beside the card; others above or below.

import type { StatusId } from '../engine/types';
import { KEYWORDS, STATUS_NAME, statusDesc } from './text';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function keywordLines(key: string): string[] {
  if (key in STATUS_NAME) return [STATUS_NAME[key as StatusId], statusDesc(key as StatusId)];
  const line = KEYWORDS[key];
  if (!line) return [];
  const i = line.indexOf(': ');
  return [line.slice(0, i), line.slice(i + 2)];
}

export function installTooltips() {
  const box = document.createElement('div');
  box.className = 'tipbox';
  document.body.appendChild(box);
  let current: HTMLElement | null = null;
  let raf = 0;

  const hide = () => {
    current = null;
    box.classList.remove('on');
    cancelAnimationFrame(raf);
  };

  const place = (el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    const gap = 10;
    let x: number;
    let y: number;
    if (el.dataset.tipSide === 'card') {
      x = r.right + gap;
      if (x + b.width > innerWidth - 8) x = r.left - gap - b.width;
      y = Math.min(Math.max(8, r.top), innerHeight - b.height - 8);
    } else {
      x = Math.min(Math.max(8, r.left + r.width / 2 - b.width / 2), innerWidth - b.width - 8);
      y = r.top - b.height - gap;
      if (y < 8) y = r.bottom + gap;
    }
    box.style.left = `${x}px`;
    box.style.top = `${y}px`;
  };

  // follows the element (hand cards lift on hover) and hides once it is re-rendered away
  const watch = () => {
    if (!current) return;
    if (!current.isConnected) return hide();
    place(current);
    raf = requestAnimationFrame(watch);
  };

  const show = (el: HTMLElement, lines: string[]) => {
    if (!lines.length) return hide();
    current = el;
    const [title, ...rest] = lines;
    box.innerHTML = `<b>${esc(title)}</b>${rest.map((l) => {
      const i = l.indexOf(': ');
      // "이름: 설명" lines get the name highlighted
      return i > 0 && i < 14 ? `<p><em>${esc(l.slice(0, i))}</em> ${esc(l.slice(i + 2))}</p>` : `<p>${esc(l)}</p>`;
    }).join('')}`;
    box.classList.toggle('wide', el.dataset.tipSide === 'card');
    box.classList.add('on');
    place(el);
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(watch);
  };

  document.addEventListener('mouseover', (ev) => {
    const t = ev.target as HTMLElement;
    const kw = t.closest<HTMLElement>('.kw[data-kw]');
    if (kw && !kw.closest('.ghostcard')) {
      if (kw !== current) show(kw, keywordLines(kw.dataset.kw!));
      return;
    }
    const el = t.closest<HTMLElement>('[data-tip]');
    if (!el || el.closest('.ghostcard')) {
      if (current) hide();
      return;
    }
    if (el !== current) show(el, (el.dataset.tip ?? '').split('\n'));
  });
  document.addEventListener('mousedown', hide);
  window.addEventListener('blur', hide);
}
