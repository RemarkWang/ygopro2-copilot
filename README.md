# ygopro2-copilot

> A lightweight HUD overlay for YGOPro2 — a small Express server + vanilla-JS frontend that surfaces real-time hand-state analysis on top of the YGOPro2 client during play.

The thin presentation layer that sits in front of the deeper [yugioh-kt-copilot](https://github.com/RemarkWang/yugioh-kt-copilot) decision engine — it's what you actually see while playing.

## What it does

1. A helper process (separate, not shipped here) watches the YGOPro2 game state and writes the current hand to `~/Library/Application Support/YGOPro2Copilot/hand-state.json`.
2. This server reads that file and pushes updates to the browser via **Server-Sent Events**, so the HUD reflects what's in your hand within milliseconds.
3. The HUD frontend renders the hand, classifies each card (starter / handtrap / brick / dual-use), and surfaces deck-level signals from precomputed stats.

## Why it's structured this way

| Choice | Why |
|---|---|
| **File-based IPC** (`hand-state.json`) | The game-state watcher needs to integrate with whatever runs the YGOPro2 client; coupling them by file lets each side iterate independently. |
| **SSE instead of WebSockets** | One-way push from server → browser is all this needs; SSE has zero protocol overhead and reconnects on its own. |
| **No build step, no React** | This is a HUD on a 4 KB page. Vanilla JS keeps it boot-instant and editable in 30 seconds. |
| **Precomputed deck stats** | `data/decks/kt.json` ships with aggregate priors (first-turn win rate, starter ranking) so the HUD has signal even before any live analysis runs. |

## Repository layout

```
ygopro2-copilot/
├── server.mjs              ~70-line Express server: static + GET /api/hand-state + SSE /api/events
├── package.json            single dependency: express
├── data/decks/kt.json      precomputed stats for the KT archetype (sample deck)
└── public/
    ├── index.html
    ├── styles.css
    └── app.js              HUD rendering + SSE client
```

## Quick start

```bash
npm install
npm start
# server listens on http://localhost:4174
# the HUD is served at the root
```

For live updates to do anything, the upstream YGOPro2 hand-state watcher must be writing to `~/Library/Application Support/YGOPro2Copilot/hand-state.json`. If that file doesn't exist, the API returns `503 hand-state.json not found` and the HUD shows an idle state.

## Related repositories

- [RemarkWang/yugioh-kt-copilot](https://github.com/RemarkWang/yugioh-kt-copilot) — The decision engine behind the cards being recognized
- [RemarkWang/yrp-parser](https://github.com/RemarkWang/yrp-parser) — Replay parsers (used to generate the deck statistics here)
- [RemarkWang/ygo-feishu-sync](https://github.com/RemarkWang/ygo-feishu-sync) — Sync pipeline that feeds match data into Feishu Bitable

## License

[MIT](LICENSE) — Tairan Wang, 2026.
