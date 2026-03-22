#!/usr/bin/env node

const express = require("express");
const app = express();
app.use(express.json());

const PORT = 30001;
const SESSION_TTL = 5 * 60 * 1000; // 5 minutes

// { sessionId -> { id, cwd, project, tool, file, task, updatedAt } }
const sessions = new Map();

// { sessionId -> [{ id, from, content, ts, read }] }
const messages = new Map();

let msgCounter = 0;

function pruneExpired() {
  const cutoff = Date.now() - SESSION_TTL;
  for (const [id, s] of sessions) {
    if (s.updatedAt < cutoff) sessions.delete(id);
  }
}

// Upsert session state
app.post("/session", (req, res) => {
  pruneExpired();
  const { id, cwd, project, tool, file, task } = req.body;
  if (!id) return res.status(400).json({ error: "id required" });
  sessions.set(id, { id, cwd, project, tool, file, task, updatedAt: Date.now() });
  res.json({ ok: true });
});

// Deregister session
app.delete("/session/:id", (req, res) => {
  sessions.delete(req.params.id);
  res.json({ ok: true });
});

// List all active sessions
app.get("/sessions", (req, res) => {
  pruneExpired();
  const active = [...sessions.values()].map(s => ({
    ...s,
    idleSeconds: Math.round((Date.now() - s.updatedAt) / 1000)
  }));
  res.json(active);
});

// Send a message to a session or broadcast (to="all")
app.post("/message", (req, res) => {
  const { from, to, content } = req.body;
  if (!from || !to || !content) return res.status(400).json({ error: "from, to, content required" });

  const msg = { id: ++msgCounter, from, to, content, ts: Date.now(), read: false };

  if (to === "all") {
    for (const [sid] of sessions) {
      if (sid === from) continue;
      if (!messages.has(sid)) messages.set(sid, []);
      messages.get(sid).push({ ...msg });
    }
  } else {
    if (!messages.has(to)) messages.set(to, []);
    messages.get(to).push(msg);
  }

  res.json({ ok: true, msgId: msg.id });
});

// Poll messages for a session (clears after read)
app.get("/messages", (req, res) => {
  const { id } = req.query;
  if (!id) return res.status(400).json({ error: "id required" });
  const inbox = messages.get(id) || [];
  messages.set(id, []); // clear after read
  res.json(inbox);
});

// Health check
app.get("/healthz", (req, res) => res.json({ ok: true, sessions: sessions.size }));

app.listen(PORT, "127.0.0.1", () => {
  console.log(`session-bus running on http://127.0.0.1:${PORT}`);
});
