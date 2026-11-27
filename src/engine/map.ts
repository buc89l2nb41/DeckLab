import { rand, randInt, weighted } from './rng';
import type { Rng } from './rng';
import type { MapData, MapNode, NodeType } from './types';

// The lab map: columns left to right, 4 rows. Each node links to nodes in the next column
// that are at most one row away. Fixed columns: first = fights, middle = treasure,
// last before the boss = rest. Elites only from column 4 on.

const ROWS = 4;

export function generateMap(r: Rng, cols: number): MapData {
  const nodes: MapNode[] = [];
  const byCol: MapNode[][] = [];
  const treasureCol = Math.floor((cols - 1) / 2);
  for (let col = 0; col < cols; col++) {
    const list: MapNode[] = [];
    if (col === cols - 1) {
      list.push({ id: nodes.length, col, row: 1.5, type: 'boss', next: [] });
      nodes.push(list[0]);
    } else {
      const count = col === 0 ? 3 : randInt(r, 2, 4);
      const rows = [0, 1, 2, 3];
      // choose `count` rows, keep them sorted
      while (rows.length > count) rows.splice(Math.floor(rand(r) * rows.length), 1);
      for (const row of rows) {
        const node: MapNode = { id: nodes.length, col, row, type: pickType(r, col, cols, treasureCol), next: [] };
        nodes.push(node);
        list.push(node);
      }
    }
    byCol.push(list);
  }
  // edges
  for (let col = 0; col < cols - 1; col++) {
    const cur = byCol[col];
    const nxt = byCol[col + 1];
    for (const a of cur) {
      const near = nxt.filter((b) => Math.abs(b.row - a.row) <= 1);
      if (near.length) {
        for (const b of near) if (near.length === 1 || rand(r) < 0.7) a.next.push(b.id);
        if (a.next.length === 0) a.next.push(near[Math.floor(rand(r) * near.length)].id);
      } else {
        const closest = nxt.slice().sort((x, y) => Math.abs(x.row - a.row) - Math.abs(y.row - a.row))[0];
        a.next.push(closest.id);
      }
    }
    for (const b of nxt) {
      if (!cur.some((a) => a.next.includes(b.id))) {
        const closest = cur.slice().sort((x, y) => Math.abs(x.row - b.row) - Math.abs(y.row - b.row))[0];
        closest.next.push(b.id);
      }
    }
    // remove crossings: a1 < a2 (rows) with a1 -> b2, a2 -> b1 where b1 < b2
    for (const a1 of cur) {
      for (const a2 of cur) {
        if (a2.row <= a1.row) continue;
        for (const b2id of a1.next.slice()) {
          const b2 = nodes[b2id];
          for (const b1id of a2.next) {
            const b1 = nodes[b1id];
            if (b1.row < b2.row && a1.next.length > 1 && cur.filter((x) => x.next.includes(b2id)).length > 1) {
              a1.next = a1.next.filter((x) => x !== b2id);
            }
          }
        }
      }
    }
    for (const a of cur) a.next.sort((x, y) => nodes[x].row - nodes[y].row);
  }
  return { nodes, rows: ROWS, cols };
}

function pickType(r: Rng, col: number, cols: number, treasureCol: number): NodeType {
  if (col === 0) return 'fight';
  if (col === treasureCol) return 'treasure';
  if (col === cols - 2) return 'rest';
  if (col < 3) return weighted<NodeType>(r, { fight: 80, shop: 12, rest: 8 });
  return weighted<NodeType>(r, { fight: 50, elite: 17, rest: 15, shop: 12, treasure: 0 });
}
