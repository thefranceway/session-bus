#!/usr/bin/env node

// Reads PreToolUse JSON from stdin, reports to session bus.
// Session ID = tty device name (stable per terminal window).

const { execSync } = require("child_process");
const http = require("http");

const BUS = "http://127.0.0.1:30001";

function post(path, body) {
  return new Promise((resolve) => {
    const data = JSON.stringify(body);
    const req = http.request(`${BUS}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) },
      timeout: 1000
    }, (res) => { res.resume(); resolve(); });
    req.on("error", () => resolve()); // silent fail — never block Claude
    req.write(data);
    req.end();
  });
}

async function main() {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) input += chunk;

  let toolName = "", toolFile = "";
  try {
    const parsed = JSON.parse(input);
    toolName = parsed.tool_name || "";
    const ti = parsed.tool_input || {};
    toolFile = ti.file_path || ti.path || ti.pattern || ti.command || ti.url || "";
  } catch (_) {}

  // iTerm2 sets ITERM_SESSION_ID per tab — stable and inherited by hook subprocesses
  // Fall back to TERM_SESSION_ID (Terminal.app) or a truncated hostname+pid combo
  let sessionId = process.env.ITERM_SESSION_ID
    || process.env.TERM_SESSION_ID
    || `session-${process.ppid}`;
  // Shorten to last segment for readability: "w4t0p0:UUID" → last 8 chars of UUID
  if (sessionId.includes(":")) {
    const uuid = sessionId.split(":")[1];
    sessionId = uuid ? uuid.slice(-8) : sessionId;
  }

  let cwd = process.env.PWD || "";
  const project = cwd.split("/").pop() || cwd;

  await post("/session", {
    id: sessionId,
    cwd,
    project,
    tool: toolName,
    file: typeof toolFile === "string" ? toolFile : JSON.stringify(toolFile).slice(0, 120),
    task: `${toolName}${toolFile ? " → " + toolFile.split("/").pop() : ""}`
  });
}

main();
