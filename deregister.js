#!/usr/bin/env node

// Called on Stop hook — deregisters this terminal from session bus.

const { execSync } = require("child_process");
const http = require("http");

let sessionId = process.env.ITERM_SESSION_ID
  || process.env.TERM_SESSION_ID
  || `session-${process.ppid}`;
if (sessionId.includes(":")) {
  const uuid = sessionId.split(":")[1];
  sessionId = uuid ? uuid.slice(-8) : sessionId;
}

const req = http.request(`http://127.0.0.1:30001/session/${sessionId}`, {
  method: "DELETE", timeout: 1000
}, (res) => { res.resume(); });
req.on("error", () => {});
req.end();
