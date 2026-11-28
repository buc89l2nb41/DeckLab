"""
Runs the three lab experiments in the real app (headless Chrome, 1920x1080) with the default
settings and saves a screenshot of each plus the measured numbers:
  docs/images/09-goal.png, 10-tiers.png, 11-map.png, docs/verify/experiments.json

Usage (repo root, dev server or `vite preview` running at --url):
  <python with playwright> scripts/record/experiments.py --url http://localhost:5190/
"""
import argparse
import json
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", default="http://localhost:5190/")
    args = ap.parse_args()
    out = {}
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel="chrome", headless=True)
        p = b.new_page(viewport={"width": 1920, "height": 1080})
        p.goto(f"{args.url}?view=lab&seed=7")
        p.wait_for_function("window.__dl !== undefined")
        # 1) goal: overall win rate 35% by changing the boss HP, 2,000 runs per try
        p.click('[data-lab="tab-goal"]')
        t0 = time.time()
        p.click('[data-x="goal-run"]')
        p.wait_for_function("!__dl.lab.exp.running", timeout=600000)
        out["goal"] = p.evaluate("({knob: __dl.lab.exp.knobId, target: __dl.lab.exp.target, perTry: __dl.lab.exp.perTry, best: __dl.lab.exp.best, probes: __dl.lab.exp.probes.map(q => ({x: q.x, y: +q.y.toFixed(2), ci: +q.ci.toFixed(2)}))})")
        out["goal"]["seconds"] = round(time.time() - t0, 1)
        time.sleep(0.4)
        p.screenshot(path=str(ROOT / "docs/images/09-goal.png"))
        # 2) tiers: cards, 1,000 runs each
        p.click('[data-lab="tab-tiers"]')
        t0 = time.time()
        p.click('[data-x="tier-run"]')
        p.wait_for_function("!__dl.lab.exp.running", timeout=600000)
        out["tiers"] = p.evaluate("({runs: __dl.lab.exp.tierRuns, base: __dl.lab.exp.tierBase, items: __dl.lab.exp.tierItems.slice().sort((a, b) => b.delta - a.delta).map(i => ({id: i.id, name: i.name, delta: +i.delta.toFixed(2), ci: +i.ci.toFixed(2)}))})")
        out["tiers"]["seconds"] = round(time.time() - t0, 1)
        time.sleep(0.4)
        p.screenshot(path=str(ROOT / "docs/images/10-tiers.png"))
        # 3) map: 농축, 1,000 runs per cell
        p.click('[data-lab="tab-map"]')
        t0 = time.time()
        p.click('[data-x="map-run"]')
        p.wait_for_function("!__dl.lab.exp.running", timeout=600000)
        out["map"] = p.evaluate("({card: __dl.lab.exp.mapCard, runs: __dl.lab.exp.mapRuns, weights: [0.25, 0.5, 1, 2, 4], strengths: [0.6, 0.8, 1, 1.25, 1.5], cells: __dl.lab.exp.mapCells.map(s => s && {win: +(s.winRate * 100).toFixed(1), delta: +(s.cards.find(c => c.id === __dl.lab.exp.mapCard)?.delta ?? 0).toFixed(1)})})")
        out["map"]["seconds"] = round(time.time() - t0, 1)
        time.sleep(0.4)
        p.screenshot(path=str(ROOT / "docs/images/11-map.png"))
        out["chrome"] = b.version
        b.close()
    (ROOT / "docs/verify/experiments.json").write_text(json.dumps(out, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({k: (v if k != "tiers" else {**v, "items": v["items"][:6]}) for k, v in out.items()}, ensure_ascii=False, indent=1)[:3000])


if __name__ == "__main__":
    main()
