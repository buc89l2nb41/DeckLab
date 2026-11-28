// Procedural SVG art: card icons, relic icons, map node icons, enemies, the player.
// Everything is drawn from code so the same id always gives the same picture.
// If a generated picture exists (public/art/manifest.json), it is used instead.

import type { CardDef, EnemyDef, MoveDef, NodeType, PoseArt } from '../engine/types';
import { INK, notebook } from './theme';
import { loadAllArt, saveArt } from './artstore';

let manifest: Record<string, string> = {};
/** pictures the user made or uploaded in this browser (IndexedDB); these win over the deployed ones */
let local: Record<string, string> = {};
export async function loadArtManifest() {
  try {
    const res = await fetch(`art/manifest.json?t=${Date.now()}`);
    if (res.ok && res.headers.get('content-type')?.includes('json')) manifest = await res.json();
  } catch {
    manifest = {};
  }
  local = await loadAllArt();
}
/** a picture saved by the local dev server into public/art */
export function setArt(id: string, file: string) {
  manifest[id] = `${file}?v=${Date.now()}`; // new picture under the same name: skip the cache
}
/** a picture kept in this browser (null removes it) */
export function setLocalArt(id: string, url: string | null) {
  if (url) local[id] = url;
  else delete local[id];
  void saveArt(id, url);
}
export function localArt() {
  return { ...local };
}
export function hasLocalArt(id: string) {
  return !!local[id];
}
export function deployedArt(id: string) {
  return manifest[id] ? `art/${manifest[id]}` : null;
}
export function generatedArt(id: string): string | null {
  return local[id] ?? (manifest[id] ? `art/${manifest[id]}` : null);
}

const S = (inner: string, vb = 64) => `<svg viewBox="0 0 ${vb} ${vb}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${inner}</svg>`;

// ---------------------------------------------------------------------------
// Icons (64x64, line art with a fill accent). `c` is the accent color.
// ---------------------------------------------------------------------------

const L = (d: string, w = 3) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const F = (d: string, c: string, o = 1) => `<path d="${d}" fill="${c}" opacity="${o}"/>`;

const ICONS: Record<string, (c: string) => string> = {
  drop: (c) => F('M32 8 C40 22 48 30 48 40 A16 16 0 0 1 16 40 C16 30 24 22 32 8Z', c) + L('M32 8 C40 22 48 30 48 40 A16 16 0 0 1 16 40 C16 30 24 22 32 8Z') + F('M24 40a6 6 0 0 0 6 6', 'none') + L('M24 40 a8 8 0 0 0 8 8', 2),
  drops: (c) => F('M22 10 C27 19 31 24 31 30 A9 9 0 0 1 13 30 C13 24 17 19 22 10Z', c) + F('M42 26 C47 35 51 40 51 46 A9 9 0 0 1 33 46 C33 40 37 35 42 26Z', c, 0.7) + L('M22 10 C27 19 31 24 31 30 A9 9 0 0 1 13 30 C13 24 17 19 22 10Z') + L('M42 26 C47 35 51 40 51 46 A9 9 0 0 1 33 46 C33 40 37 35 42 26Z'),
  shield: (c) => F('M32 8 L52 16 V30 C52 44 42 52 32 56 C22 52 12 44 12 30 V16Z', c, 0.55) + L('M32 8 L52 16 V30 C52 44 42 52 32 56 C22 52 12 44 12 30 V16Z') + L('M32 16 V48 M20 26 H44', 2),
  needle: (c) => L('M46 10 L54 18 M50 14 L22 42 M28 36 L18 46 L14 50 M30 30 L38 38') + F('M42 18 L46 22 L28 40 L24 36Z', c),
  flame: (c) => F('M32 6 C38 18 48 24 48 38 A16 16 0 0 1 16 38 C16 28 22 24 24 16 C28 22 30 24 32 6Z', c) + L('M32 6 C38 18 48 24 48 38 A16 16 0 0 1 16 38 C16 28 22 24 24 16 C28 22 30 24 32 6Z') + F('M32 30 C36 36 40 40 38 46 A6 6 0 0 1 26 46 C25 40 30 38 32 30Z', '#fff', 0.7),
  flask: (c) => F('M18 48 L28 30 V14 H36 V30 L46 48 A4 4 0 0 1 42 54 H22 A4 4 0 0 1 18 48Z', c, 0.25) + F('M21 44 H43 L46 48 A4 4 0 0 1 42 54 H22 A4 4 0 0 1 18 48Z', c) + L('M26 10 H38 M28 10 V30 L16 50 A4 4 0 0 0 20 56 H44 A4 4 0 0 0 48 50 L36 30 V10'),
  mist: (c) => F('M12 36 A10 10 0 0 1 22 26 A12 12 0 0 1 44 24 A9 9 0 0 1 52 36Z', c, 0.6) + L('M10 36 H54 M16 44 H48 M22 52 H42') + L('M12 36 A10 10 0 0 1 22 26 A12 12 0 0 1 44 24 A9 9 0 0 1 52 36'),
  still: (c) => F('M10 38 A12 12 0 0 0 34 38 A12 12 0 0 0 10 38Z', c, 0.7) + L('M22 26 A12 12 0 1 0 22.1 26 M22 26 V14 H44 L52 30 M52 30 V50 M46 50 H58') + F('M50 40 a3 4 0 1 0 4 0z', c),
  foam: (c) => [[22, 36, 12], [40, 32, 13], [30, 20, 9], [46, 46, 8], [18, 48, 7]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity="0.45" stroke="currentColor" stroke-width="2.5"/>`).join(''),
  bolt: (c) => F('M36 6 L16 36 H30 L26 58 L48 26 H34Z', c) + L('M36 6 L16 36 H30 L26 58 L48 26 H34Z'),
  prism: (c) => F('M32 10 L54 50 H10Z', c, 0.5) + L('M32 10 L54 50 H10Z') + L('M4 28 L28 32 M36 34 L60 24 M36 36 L60 36 M36 38 L58 48', 2),
  swirl: (c) => F('M22 8 H42 V40 A10 10 0 0 1 22 40Z', c, 0.35) + L('M22 8 V40 A10 10 0 0 0 42 40 V8 M18 8 H46') + L('M26 30 C30 24 34 36 38 28 M26 40 C30 34 34 46 38 38', 2),
  cube: (c) => F('M32 8 L54 20 V44 L32 56 L10 44 V20Z', c, 0.4) + L('M32 8 L54 20 V44 L32 56 L10 44 V20Z M10 20 L32 32 L54 20 M32 32 V56'),
  bubble: (c) => F('M12 40 H52 L48 56 H16Z', c, 0.6) + L('M10 40 H54 L48 56 H16Z') + `<circle cx="24" cy="28" r="6" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="40" cy="22" r="8" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="33" cy="10" r="4" fill="${c}"/>`,
  hammer: (c) => F('M14 14 H40 V28 H14Z', c) + L('M14 14 H40 V28 H14Z M34 28 L54 54') + L('M42 10 L48 4 M46 18 L54 16', 2),
  atom: (c) => `<circle cx="32" cy="32" r="6" fill="${c}"/>` + ['0', '60', '120'].map((r) => `<ellipse cx="32" cy="32" rx="24" ry="9" fill="none" stroke="currentColor" stroke-width="2.5" transform="rotate(${r} 32 32)"/>`).join(''),
  ring: (c) => `<ellipse cx="32" cy="36" rx="24" ry="10" fill="none" stroke="${c}" stroke-width="7" opacity="0.6"/><ellipse cx="32" cy="36" rx="24" ry="10" fill="none" stroke="currentColor" stroke-width="2.5"/>` + L('M32 8 V28 M26 14 H38'),
  gem: (c) => F('M24 8 H40 V16 L46 26 V50 A6 6 0 0 1 40 56 H24 A6 6 0 0 1 18 50 V26 L24 16Z', c, 0.3) + F('M18 34 H46 V50 A6 6 0 0 1 40 56 H24 A6 6 0 0 1 18 50Z', c) + L('M24 8 H40 V16 L46 26 V50 A6 6 0 0 1 40 56 H24 A6 6 0 0 1 18 50 V26 L24 16Z'),
  crystal: (c) => F('M32 4 L42 20 L36 58 H28 L22 20Z', c, 0.6) + L('M32 4 L42 20 L36 58 H28 L22 20Z M22 20 H42 M32 4 V58') + F('M14 30 L20 38 L18 56 H12 L10 38Z', c, 0.4) + F('M50 26 L55 34 L54 56 H48 L46 34Z', c, 0.4),
  shard: (c) => F('M20 6 L44 14 L50 40 L30 58 L12 34Z', c, 0.45) + L('M20 6 L44 14 L50 40 L30 58 L12 34Z M20 6 L30 30 L50 40 M30 30 L30 58 M30 30 L12 34'),
  burst: (c) => F('M32 4 L38 22 L56 14 L44 30 L60 40 L40 40 L42 60 L32 44 L22 60 L24 40 L4 40 L20 30 L8 14 L26 22Z', c) + L('M32 4 L38 22 L56 14 L44 30 L60 40 L40 40 L42 60 L32 44 L22 60 L24 40 L4 40 L20 30 L8 14 L26 22Z', 2),
  tube: (c) => L('M8 18 H24 C34 18 34 46 44 46 H56') + `<circle cx="52" cy="46" r="0" />` + F('M44 36 H58 V56 H44Z', c, 0.5) + L('M44 34 V56 H58 V34', 2.5) + F('M8 12 H16 V24 H8Z', c),
  sun: (c) => `<circle cx="32" cy="34" r="12" fill="${c}"/>` + L('M32 6 V14 M32 54 V60 M8 34 H14 M50 34 H58 M14 16 L19 21 M50 16 L45 21 M14 52 L19 47 M50 52 L45 47') + `<circle cx="32" cy="34" r="12" fill="none" stroke="currentColor" stroke-width="3"/>`,
  core: (c) => `<circle cx="32" cy="32" r="18" fill="${c}" opacity="0.35"/><circle cx="32" cy="32" r="10" fill="${c}"/><circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="3" stroke-dasharray="6 5"/><circle cx="28" cy="28" r="3" fill="#fff"/>`,
  loop: (c) => `<path d="M32 32 C20 14 6 22 10 34 C14 46 26 42 32 32 C38 22 50 18 54 30 C58 42 44 50 32 32Z" fill="${c}" opacity="0.4"/>` + L('M32 32 C20 14 6 22 10 34 C14 46 26 42 32 32 C38 22 50 18 54 30 C58 42 44 50 32 32Z') + F('M48 18 L56 22 L50 28Z', 'currentColor'),
  mirror: (c) => `<ellipse cx="32" cy="38" rx="18" ry="18" fill="${c}" opacity="0.5"/><path d="M22 30 L30 24" stroke="#fff" stroke-width="3" stroke-linecap="round"/>` + L('M26 8 H38 M28 8 V21 A18 18 0 1 0 36 21 V8'),
  heart: (c) => F('M32 54 C10 40 8 28 12 20 C16 12 28 12 32 22 C36 12 48 12 52 20 C56 28 54 40 32 54Z', c) + L('M32 54 C10 40 8 28 12 20 C16 12 28 12 32 22 C36 12 48 12 52 20 C56 28 54 40 32 54Z'),
  sludge: (c) => F('M8 44 C12 30 22 34 26 26 C30 18 40 22 42 30 C48 28 56 34 56 44 C56 54 8 54 8 44Z', c) + L('M8 44 C12 30 22 34 26 26 C30 18 40 22 42 30 C48 28 56 34 56 44 C56 54 8 54 8 44Z') + `<circle cx="24" cy="42" r="2.5" fill="currentColor"/><circle cx="38" cy="40" r="2.5" fill="currentColor"/>`,
  book: (c) => F('M12 10 H44 A6 6 0 0 1 50 16 V56 H18 A6 6 0 0 1 12 50Z', c, 0.55) + L('M12 50 V10 H44 A6 6 0 0 1 50 16 V56 H18 A6 6 0 0 1 12 50 A6 6 0 0 1 18 44 H50 M22 20 H40 M22 28 H36', 2.5),
  lens: (c) => `<circle cx="26" cy="26" r="16" fill="${c}" opacity="0.4"/><circle cx="26" cy="26" r="16" fill="none" stroke="currentColor" stroke-width="3"/>` + L('M38 38 L56 56', 6) + L('M18 20 A10 10 0 0 1 26 14', 2),
  cork: (c) => F('M18 14 H46 L42 50 H22Z', c) + L('M18 14 H46 L42 50 H22Z') + L('M14 56 C24 50 40 50 50 56', 2) + `<circle cx="28" cy="26" r="2" fill="currentColor"/><circle cx="36" cy="36" r="2" fill="currentColor"/>`,
  stone: (c) => F('M8 40 L16 24 H50 L56 40 L48 48 H14Z', c, 0.7) + L('M8 40 L16 24 H50 L56 40 L48 48 H14Z M16 24 L20 36 H48 L50 24') + L('M26 16 L30 10 M38 16 L40 8', 2),
  vial: (c) => F('M20 20 H44 V54 H20Z', c, 0.25) + F('M20 34 H44 V54 H20Z', c) + L('M18 20 H46 M20 20 V54 H44 V20 M26 20 V10 H38 V20'),
  coin: (c) => `<circle cx="32" cy="32" r="22" fill="${c}"/><circle cx="32" cy="32" r="22" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="32" cy="32" r="14" fill="none" stroke="currentColor" stroke-width="2"/>` + L('M32 22 V42 M26 26 H36 A4 4 0 0 1 36 34 H28 A4 4 0 0 0 28 42 H38', 2.5),
  scale: (c) => L('M32 8 V54 M20 54 H44 M12 16 H52 M12 16 L4 34 M12 16 L20 34 M52 16 L44 34 M52 16 L60 34') + F('M4 34 A8 6 0 0 0 20 34Z', c) + F('M44 34 A8 6 0 0 0 60 34Z', c),
  tongs: (c) => L('M14 6 C20 24 28 34 28 56 M50 6 C44 24 36 34 36 56 M22 32 C28 36 36 36 42 32') + F('M24 52 H40 V58 H24Z', c),
  hourglass: (c) => F('M20 14 H44 L34 32 L44 50 H20 L30 32Z', c, 0.45) + F('M24 50 H40 L34 42 H30Z', c) + L('M14 8 H50 M14 56 H50 M18 8 C18 22 30 26 30 32 C30 38 18 42 18 56 M46 8 C46 22 34 26 34 32 C34 38 46 42 46 56'),
  rack: (c) => L('M6 34 H58 M10 34 V56 M54 34 V56 M6 44 H58', 3) + [14, 26, 38, 50].map((x) => `<rect x="${x - 4}" y="12" width="8" height="30" rx="4" fill="${c}" opacity="0.7" stroke="currentColor" stroke-width="2.5"/>`).join(''),
  // map nodes
  n_fight: (c) => L('M14 50 L44 20 M44 20 L50 14 M38 14 L50 26 M50 50 L20 20 M20 20 L14 14 M26 14 L14 26', 4) + `<circle cx="32" cy="35" r="5" fill="${c}"/>`,
  n_elite: (c) => F('M32 6 L40 22 L58 24 L44 36 L48 54 L32 45 L16 54 L20 36 L6 24 L24 22Z', c) + L('M32 6 L40 22 L58 24 L44 36 L48 54 L32 45 L16 54 L20 36 L6 24 L24 22Z'),
  n_rest: (c) => F('M32 10 C38 20 44 24 44 34 A12 12 0 0 1 20 34 C20 26 26 22 32 10Z', c) + L('M10 52 L54 44 M10 44 L54 52', 4),
  n_shop: (c) => `<circle cx="32" cy="32" r="18" fill="${c}"/><circle cx="32" cy="32" r="18" fill="none" stroke="currentColor" stroke-width="3"/>` + L('M32 22 V42 M27 26 H35 A4 4 0 0 1 35 33 H29 A4 4 0 0 0 29 40 H37', 3),
  n_treasure: (c) => F('M10 28 H54 V52 H10Z', c) + L('M10 28 H54 V52 H10Z M10 28 C10 16 54 16 54 28 M28 34 H36 V42 H28Z'),
  n_boss: (c) => F('M10 22 H54 L48 48 A6 6 0 0 1 42 54 H22 A6 6 0 0 1 16 48Z', c) + L('M10 22 H54 L48 48 A6 6 0 0 1 42 54 H22 A6 6 0 0 1 16 48Z M16 54 L12 60 M48 54 L52 60') + F('M22 22 C24 12 30 18 32 8 C34 18 40 12 42 22Z', '#ffb36b'),
};

/** icon names usable on cards and relics (map icons excluded) */
export function iconNames() {
  return Object.keys(ICONS).filter((k) => !k.startsWith('n_'));
}

export const ENEMY_BODIES = ['blob', 'wisp', 'flask', 'gear', 'crystal', 'moth', 'crab', 'snake', 'rat', 'owl', 'knight', 'crucible'] as const;

export function icon(name: string, accent: string) {
  const fn = ICONS[name] ?? ICONS.flask;
  return S(fn(accent));
}

export const NODE_ICON: Record<NodeType, string> = { fight: 'n_fight', elite: 'n_elite', rest: 'n_rest', shop: 'n_shop', treasure: 'n_treasure', boss: 'n_boss' };
export const NODE_COLOR: Record<NodeType, string> = notebook
  ? { fight: INK.ink2, elite: INK.vermilion, rest: INK.ochre, shop: INK.ochre, treasure: INK.verdigris, boss: INK.vermilion }
  : { fight: '#7fb7c9', elite: '#f0716a', rest: '#f2b84b', shop: '#e3d26f', treasure: '#c89cf0', boss: '#ff7a3d' };
export const NODE_NAME: Record<NodeType, string> = { fight: '전투', elite: '엘리트', rest: '휴식', shop: '상점', treasure: '보물', boss: '보스' };

// ---------------------------------------------------------------------------
// Enemies (viewBox 200x200)
// ---------------------------------------------------------------------------

function hashId(id: string) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return h >>> 0;
}

function seeded(id: string) {
  let s = hashId(id) || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) % 10000) / 10000;
  };
}

function hsl(h: number, s: number, l: number) {
  return `hsl(${h} ${s}% ${l}%)`;
}

function eyes(n: number, cx: number, cy: number, spread: number, r: number, glow: string) {
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const x = n === 1 ? cx : cx - spread / 2 + (spread * i) / (n - 1);
    const y = cy + (n > 2 ? (i % 2) * 6 - 3 : 0);
    out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x + r * 0.15}" cy="${y + r * 0.1}" r="${r * 0.55}" fill="${glow}"/><circle cx="${x - r * 0.3}" cy="${y - r * 0.35}" r="${r * 0.22}" fill="#fff"/>`);
  }
  return out.join('');
}

function blobPath(rnd: () => number, cx: number, cy: number, r: number, k = 0.18, flatBottom = true) {
  const pts: [number, number][] = [];
  const a1 = rnd() * 6;
  const a2 = rnd() * 6;
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2;
    let rr = r * (1 + k * Math.sin(3 * t + a1) * 0.6 + k * Math.sin(5 * t + a2) * 0.4);
    let y = cy + Math.sin(t) * rr * 0.9;
    if (flatBottom && y > cy + r * 0.62) y = cy + r * 0.62 + (y - cy - r * 0.62) * 0.2;
    pts.push([cx + Math.cos(t) * rr, y]);
    rr = 0;
  }
  let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[i];
    const p1 = pts[(i + 1) % pts.length];
    const mx = (p0[0] + p1[0]) / 2;
    const my = (p0[1] + p1[1]) / 2;
    d += ` Q${p0[0].toFixed(1)} ${p0[1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  return d + 'Z';
}

function grad(id: string, h: number, s = 70, l1 = 62, l2 = 30) {
  return `<radialGradient id="${id}" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="${hsl(h, s, l1)}"/><stop offset="1" stop-color="${hsl(h, s, l2)}"/></radialGradient>`;
}

export function enemyArt(def: EnemyDef) {
  const gen = generatedArt(def.id);
  if (gen) return `<img class="gen-art" src="${gen}" alt="${def.name}">`;
  const rnd = seeded(def.id);
  const h = def.look.hue;
  const gid = `g_${def.id}`;
  const dark = hsl(h, 40, 14);
  const glow = def.tier === 'normal' ? '#1b1b2a' : '#ff3b3b';
  let body = '';
  const shadow = `<ellipse cx="100" cy="184" rx="64" ry="9" fill="#000" opacity="0.35"/>`;
  switch (def.look.body) {
    case 'blob': {
      const d = blobPath(rnd, 100, 118, 58, 0.16);
      body = `<path d="${d}" fill="url(#${gid})" stroke="${dark}" stroke-width="4"/>
        <path d="M58 150 q4 22 10 0 M132 152 q5 24 11 0" fill="${hsl(h, 70, 45)}" stroke="${dark}" stroke-width="3"/>
        <path d="M72 82 q16 -16 34 -8" stroke="#fff" stroke-width="7" stroke-linecap="round" fill="none" opacity="0.55"/>
        <path d="M60 60 L70 44 L84 52 L96 38 L104 50 L118 40" stroke="#cfe" stroke-width="3" fill="none" opacity="0.7"/>
        ${eyes(def.look.eyes, 100, 112, 40, 11, glow)}
        <path d="M84 138 q16 10 32 0" stroke="${dark}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
      break;
    }
    case 'wisp': {
      const d = blobPath(rnd, 100, 92, 46, 0.22, false);
      body = `<path d="M60 110 C50 150 90 150 84 176 C110 160 96 140 130 150 C150 130 150 110 140 104Z" fill="${hsl(h, 50, 40)}" opacity="0.7"/>
        <path d="${d}" fill="url(#${gid})" opacity="0.92"/>
        <circle cx="62" cy="54" r="9" fill="${hsl(h, 60, 70)}" opacity="0.5"/><circle cx="146" cy="70" r="6" fill="${hsl(h, 60, 70)}" opacity="0.5"/>
        ${eyes(2, 100, 90, 34, 9, '#ffe066')}
        <path d="M86 112 q14 -6 28 0" stroke="${dark}" stroke-width="4" fill="none" stroke-linecap="round"/>`;
      break;
    }
    case 'moth': {
      body = `<path d="M100 96 C60 40 20 50 26 92 C30 120 70 116 100 104Z" fill="url(#${gid})" stroke="${dark}" stroke-width="3"/>
        <path d="M100 96 C140 40 180 50 174 92 C170 120 130 116 100 104Z" fill="url(#${gid})" stroke="${dark}" stroke-width="3"/>
        <path d="M100 108 C70 120 46 150 64 166 C80 176 96 140 100 116Z" fill="${hsl(h, 80, 45)}" stroke="${dark}" stroke-width="3"/>
        <path d="M100 108 C130 120 154 150 136 166 C120 176 104 140 100 116Z" fill="${hsl(h, 80, 45)}" stroke="${dark}" stroke-width="3"/>
        <circle cx="52" cy="84" r="9" fill="#ffd36b"/><circle cx="148" cy="84" r="9" fill="#ffd36b"/>
        <path d="M40 60 q6 -8 10 -2 M150 58 q6 -8 10 -2" stroke="#ffe7a0" stroke-width="3" fill="none"/>
        <ellipse cx="100" cy="112" rx="13" ry="34" fill="${hsl(h, 30, 22)}"/>
        <path d="M94 80 Q84 50 72 46 M106 80 Q116 50 128 46" stroke="${dark}" stroke-width="3" fill="none"/>
        ${eyes(2, 100, 90, 14, 6, glow)}`;
      break;
    }
    case 'gear': {
      const teeth: string[] = [];
      const n = def.id === 'rust_golem' ? 12 : 10;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const x = 100 + Math.cos(a) * 62;
        const y = 106 + Math.sin(a) * 62;
        teeth.push(`<rect x="${x - 9}" y="${y - 9}" width="18" height="18" rx="3" fill="${hsl(h, 45, 38)}" stroke="${dark}" stroke-width="3" transform="rotate(${(a * 180) / Math.PI} ${x} ${y})"/>`);
      }
      const owl = def.id === 'clock_owl';
      body = `${teeth.join('')}<circle cx="100" cy="106" r="58" fill="url(#${gid})" stroke="${dark}" stroke-width="4"/>
        <circle cx="100" cy="106" r="40" fill="none" stroke="${hsl(h, 40, 26)}" stroke-width="4" stroke-dasharray="5 7"/>
        ${owl ? '' : `<rect x="40" y="148" width="22" height="34" rx="6" fill="${hsl(h, 40, 30)}" stroke="${dark}" stroke-width="3"/><rect x="138" y="148" width="22" height="34" rx="6" fill="${hsl(h, 40, 30)}" stroke="${dark}" stroke-width="3"/>`}
        <path d="M70 70 l8 6 M126 66 l10 -4 M84 150 l6 6" stroke="#8a3b1a" stroke-width="5" stroke-linecap="round" opacity="0.7"/>
        ${eyes(def.look.eyes, 100, 100, 36, 15, '#ff4a2a')}`;
      break;
    }
    case 'owl': {
      body = `<ellipse cx="100" cy="114" rx="56" ry="64" fill="url(#${gid})" stroke="${dark}" stroke-width="4"/>
        <path d="M52 70 L60 40 L80 60 M148 70 L140 40 L120 60" fill="${hsl(h, 60, 40)}" stroke="${dark}" stroke-width="4" stroke-linejoin="round"/>
        ${[0, 1, 2, 3].map((i) => `<path d="M${70 + i * 6} ${130 + i * 10} q30 10 ${60 - i * 12} 0" stroke="${hsl(h, 50, 30)}" stroke-width="4" fill="none"/>`).join('')}
        <circle cx="76" cy="96" r="22" fill="${hsl(h, 30, 85)}" stroke="${dark}" stroke-width="4"/><circle cx="124" cy="96" r="22" fill="${hsl(h, 30, 85)}" stroke="${dark}" stroke-width="4"/>
        <circle cx="76" cy="96" r="10" fill="#222"/><circle cx="124" cy="96" r="10" fill="#222"/><circle cx="72" cy="92" r="3" fill="#fff"/><circle cx="120" cy="92" r="3" fill="#fff"/>
        <path d="M94 112 L100 126 L106 112Z" fill="#f2a83b" stroke="${dark}" stroke-width="3"/>
        <path d="M156 100 h18 v-8 h8 v20 h-8 v-8" fill="none" stroke="${hsl(h, 60, 50)}" stroke-width="5"/>`;
      break;
    }
    case 'crystal': {
      const legs: string[] = [];
      for (let i = 0; i < 4; i++) {
        const y = 100 + i * 14;
        legs.push(`<path d="M80 ${y} L${44 - i * 4} ${y - 30 + i * 6} L${24 - i * 2} ${y + 40}" stroke="${hsl(h, 60, 80)}" stroke-width="5" fill="none" stroke-linejoin="round"/>`);
        legs.push(`<path d="M120 ${y} L${156 + i * 4} ${y - 30 + i * 6} L${176 + i * 2} ${y + 40}" stroke="${hsl(h, 60, 80)}" stroke-width="5" fill="none" stroke-linejoin="round"/>`);
      }
      body = `${legs.join('')}
        <path d="M100 56 L132 92 L120 150 L80 150 L68 92Z" fill="url(#${gid})" stroke="${hsl(h, 60, 85)}" stroke-width="3" opacity="0.9"/>
        <path d="M100 56 L100 150 M68 92 L132 92 M80 150 L100 92 L120 150" stroke="#fff" stroke-width="1.5" opacity="0.5" fill="none"/>
        ${eyes(4, 100, 80, 30, 6, '#36c8ff')}`;
      break;
    }
    case 'crab': {
      body = `<path d="M40 118 C30 90 20 80 30 64 C40 52 56 60 52 76 L44 76 C50 88 58 100 62 116Z" fill="${hsl(h, 30, 80)}" stroke="${dark}" stroke-width="4"/>
        <path d="M160 118 C170 90 180 80 170 64 C160 52 144 60 148 76 L156 76 C150 88 142 100 138 116Z" fill="${hsl(h, 30, 80)}" stroke="${dark}" stroke-width="4"/>
        ${[0, 1, 2].map((i) => `<path d="M${64 - i * 4} ${140 + i * 8} L${36 - i * 8} ${166 + i * 4} M${136 + i * 4} ${140 + i * 8} L${164 + i * 8} ${166 + i * 4}" stroke="${dark}" stroke-width="5" stroke-linecap="round"/>`).join('')}
        <ellipse cx="100" cy="132" rx="54" ry="34" fill="url(#${gid})" stroke="${dark}" stroke-width="4"/>
        ${Array.from({ length: 9 }, () => { const x = 60 + rnd() * 80; const y = 108 + rnd() * 30; const s = 5 + rnd() * 7; return `<rect x="${x}" y="${y}" width="${s}" height="${s}" fill="#fff" opacity="0.85" transform="rotate(${rnd() * 90} ${x} ${y})" stroke="${hsl(h, 20, 70)}"/>`; }).join('')}
        <path d="M84 104 V86 M116 104 V86" stroke="${dark}" stroke-width="4"/>
        ${eyes(2, 100, 84, 32, 7, glow)}`;
      break;
    }
    case 'snake': {
      body = `<path d="M40 170 C20 150 60 130 100 146 C140 162 176 140 160 118 C146 98 110 112 96 96 C84 80 100 56 122 60" stroke="${dark}" stroke-width="34" fill="none" stroke-linecap="round"/>
        <path d="M40 170 C20 150 60 130 100 146 C140 162 176 140 160 118 C146 98 110 112 96 96 C84 80 100 56 122 60" stroke="url(#${gid})" stroke-width="28" fill="none" stroke-linecap="round"/>
        <path d="M44 162 C40 150 70 142 100 152 M150 128 C150 116 130 112 114 108" stroke="#fff" stroke-width="4" fill="none" opacity="0.6"/>
        <ellipse cx="128" cy="58" rx="26" ry="18" fill="url(#${gid})" stroke="${dark}" stroke-width="4"/>
        <path d="M152 62 L166 66 M166 66 l6 -4 M166 66 l6 5" stroke="#e8516a" stroke-width="3" fill="none"/>
        ${eyes(2, 130, 52, 18, 5, '#ff5a7a')}`;
      break;
    }
    case 'rat': {
      body = `<path d="M150 150 C176 150 186 120 172 104" stroke="${hsl(h, 50, 75)}" stroke-width="6" fill="none" stroke-linecap="round"/>
        <ellipse cx="104" cy="134" rx="52" ry="40" fill="url(#${gid})" stroke="${dark}" stroke-width="4"/>
        <circle cx="70" cy="80" r="20" fill="${hsl(h, 60, 85)}" stroke="${dark}" stroke-width="4"/><circle cx="70" cy="80" r="10" fill="${hsl(h, 70, 70)}"/>
        <circle cx="122" cy="78" r="20" fill="${hsl(h, 60, 85)}" stroke="${dark}" stroke-width="4"/><circle cx="122" cy="78" r="10" fill="${hsl(h, 70, 70)}"/>
        <ellipse cx="96" cy="108" rx="34" ry="28" fill="${hsl(h, 20, 92)}" stroke="${dark}" stroke-width="4"/>
        <rect x="114" y="62" width="18" height="12" rx="2" fill="#ffd36b" stroke="${dark}" stroke-width="2"/>
        <circle cx="82" cy="104" r="5" fill="#e8336a"/><circle cx="108" cy="104" r="5" fill="#e8336a"/>
        <circle cx="95" cy="120" r="5" fill="${hsl(h, 70, 60)}"/>
        <path d="M80 122 L58 118 M80 126 L60 130 M110 122 L132 118 M110 126 L130 130" stroke="${dark}" stroke-width="2"/>`;
      break;
    }
    case 'knight': {
      body = `<path d="M54 178 L60 120 L140 120 L146 178Z" fill="${hsl(h, 10, 28)}" stroke="#111" stroke-width="4"/>
        <path d="M46 88 Q100 64 154 88 L148 150 Q100 166 52 150Z" fill="url(#${gid})" stroke="#111" stroke-width="4"/>
        <path d="M72 100 H128 V140 Q100 152 72 140Z" fill="#2a0a04" stroke="#111" stroke-width="3"/>
        <path d="M82 138 C82 120 92 118 92 106 C98 118 104 112 102 100 C112 112 118 124 118 138Z" fill="#ff9a2a"/>
        <path d="M90 138 C92 128 98 126 100 118 C104 126 110 130 110 138Z" fill="#ffe27a"/>
        ${[78, 92, 108, 122].map((x) => `<line x1="${x}" y1="100" x2="${x}" y2="142" stroke="#111" stroke-width="3"/>`).join('')}
        <path d="M70 30 H130 V72 Q100 84 70 72Z" fill="${hsl(h, 12, 34)}" stroke="#111" stroke-width="4"/>
        <rect x="80" y="48" width="40" height="8" fill="#ff5a2a"/>
        <path d="M100 30 V14" stroke="#111" stroke-width="5"/><path d="M100 14 q10 -8 4 -14" stroke="#ff9a2a" stroke-width="4" fill="none"/>
        <path d="M160 60 L172 176" stroke="#ccc" stroke-width="8" stroke-linecap="round"/><path d="M150 96 H176" stroke="#555" stroke-width="7" stroke-linecap="round"/>`;
      break;
    }
    case 'flask': {
      body = `<path d="M80 22 H120 V60 C150 76 166 100 160 134 C152 168 128 184 100 184 C72 184 48 168 40 134 C34 100 50 76 80 60Z" fill="${hsl(h, 50, 70)}" opacity="0.25" stroke="${hsl(h, 50, 80)}" stroke-width="4"/>
        <path d="M46 122 C80 112 120 132 154 120 C158 158 132 180 100 180 C68 180 44 160 46 122Z" fill="${hsl(h, 60, 45)}" opacity="0.7"/>
        <ellipse cx="100" cy="128" rx="34" ry="36" fill="url(#${gid})" stroke="${dark}" stroke-width="3"/>
        <path d="M72 150 q-14 10 -18 24 M128 150 q14 10 18 24 M70 120 q-18 -4 -26 6 M130 120 q18 -4 26 6" stroke="${hsl(h, 50, 60)}" stroke-width="7" fill="none" stroke-linecap="round"/>
        ${eyes(3, 100, 122, 34, 8, glow)}
        <path d="M76 22 H124" stroke="${hsl(h, 50, 80)}" stroke-width="6" stroke-linecap="round"/>
        <circle cx="128" cy="86" r="4" fill="#fff" opacity="0.6"/><circle cx="64" cy="100" r="3" fill="#fff" opacity="0.6"/>`;
      break;
    }
    case 'crucible': {
      body = `<path d="M54 170 L44 196 M146 170 L156 196 M76 176 L72 198 M124 176 L128 198" stroke="#222" stroke-width="10" stroke-linecap="round"/>
        <path d="M22 62 H178 L162 158 Q156 180 132 180 H68 Q44 180 38 158Z" fill="url(#${gid})" stroke="#111" stroke-width="5"/>
        <ellipse cx="100" cy="62" rx="80" ry="16" fill="#3a1408" stroke="#111" stroke-width="5"/>
        <ellipse cx="100" cy="62" rx="70" ry="11" fill="#ff7a1a"/>
        <ellipse cx="100" cy="60" rx="50" ry="6" fill="#ffd36b"/>
        <path d="M168 66 C176 90 170 104 178 120 C184 104 186 86 176 64Z" fill="#ff8a2a"/>
        <path d="M34 68 C28 84 36 92 30 108" stroke="#ff8a2a" stroke-width="7" fill="none" stroke-linecap="round"/>
        ${eyes(2, 100, 112, 56, 15, '#ff3b1a')}
        <path d="M70 146 Q100 132 130 146 L124 154 L112 146 L100 156 L88 146 L76 154Z" fill="#ffb84a" stroke="#111" stroke-width="3"/>
        <path d="M60 34 q6 -16 0 -26 M100 30 q8 -14 2 -26 M140 34 q6 -16 0 -26" stroke="#bbb" stroke-width="4" fill="none" opacity="0.4"/>`;
      break;
    }
  }
  const s = def.tier === 'normal' ? 70 : 80;
  return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="enemy-svg"><defs>${grad(gid, h, s)}</defs>${shadow}${body}</svg>`;
}

export type Pose = 'idle' | 'attack' | 'hit';

/** energy as liquid in a round flask, with moving waves */
export function energyOrb(energy: number, max: number) {
  const level = Math.max(0, Math.min(1, energy / Math.max(1, max)));
  const y = 92 - level * 84;
  const wave = (dy: number) => `M0 ${y + dy} q12.5 -6 25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 t25 0 V110 H0Z`;
  return `<div class="energy" title="에너지 ${energy}/${max}">
    <svg viewBox="0 0 100 100" class="orb"><defs><clipPath id="orbclip"><circle cx="50" cy="50" r="45"/></clipPath>
      <radialGradient id="orbglass" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/><stop offset="0.5" stop-color="#ffffff" stop-opacity="0.04"/><stop offset="1" stop-color="#000" stop-opacity="0.3"/></radialGradient></defs>
      <circle cx="50" cy="50" r="45" fill="#082128"/>
      <g clip-path="url(#orbclip)"><path class="wv w2" d="${wave(3)}" fill="#1f9aa8"/><path class="wv w1" d="${wave(0)}" fill="#5fe6f5"/>
        <circle class="bub b1" cx="34" cy="88" r="3" fill="#c6fbff"/><circle class="bub b2" cx="62" cy="92" r="2.2" fill="#c6fbff"/></g>
      <circle cx="50" cy="50" r="45" fill="url(#orbglass)" stroke="#bff6ff" stroke-width="4"/>
    </svg><b>${energy}</b><span>/${max}</span></div>`;
}

/** the lab behind the fight: window light, shelves of glowing flasks, pipes; redder near the boss */
export function labScene(turn: number, floor: number, floors: number) {
  const depth = Math.max(0, floor) / Math.max(1, floors - 1);
  const hue = 190 - depth * 170;
  const flasks: string[] = [];
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const [sy, count] of [[150, 9], [250, 8]] as const) {
    for (let i = 0; i < count; i++) {
      const x = 60 + i * 120 + rnd() * 40;
      const h = 30 + rnd() * 34;
      const fh = (hue + rnd() * 120 - 60 + 360) % 360;
      const glow = rnd() > 0.55;
      flasks.push(`<g opacity="${glow ? 0.95 : 0.55}"><path d="M${x - 7} ${sy - h} h14 v${h * 0.35} l${10 + h * 0.15} ${h * 0.55} a6 6 0 0 1 -5 ${h * 0.1} h${-38 - h * 0.3} a6 6 0 0 1 -5 ${-h * 0.1} l${10 + h * 0.15} ${-h * 0.55}z" fill="hsl(${fh} 70% ${glow ? 55 : 30}%)" ${glow ? `filter="url(#sglow)"` : ''}/><rect x="${x - 9}" y="${sy - h - 5}" width="18" height="6" rx="2" fill="#2a3a40"/></g>`);
    }
  }
  const bubbles = Array.from({ length: 14 }, (_, i) => `<span style="left:${(i * 73) % 100}%;animation-delay:${(i * 0.73) % 6}s;animation-duration:${6 + (i % 5)}s;width:${4 + (i % 4) * 3}px;height:${4 + (i % 4) * 3}px"></span>`).join('');
  return `<svg viewBox="0 0 1200 520" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="swall" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 40% 9%)"/><stop offset="1" stop-color="hsl(${hue} 35% 5%)"/></linearGradient>
        <linearGradient id="sbeam" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="hsl(${hue + 20} 90% 80%)" stop-opacity="0.16"/><stop offset="1" stop-color="hsl(${hue + 20} 90% 80%)" stop-opacity="0"/></linearGradient>
        <filter id="sglow" x="-1" y="-1" width="3" height="3"><feGaussianBlur stdDeviation="5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      </defs>
      <rect width="1200" height="520" fill="url(#swall)"/>
      <path d="M520 0 h160 v120 a80 80 0 0 1 -160 0z" fill="hsl(${hue + 20} 50% 18%)" opacity="0.9"/>
      <path d="M535 10 h130 v110 a65 65 0 0 1 -130 0z" fill="hsl(${hue + 20} 70% 45%)" opacity="0.25"/>
      <path d="M520 60 L380 520 H900 L680 60z" fill="url(#sbeam)"/>
      <path d="M0 40 H1200 M0 70 H1200" stroke="hsl(${hue} 30% 16%)" stroke-width="10"/>
      <path d="M90 40 V0 M1110 40 V0 M300 70 C300 110 340 110 340 150" stroke="hsl(${hue} 25% 22%)" stroke-width="8" fill="none"/>
      <rect x="20" y="150" width="1160" height="10" fill="hsl(${hue} 25% 16%)"/>
      <rect x="20" y="250" width="1160" height="10" fill="hsl(${hue} 25% 16%)"/>
      ${flasks.join('')}
      <rect x="0" y="380" width="1200" height="140" fill="hsl(${hue} 30% 6%)"/>
      <path d="M0 380 H1200" stroke="hsl(${hue} 40% 24%)" stroke-width="3"/>
    </svg><div class="bubbles">${bubbles}</div><div class="turnmark" data-turn="${turn}"></div>`;
}

/** notebook page behind the fight: graph paper, margin rule, faint ink sketches, a ring stain; deeper floors get more marginal notes */
export function notebookScene(floor: number, floors: number) {
  const depth = Math.max(0, floor) / Math.max(1, floors - 1);
  const sketch = (x: number, y: number, s: number, rot: number) =>
    `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})" fill="none" stroke="${INK.ink2}" stroke-width="1.6" stroke-linecap="round" opacity="0.32">
      <path d="M-10 -60 h20 M-7 -60 v26 L-34 18 a8 8 0 0 0 7 12 h54 a8 8 0 0 0 7 -12 L7 -34 v-26"/>
      <path d="M-26 6 h52" stroke-dasharray="3 4"/><path d="M-20 14 l6 -6 M-8 16 l6 -7 M4 15 l6 -6 M14 12 l4 -4"/>
    </g>`;
  const notes = ['반응 온도 기록', '시료 7 — 부식 진행', '균열 관찰됨', '주의: 휘발성', '증류 2회차', '대도가니 접근 금지'];
  const shown = notes.slice(0, 2 + Math.round(depth * 4));
  return `<svg viewBox="0 0 1200 520" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <pattern id="nbgrid" width="24" height="24" patternUnits="userSpaceOnUse"><path d="M24 0 H0 V24" fill="none" stroke="#c9b993" stroke-width="0.6" opacity="0.55"/></pattern>
        <filter id="nbpaper"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.27  0 0 0 0 0.16  0 0 0 0.07 0"/></filter>
      </defs>
      <rect width="1200" height="520" fill="${INK.paper}"/>
      <rect width="1200" height="520" fill="url(#nbgrid)"/>
      <rect width="1200" height="520" filter="url(#nbpaper)"/>
      <path d="M90 0 V520" stroke="${INK.vermilion}" stroke-width="1.4" opacity="0.45"/>
      ${sketch(250, 170, 1.2, -8)}${sketch(980, 140, 1.5, 10)}${sketch(640, 110, 0.9, 3)}
      <circle cx="1050" cy="400" r="58" fill="none" stroke="#8a5a2a" stroke-width="7" opacity="0.08"/>
      <circle cx="1050" cy="400" r="52" fill="none" stroke="#8a5a2a" stroke-width="2" opacity="0.1"/>
      ${shown.map((t, i) => `<text x="${110 + (i % 3) * 360}" y="${44 + Math.floor(i / 3) * 26}" font-family="Gowun Batang, serif" font-size="15" fill="${INK.ink2}" opacity="0.38" transform="rotate(${i % 2 ? -1.5 : 1} 0 0)">${t}</text>`).join('')}
    </svg>`;
}

export type FxKind = 'slash' | 'block' | 'heal' | 'buff' | 'debuff' | 'curse';

/** built-in effect drawings, used when no effect picture was uploaded */
export function effectSvg(kind: FxKind) {
  const body: Record<FxKind, string> = {
    slash: `<path d="M20 160 Q90 90 180 30" stroke="#fff" stroke-width="10" fill="none" stroke-linecap="round"/><path d="M40 175 Q105 105 190 55" stroke="#ff8a6b" stroke-width="6" fill="none" stroke-linecap="round" opacity="0.9"/><path d="M15 130 Q75 80 150 25" stroke="#ffd0c4" stroke-width="4" fill="none" stroke-linecap="round" opacity="0.7"/>`,
    block: `<path d="M100 20 L165 45 V95 C165 140 135 165 100 180 C65 165 35 140 35 95 V45Z" fill="#6bc8ff55" stroke="#bfe8ff" stroke-width="7"/><path d="M100 50 V150 M60 85 H140" stroke="#e8f7ff" stroke-width="5" opacity="0.8"/>`,
    heal: `<circle cx="100" cy="100" r="70" fill="#7ee08a33"/><path d="M100 50 V150 M50 100 H150" stroke="#9ff5a8" stroke-width="22" stroke-linecap="round"/><circle cx="40" cy="60" r="7" fill="#c9ffd0"/><circle cx="165" cy="140" r="6" fill="#c9ffd0"/>`,
    buff: `<path d="M60 150 V80 L35 80 L70 35 L105 80 L80 80 V150Z" fill="#ffd36b" stroke="#fff3c4" stroke-width="4"/><path d="M125 160 V95 L105 95 L135 55 L165 95 L145 95 V160Z" fill="#ffd36bcc" stroke="#fff3c4" stroke-width="4"/>`,
    debuff: `<path d="M100 100 m-60 0 a60 60 0 1 0 120 0 a45 45 0 1 0 -90 0 a30 30 0 1 0 60 0 a15 15 0 1 0 -30 0" stroke="#c89cf0" stroke-width="9" fill="none" stroke-linecap="round"/>`,
    curse: `<path d="M30 140 C40 100 70 110 80 85 C90 60 125 70 128 95 C150 90 175 110 172 140 C170 170 30 170 30 140Z" fill="#8a8f94" stroke="#d0d4d8" stroke-width="5"/><circle cx="80" cy="130" r="7" fill="#2a2d30"/><circle cx="125" cy="125" r="7" fill="#2a2d30"/>`,
  };
  return `<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" class="fxsvg fx-${kind}">${body[kind]}</svg>`;
}

export function cardFxKind(def: CardDef): FxKind {
  if (def.type === 'attack') return 'slash';
  const f = def.fx[0];
  if (!f) return 'buff';
  if (f.k === 'block') return 'block';
  if (f.k === 'heal') return 'heal';
  if (f.k === 'apply' || f.k === 'double') return 'debuff';
  return 'buff';
}

export function moveFxKind(m: MoveDef): FxKind {
  if (m.fx.some((f) => f.k === 'atk')) return 'slash';
  if (m.fx.some((f) => f.k === 'heal')) return 'heal';
  if (m.fx.some((f) => f.k === 'junk')) return 'curse';
  if (m.fx.some((f) => f.k === 'debuff')) return 'debuff';
  if (m.fx.some((f) => f.k === 'block' || f.k === 'blockAll') && !m.fx.some((f) => f.k === 'buff')) return 'block';
  return 'buff';
}

/** effect kinds that land on the other side (enemy for cards, player for enemy moves) */
export function fxOnTarget(kind: FxKind) {
  return kind === 'slash' || kind === 'debuff' || kind === 'curse';
}

/** accepts the older plain data-URL form too */
export function poseArt(v: PoseArt | string | undefined): PoseArt | null {
  if (!v) return null;
  if (typeof v === 'string') return { src: v, frames: 1, fps: 8, fw: 1, fh: 1 };
  return v;
}

/** one picture, or an animated sprite sheet (loops for idle, plays once for attack/hit) */
export function spriteHtml(v: PoseArt | string | undefined, loop: boolean) {
  const a = poseArt(v);
  if (!a) return '';
  if (a.frames <= 1) return `<img class="pimg" src="${a.src}" alt="">`;
  const dur = (a.frames / a.fps).toFixed(3);
  return `<div class="sprite ${loop ? 'loop' : 'once'}" style="--n:${a.frames};--dur:${dur}s;background-image:url('${a.src}');aspect-ratio:${a.fw}/${a.fh}"></div>`;
}

/** the default player, drawn in code; attack throws the flask, hit flinches backwards */
export function playerArt(hue = 190, pose: Pose = 'idle') {
  const gid = `cloak_${pose}_${hue}`;
  const eyes =
    pose === 'hit'
      ? `<path d="M80 77 l12 12 M92 77 l-12 12 M108 77 l12 12 M120 77 l-12 12" stroke="#ff6b5e" stroke-width="3.5" stroke-linecap="round"/>`
      : `<circle cx="83" cy="80" r="3" fill="#fff"/><circle cx="111" cy="80" r="3" fill="#fff"/>`;
  const mouth = pose === 'hit' ? `<ellipse cx="100" cy="106" rx="6" ry="5" fill="#7a4a3a"/>` : pose === 'attack' ? `<path d="M88 102 q12 10 24 0" stroke="#7a4a3a" stroke-width="3.5" fill="none" stroke-linecap="round"/>` : `<path d="M90 104 q10 6 20 0" stroke="#7a4a3a" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  const arm =
    pose === 'attack'
      ? `<path d="M128 132 C146 124 160 118 176 112" stroke="#f1c9a5" stroke-width="10" stroke-linecap="round"/>
         <g transform="translate(182 84) rotate(40)"><path d="M-14 16 L-6 2 V-14 H4 V2 L12 16 A6 6 0 0 1 8 26 H-10 A6 6 0 0 1 -14 16Z" fill="#a5ff7a" opacity="0.9" stroke="#0c1820" stroke-width="3"/></g>
         <path d="M150 104 q12 -18 26 -26 M154 116 q16 -10 30 -10" stroke="#a5ff7a" stroke-width="3" fill="none" stroke-linecap="round" opacity="0.7"/>
         <circle cx="196" cy="70" r="4" fill="#a5ff7a"/><circle cx="190" cy="56" r="3" fill="#a5ff7a"/><circle cx="198" cy="100" r="3" fill="#a5ff7a"/>`
      : `<path d="M140 130 L150 116 V100 H160 V116 L170 130 A6 6 0 0 1 166 140 H144 A6 6 0 0 1 140 130Z" fill="#a5ff7a" opacity="0.85" stroke="#0c1820" stroke-width="3"/>
         <path d="M128 140 C138 136 142 132 146 128" stroke="#f1c9a5" stroke-width="10" stroke-linecap="round"/>
         <circle cx="156" cy="92" r="3" fill="#a5ff7a"/><circle cx="162" cy="80" r="2" fill="#a5ff7a"/>`;
  const body = `
    <path d="M52 188 C52 120 66 92 100 92 C134 92 148 120 148 188Z" fill="url(#${gid})" stroke="#0c1820" stroke-width="4"/>
    <path d="M60 80 C60 36 140 36 140 80 L136 112 C120 124 80 124 64 112Z" fill="hsl(${hue} 32% 28%)" stroke="#0c1820" stroke-width="4"/>
    <ellipse cx="100" cy="88" rx="30" ry="28" fill="#f1c9a5"/>
    <rect x="70" y="74" width="60" height="18" rx="9" fill="#1d2b33"/>
    <circle cx="86" cy="83" r="10" fill="#7ee0ff" stroke="#c7a35a" stroke-width="4"/><circle cx="114" cy="83" r="10" fill="#7ee0ff" stroke="#c7a35a" stroke-width="4"/>
    ${eyes}${mouth}
    <path d="M96 128 L104 128 L104 188 L96 188Z" fill="#c7a35a" opacity="0.6"/>
    ${arm}`;
  const tilt = pose === 'attack' ? 'rotate(6 100 190) translate(6 0)' : pose === 'hit' ? 'rotate(-9 100 190) translate(-10 0)' : '';
  const flash = pose === 'hit' ? `<path d="M30 40 l10 6 M24 70 l12 2 M34 100 l10 -4" stroke="#ff6b5e" stroke-width="4" stroke-linecap="round"/>` : '';
  return `<svg viewBox="0 0 210 200" xmlns="http://www.w3.org/2000/svg" class="player-svg pose-${pose}">
    <defs><linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="hsl(${hue} 32% 36%)"/><stop offset="1" stop-color="hsl(${hue} 36% 17%)"/></linearGradient></defs>
    <ellipse cx="100" cy="190" rx="58" ry="8" fill="#000" opacity="0.35"/>
    ${flash}<g transform="${tilt}" >${body}</g>
  </svg>`;
}
