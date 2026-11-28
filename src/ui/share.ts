// Share format for editor content. A share holds any of three parts:
// player (stats + starting deck), cards, enemies (enemies + encounters).
// It travels as a .json file or as a link whose #share= part is deflate-compressed base64url.

import type { CardDef, EncounterDef, EnemyDef, PlayerDef } from '../engine/types';

export interface ShareParts {
  player?: PlayerDef;
  cards?: CardDef[];
  enemies?: { enemies: EnemyDef[]; encounters: EncounterDef[] };
  /** pictures made or uploaded in the browser: item id → data URL (files only, too big for links) */
  art?: Record<string, string>;
}

export interface Share {
  app: 'decklab';
  v: 1;
  name: string;
  parts: ShareParts;
}

export function makeShare(name: string, parts: ShareParts): Share {
  return { app: 'decklab', v: 1, name, parts };
}

/** accepts the share format and the older whole-set file ({cards, enemies, encounters}) */
export function readShare(data: unknown): Share {
  const d = data as Record<string, unknown>;
  if (d && d.app === 'decklab' && d.parts && typeof d.parts === 'object') {
    const p = d.parts as ShareParts;
    if (p.cards && !Array.isArray(p.cards)) throw new Error('cards가 배열이 아닙니다');
    if (p.enemies && (!Array.isArray(p.enemies.enemies) || !Array.isArray(p.enemies.encounters))) throw new Error('enemies 형식이 올바르지 않습니다');
    if (p.player && !Array.isArray(p.player.deck)) throw new Error('player 형식이 올바르지 않습니다');
    if (p.art) for (const [k, v] of Object.entries(p.art)) if (!/^[a-z0-9_]{1,40}$/.test(k) || typeof v !== 'string' || !/^data:image\/(png|jpeg|webp|gif);base64,/.test(v)) throw new Error('그림 형식이 올바르지 않습니다');
    return { app: 'decklab', v: 1, name: String(d.name ?? ''), parts: p };
  }
  if (d && Array.isArray(d.cards) && Array.isArray(d.enemies) && Array.isArray(d.encounters)) {
    const parts: ShareParts = { cards: d.cards as CardDef[], enemies: { enemies: d.enemies as EnemyDef[], encounters: d.encounters as EncounterDef[] } };
    if (d.player) parts.player = d.player as PlayerDef;
    return { app: 'decklab', v: 1, name: '', parts };
  }
  throw new Error('Deck Lab 공유 파일이 아닙니다');
}

function toB64url(bytes: Uint8Array) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function encodeShare(share: Share): Promise<string> {
  const stream = new Blob([JSON.stringify(share)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return toB64url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

export async function decodeShare(code: string): Promise<Share> {
  const stream = new Blob([fromB64url(code)]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return readShare(JSON.parse(await new Response(stream).text()));
}

export function shareLink(code: string) {
  return `${location.origin}${location.pathname}#share=${code}`;
}
