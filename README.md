# session-bus

Live cross-terminal coordination for Claude Code. Every terminal session broadcasts what it's doing, and any session can send messages to any other.

## The problem

When you have multiple Claude Code terminals open — one building a feature, one deploying, one debugging — they're completely blind to each other. You get merge conflicts, duplicate work, and "wait, what is the other terminal doing right now?"

session-bus fixes this with a tiny local server and two Claude Code hooks.

## How it works

```
Terminal A                        Terminal B
    │                                 │
    │  PreToolUse hook                │  PreToolUse hook
    ▼                                 ▼
POST /session ──► session-bus ◄── POST /session
                  (port 30001)
                       │
         ┌─────────────┼──────────────┐
         ▼             ▼              ▼
   GET /sessions  POST /message  GET /messages
   (see all)      (send to any)  (check inbox)
```

Every tool call in every terminal automatically reports the session's current state. Sessions expire after 5 minutes of inactivity.

## Installation

```bash
git clone https://github.com/thefranceway/session-bus
cd session-bus
npm install
```

### Start the server

**As a launchd service (recommended — auto-starts on login):**

Create `~/Library/LaunchAgents/com.session-bus.plist`:
```xml
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.session-bus</string>
  <key>ProgramArguments</key>
  <array>
    <string>/path/to/node</string>
    <string>/path/to/session-bus/index.js</string>
  </array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
</dict>
</plist>
```
```bash
launchctl load ~/Library/LaunchAgents/com.session-bus.plist
```

**Or just run it:**
```bash
node index.js
```

### Wire up Claude Code hooks

Add to `~/.claude/settings.json`:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "",
        "hooks": [{
          "type": "command",
          "command": "echo $CLAUDE_TOOL_INPUT | node /path/to/session-bus/reporter.js"
        }]
      }
    ]
  }
}
```

Create `reporter.js` (or use the one included):
```js
// Reads PreToolUse JSON from stdin, POSTs session state to the bus
// Session ID = ITERM_SESSION_ID or TERM_SESSION_ID (stable per terminal tab)
```

See `reporter.js` in this repo for the full implementation.

## API

### `GET /healthz`
```json
{ "ok": true, "sessions": 2 }
```

### `GET /sessions`
Returns all active sessions (updated in last 5 minutes):
```json
[
  {
    "id": "F6EEDD2F",
    "cwd": "/Users/me/projects/my-app",
    "project": "my-app",
    "tool": "Edit",
    "file": "/Users/me/projects/my-app/src/index.ts",
    "task": "Edit → index.ts",
    "idleSeconds": 3
  }
]
```

### `POST /session`
Upsert session state:
```json
{ "id": "F6EEDD2F", "cwd": "/...", "tool": "Bash", "file": "npm install" }
```

### `POST /message`
Send to a specific session or broadcast:
```json
{ "from": "F6EEDD2F", "to": "A1B2C3D4", "content": "I finished the nav — safe to deploy" }
{ "from": "F6EEDD2F", "to": "all", "content": "Deploying to Cloudflare — hold merges" }
```

### `GET /messages?id=F6EEDD2F`
Poll inbox (clears after read):
```json
[{ "id": 1, "from": "A1B2C3D4", "content": "...", "ts": 1234567890 }]
```

### `DELETE /session/:id`
Deregister (call this from a Stop hook).

## Usage examples

```bash
# See what all terminals are doing right now
curl -s http://127.0.0.1:30001/sessions | jq

# Send a coordination message
curl -s -X POST http://127.0.0.1:30001/message \
  -H 'Content-Type: application/json' \
  -d '{"from":"F6EEDD2F","to":"all","content":"deploying — do not merge"}'

# Check your inbox
curl -s "http://127.0.0.1:30001/messages?id=F6EEDD2F" | jq
```

In Claude Code, just ask: *"What is the other terminal working on?"* — Claude will call GET /sessions and report back.

## Session ID

On iTerm2: uses `$ITERM_SESSION_ID` (unique per tab, inherited by hook subprocesses).
On Terminal.app: uses `$TERM_SESSION_ID`.
Fallback: `session-{ppid}`.

The last 8 characters of the UUID are used as a short display ID.

## License

MIT
