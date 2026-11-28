"""
Records the real app (headless Chrome, 1920x1080) with the DevTools screencast, so only the
page is captured, never the desktop:
play the first fight of a seed -> run 10,000 simulated runs (the map on the left turns into
a heat map of where runs died) -> apply the suggested numbers -> rerun the same seeds ->
before/after charts and heat map -> back to the game.

Input is automated: Playwright sends real mouse events (CDP) to the elements the greedy bot
would choose (window.__dl.nextSelectors()). A small ring marks each click.

Output: recordings/frames/*.jpg + recordings/frames.txt (ffconcat with real frame durations)
        and recordings/log.json (event times in seconds from the first frame).
Then scripts/record/render.py turns them into docs/images/demo.mp4 and screenshots.

Usage (repo root, after `npm run build`):
  <python with playwright> scripts/record/record.py
"""
import argparse
import base64
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "recordings"
FRAMES = OUT / "frames"
PORT = 4182
RING = """(([x, y]) => {
  const d = document.createElement('div');
  d.style.cssText = `position:fixed;left:${x-18}px;top:${y-18}px;width:36px;height:36px;border-radius:50%;border:3px solid #fff;box-shadow:0 0 12px #4fd8e8;z-index:9999;pointer-events:none;transition:all .45s ease-out;opacity:.95`;
  document.body.appendChild(d);
  requestAnimationFrame(() => { d.style.transform = 'scale(1.8)'; d.style.opacity = '0'; });
  setTimeout(() => d.remove(), 500);
})"""
CURSOR = """(() => {
  const c = document.createElement('div');
  c.id = '__cursor';
  c.style.cssText = 'position:fixed;left:0;top:0;width:22px;height:22px;z-index:10000;pointer-events:none;transform:translate(-3px,-2px)';
  c.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M3 2 L3 19 L8 14 L11.5 21.5 L14.5 20 L11 12.8 L18 12.8 Z" fill="#fff" stroke="#000" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  document.body.appendChild(c);
  addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
})()"""


class Rec:
    def __init__(self, page):
        self.page = page
        self.t0 = None
        self.frames = []  # (timestamp, filename)
        self.log = []

    def on_frame(self, cdp, params):
        ts = params["metadata"]["timestamp"]
        if self.t0 is None:
            self.t0 = ts
        name = f"f{len(self.frames):06d}.jpg"
        (FRAMES / name).write_bytes(base64.b64decode(params["data"]))
        self.frames.append((ts, name))
        cdp.send("Page.screencastFrameAck", {"sessionId": params["sessionId"]})

    def now(self):
        # wall clock aligned with frame timestamps (both are seconds since epoch)
        return time.time() - (self.t0 or time.time())

    def mark(self, name, **kw):
        self.log.append({"t": round(self.now(), 3), "event": name, **kw})

    def wait(self, s):
        self.page.wait_for_timeout(int(s * 1000))

    def click(self, sel, pause=0.0):
        el = self.page.locator(sel).first
        box = el.bounding_box()
        x, y = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
        self.page.mouse.move(x, y, steps=9)
        self.wait(0.08)
        self.page.evaluate(RING, [x, y])
        self.page.mouse.down()
        self.page.mouse.up()
        if pause:
            self.wait(pause)

    def wait_idle(self):
        self.page.wait_for_function("!__dl.busy", timeout=10000)

    def bot_step(self, pause, click_pause=0.25):
        self.wait_idle()
        for sel in self.page.evaluate("__dl.nextSelectors()"):
            self.click(sel, click_pause)
        self.wait(pause)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", default="7")
    args = ap.parse_args()
    if FRAMES.exists():
        shutil.rmtree(FRAMES)
    FRAMES.mkdir(parents=True)

    server = subprocess.Popen(["npx", "vite", "preview", "--port", str(PORT), "--strictPort"], cwd=ROOT, shell=True,
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(3)
    try:
        with sync_playwright() as pw:
            browser = pw.chromium.launch(channel="chrome", headless=True)
            ctx = browser.new_context(viewport={"width": 1920, "height": 1080}, device_scale_factor=1)
            page = ctx.new_page()
            page.goto(f"http://localhost:{PORT}/?seed={args.seed}&view=lab")
            page.wait_for_function("window.__dl !== undefined")
            page.evaluate(CURSOR)
            page.mouse.move(700, 620)
            page.wait_for_timeout(800)

            r = Rec(page)
            cdp = ctx.new_cdp_session(page)
            cdp.on("Page.screencastFrame", lambda p: r.on_frame(cdp, p))
            cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": 1920, "maxHeight": 1080, "everyNthFrame": 1})
            while r.t0 is None:
                page.mouse.move(700 + len(r.frames), 620)
                r.wait(0.05)
            r.mark("start")
            r.wait(2.2)

            # --- play: map -> first fight (greedy bot's choices, sent as real clicks)
            r.mark("map")
            r.bot_step(0.5)  # travel
            r.mark("combat")
            steps = 0
            while page.evaluate("__dl.phase") == "combat" and steps < 40:
                r.bot_step(0.28, 0.18)
                steps += 1
            r.mark("combat_end", steps=steps)
            r.wait(1.0)
            r.wait_idle()
            r.mark("reward")
            r.wait(1.0)
            r.bot_step(0.6)  # pick a card (or skip)
            r.mark("map2")
            r.wait(0.5)
            r.bot_step(0.5)  # next room
            for _ in range(2):
                if page.evaluate("__dl.phase") != "combat":
                    break
                r.bot_step(0.3, 0.18)
            r.mark("before_sim")

            # --- simulate 10,000 runs
            r.click("#lab-run")
            r.mark("sim_click")
            page.wait_for_function("__dl.lab.before && __dl.lab.before.done", timeout=60000)
            sim1 = page.evaluate("({ms: __dl.lab.before.wallMs, runs: __dl.lab.before.agg.runs, win: __dl.lab.before.sum.winRate, flagCard: __dl.lab.before.sum.flagCard && __dl.lab.before.sum.flagCard.id, flagEnemy: __dl.lab.before.sum.flagEnemy && __dl.lab.before.sum.flagEnemy.id})")
            r.mark("sim_done", **sim1)
            page.mouse.move(1500, 830, steps=12)
            r.wait(3.8)  # read the flags

            # --- retype one suggested number by hand, then rerun with the same seeds
            inp = 'input[data-field="1"]'
            r.click(inp, 0.2)
            value = page.evaluate(f"document.querySelector('{inp}').value")
            page.keyboard.press("Control+A")
            page.keyboard.type(value, delay=110)
            r.wait(0.5)
            r.click('[data-lab="rerun"]')
            r.mark("rerun_click")
            page.wait_for_function("__dl.lab.after && __dl.lab.after.done", timeout=60000)
            sim2 = page.evaluate("({ms: __dl.lab.after.wallMs, win: __dl.lab.after.sum.winRate, patch: __dl.lab.after.patch})")
            r.mark("rerun_done", **sim2)
            page.mouse.move(1490, 640, steps=14)
            r.wait(6.5)  # before/after on screen
            if page.locator('[data-heat="close"]').is_visible():
                r.click('[data-heat="close"]', 0.4)  # back from the heat map to the fight

            # --- back to the game for a few more moves
            r.mark("back_to_game")
            for _ in range(5):
                if page.evaluate("__dl.phase") in ("won", "lost"):
                    break
                r.bot_step(0.35, 0.2)
            r.wait(1.2)
            r.mark("end")
            cdp.send("Page.stopScreencast")
            r.wait(0.3)
            browser.close()
    finally:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(server.pid)], capture_output=True)

    # ffconcat list with each frame's real duration
    lines = ["ffconcat version 1.0"]
    end_t = r.t0 + r.log[-1]["t"]
    for i, (ts, name) in enumerate(r.frames):
        nxt = r.frames[i + 1][0] if i + 1 < len(r.frames) else max(end_t, ts + 0.04)
        lines.append(f"file 'frames/{name}'")
        lines.append(f"duration {max(0.001, nxt - ts):.4f}")
    lines.append(f"file 'frames/{r.frames[-1][1]}'")
    (OUT / "frames.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    span = r.frames[-1][0] - r.frames[0][0]
    r.log.append({"event": "frames", "count": len(r.frames), "span_s": round(span, 2), "avg_fps": round(len(r.frames) / max(span, 1e-6), 1)})
    (OUT / "log.json").write_text(json.dumps(r.log, indent=2, ensure_ascii=False), encoding="utf-8")
    for e in r.log:
        print(e.get("t"), e["event"], {k: v for k, v in e.items() if k not in ("t", "event", "patch")})


if __name__ == "__main__":
    sys.exit(main())
