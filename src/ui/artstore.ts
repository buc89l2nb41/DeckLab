// Pictures made or uploaded by the user live in this browser (IndexedDB), keyed by item id.
// They take precedence over the deployed pictures in public/art and over the code-drawn art.

const DB = 'decklab';
const STORE = 'art';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const s = t.objectStore(STORE);
    const r = fn(s);
    t.oncomplete = () => resolve(r ? (r as IDBRequest<T>).result : undefined);
    t.onerror = () => reject(t.error);
  });
}

export async function loadAllArt(): Promise<Record<string, string>> {
  try {
    const db = await open();
    return await new Promise((resolve) => {
      const out: Record<string, string> = {};
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const c = req.result;
        if (!c) return resolve(out);
        out[String(c.key)] = String(c.value);
        c.continue();
      };
      req.onerror = () => resolve(out);
    });
  } catch {
    return {};
  }
}

export async function saveArt(id: string, url: string | null) {
  try {
    await tx<unknown>('readwrite', (s) => {
      if (url) s.put(url, id);
      else s.delete(id);
    });
  } catch {
    /* storage refused: the picture still shows until the page is closed */
  }
}

/** shrinks a picture (data URL, blob URL or File) to fit maxW × maxH and returns a webp (or png) data URL */
export async function shrinkPicture(src: Blob | string, maxW: number, maxH: number): Promise<string> {
  const blob = typeof src === 'string' ? await (await fetch(src)).blob() : src;
  const bmp = await createImageBitmap(blob);
  const s = Math.min(1, maxW / bmp.width, maxH / bmp.height);
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * s));
  cv.height = Math.max(1, Math.round(bmp.height * s));
  cv.getContext('2d')!.drawImage(bmp, 0, 0, cv.width, cv.height);
  const url = cv.toDataURL('image/webp', 0.86);
  return url.startsWith('data:image/webp') ? url : cv.toDataURL('image/png');
}

/** the largest size kept for each kind of item */
export const KEEP_SIZE: Record<string, [number, number]> = {
  card: [512, 384],
  enemy: [512, 512],
  relic: [256, 256],
  player: [512, 512],
  scene: [1600, 900],
};
