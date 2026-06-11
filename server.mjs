import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 4174;

const HAND_STATE_PATH = path.join(
  process.env.HOME,
  'Library/Application Support/YGOPro2Copilot/hand-state.json'
);

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/hand-state', (_req, res) => {
  try {
    const raw = fs.readFileSync(HAND_STATE_PATH, 'utf8').replace(/^﻿/, '');
    res.setHeader('Content-Type', 'application/json');
    res.send(raw);
  } catch (e) {
    res.status(503).json({ error: 'hand-state.json not found', detail: e.message });
  }
});

// SSE endpoint — pushes hand-state whenever the file changes
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const send = () => {
    try {
      const raw = fs.readFileSync(HAND_STATE_PATH, 'utf8').replace(/^﻿/, '');
      res.write(`data: ${raw}\n\n`);
    } catch {
      res.write(`data: ${JSON.stringify({ error: 'unavailable' })}\n\n`);
    }
  };

  send(); // immediate first push

  let watcher;
  try {
    watcher = fs.watch(HAND_STATE_PATH, () => send());
  } catch {
    // If file doesn't exist yet, fall back to polling
  }

  // Heartbeat every 2s so the browser doesn't close the connection
  const hb = setInterval(() => res.write(': heartbeat\n\n'), 2000);

  req.on('close', () => {
    clearInterval(hb);
    watcher?.close();
  });
});

// Serve deck knowledge files
app.get('/api/deck/:name', (req, res) => {
  const filePath = path.join(__dirname, 'data/decks', `${req.params.name}.json`);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'deck not found' });
  res.sendFile(filePath);
});

app.listen(PORT, () => {
  console.log(`YGOPro2 Copilot running at http://localhost:${PORT}`);
  console.log(`Watching: ${HAND_STATE_PATH}`);
});
