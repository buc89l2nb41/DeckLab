// Dev-server only: picture generation through the Cursor agent CLI.
// The key stays in this process's memory (or .env.local when the user ticks "save").
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import type { Plugin } from 'vite';
import { HOUSE_STYLE, STYLE } from '../src/artprompt';

const root = process.cwd();
const envPath = path.join(root, '.env.local');
const artDir = path.join(root, 'public', 'art');
const workRoot = path.join(root, '.art-work');

function readKey() {
  if (!existsSync(envPath)) return '';
  const m = readFileSync(envPath, 'utf8').match(/^CURSOR_API_KEY=(.*)$/m);
  return m?.[1]?.trim() ?? '';
}

function saveKey(key: string) {
  let text = existsSync(envPath) ? readFileSync(envPath, 'utf8') : '';
  if (/^CURSOR_API_KEY=.*$/m.test(text)) text = text.replace(/^CURSOR_API_KEY=.*$/m, `CURSOR_API_KEY=${key}`);
  else text += `${text && !text.endsWith('\n') ? '\n' : ''}CURSOR_API_KEY=${key}\n`;
  writeFileSync(envPath, text, 'utf8');
}

export function findAgent() {
  const candidates = [
    process.env.CURSOR_AGENT_BIN,
    path.join(process.env.LOCALAPPDATA ?? '', 'cursor-agent', 'agent.cmd'),
    path.join(process.env.LOCALAPPDATA ?? '', 'cursor-agent', 'agent.exe'),
    path.join(process.env.USERPROFILE ?? process.env.HOME ?? '', '.local', 'bin', 'agent'),
  ].filter((v): v is string => Boolean(v));
  return candidates.find((c) => existsSync(c)) ?? null;
}

function redact(text: string) {
  return text.replace(/crsr_[A-Za-z0-9_-]+/g, 'crsr_[redacted]');
}

function runAgent(agent: string, args: string[], key: string, cwd: string, timeoutMs: number) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(agent, args, { cwd, env: { ...process.env, CURSOR_API_KEY: key }, windowsHide: true, shell: process.platform === 'win32' });
    let out = '';
    const timer = setTimeout(() => {
      if (process.platform === 'win32' && child.pid) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      else child.kill();
      reject(new Error('Cursor 에이전트가 제한 시간 안에 끝나지 못했습니다.'));
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d.toString()));
    child.stderr.on('data', (d) => (out += d.toString()));
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(e);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code !== 0) reject(new Error(redact(out).slice(-600) || `agent exited ${code}`));
      else resolve(redact(out));
    });
  });
}

function newestImage(dir: string) {
  const files = readdirSync(dir)
    .filter((f) => /\.(png|jpe?g|webp)$/i.test(f))
    .map((f) => ({ f, t: statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  return files[0] ? path.join(dir, files[0].f) : null;
}

function body(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      try {
        resolve(JSON.parse(raw || '{}'));
      } catch {
        resolve({});
      }
    });
  });
}

function send(res: ServerResponse, code: number, data: unknown) {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}


export function artServer(): Plugin {
  let key = readKey();
  let queue: Promise<unknown> = Promise.resolve();
  return {
    name: 'deck-lab-art',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '';
        if (!url.startsWith('/api/art/')) return next();
        if (url.startsWith('/api/art/status')) return send(res, 200, { server: true, hasKey: !!key, agent: !!findAgent() });
        if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
        const data = await body(req);
        if (url.startsWith('/api/art/key')) {
          const k = String(data.key ?? '').trim();
          if (!k || k.length > 400 || /\s/.test(k)) return send(res, 400, { error: '키 형식이 올바르지 않습니다.' });
          key = k;
          if (data.save) saveKey(k);
          return send(res, 200, { ok: true });
        }
        if (url.startsWith('/api/art/generate')) {
          const id = String(data.id ?? '');
          const kind = String(data.kind ?? 'card');
          if (!/^[a-z0-9_]{1,40}$/.test(id)) return send(res, 400, { error: 'bad id' });
          if (!key) return send(res, 400, { error: 'Cursor API Key가 없습니다.' });
          const agent = findAgent();
          if (!agent) return send(res, 400, { error: 'Cursor agent CLI가 없습니다.' });
          const job = queue.then(async () => {
            const work = path.join(workRoot, `${id}-${Date.now()}`);
            mkdirSync(work, { recursive: true });
            const out = path.join(work, 'image.png');
            // player poses after the first one: give the standing picture as a reference so it stays the same character
            const man0Path = path.join(artDir, 'manifest.json');
            const man0 = existsSync(man0Path) ? JSON.parse(readFileSync(man0Path, 'utf8')) : {};
            let refLine = '';
            if (kind === 'player' && id !== 'player_idle' && man0.player_idle && existsSync(path.join(artDir, String(man0.player_idle).split('?')[0]))) {
              copyFileSync(path.join(artDir, String(man0.player_idle).split('?')[0]), path.join(work, 'reference.png'));
              refLine = 'reference.png shows this same character standing. Draw the same person (face, cloak, goggles, colours, line style) in the new pose. Read it, do not edit it.';
            }
            const prompt = [
              'Generate exactly one image file and nothing else.',
              `Save it to this exact path: ${out}`,
              'Do not edit, create, or delete any other file.',
              'Game art for an original deckbuilding card game set in a living alchemy laboratory.',
              `Subject (Korean description): ${String(data.art ?? '')}`,
              `Name: ${String(data.name ?? '')}`,
              STYLE[kind] ?? STYLE.card,
              HOUSE_STYLE,
              refLine,
            ].filter(Boolean).join('\n');
            writeFileSync(path.join(work, 'prompt.txt'), prompt, 'utf8');
            try {
              await runAgent(agent, ['-p', 'Read prompt.txt and follow it exactly. Generate only the one image it names.', '--output-format', 'text', '--trust', '--force', '--sandbox', 'disabled', '--workspace', work], key, work, 240_000);
              const img = newestImage(work);
              if (!img) throw new Error('이미지 파일이 만들어지지 않았습니다.');
              mkdirSync(artDir, { recursive: true });
              const file = `${id}${path.extname(img).toLowerCase()}`;
              copyFileSync(img, path.join(artDir, file));
              const manPath = path.join(artDir, 'manifest.json');
              const man = existsSync(manPath) ? JSON.parse(readFileSync(manPath, 'utf8')) : {};
              man[id] = file;
              writeFileSync(manPath, JSON.stringify(man, null, 2), 'utf8');
              return file;
            } finally {
              rmSync(work, { recursive: true, force: true });
            }
          });
          queue = job.catch(() => undefined);
          try {
            const file = await job;
            return send(res, 200, { file });
          } catch (err) {
            return send(res, 500, { error: String((err as Error).message ?? err) });
          }
        }
        return send(res, 404, { error: 'not found' });
      });
    },
  };
}
