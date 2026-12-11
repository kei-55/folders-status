// The file reads behind the "AI" box. Two files, both on the machine Claude
// Code runs on, both read in place and never copied or sent:
//   1. ~/.claude.json: only the plan-usage cache inside it is kept (see
//      usage.js). The file's text is dropped as soon as it is parsed.
//   2. ~/.claude/session-panel/<session id>.json: written by
//      tools/statusline-bridge.mjs from the official status line JSON. (The
//      folder keeps the name session-panel gave it.)
// No credentials file is read. No conversation text is read. Nothing here
// runs while the "AI usage" option is off.
//
// From session-panel (https://github.com/kei-55/session-panel, commit d0bd049,
// MIT License; see LICENSE and NOTICE), its usage-source.js. Changed: homeOn
// comes from sessions-source.js, and collectUsage tries machines in turn.
import { readTextFile } from "herdr";
import { parseCachedUsage, parseBridge, safeSessionId } from "./usage.js";
import { homeOn } from "./sessions-source.js";

// Plan usage as Claude Code last cached it on `machine`:
// { cached } where cached is parseCachedUsage's result, or null when the file
// is absent, too large to read, or has no usable cache. Never rejects.
export async function collectUsage(machine, homes) {
  try {
    const base = await homeOn(machine, homes);
    if (!base) return { cached: null };
    return { cached: parseCachedUsage(await readTextFile(`${base}/.claude.json`, { on: machine }), Date.now()) };
  } catch {
    return { cached: null };
  }
}

// The same from the first of `machines` that has a usable cache:
// { machine, cached }, or { machine: null, cached: null }. Never rejects.
export async function collectUsageFrom(machines, homes) {
  for (const machine of machines) {
    const { cached } = await collectUsage(machine, homes);
    if (cached) return { machine, cached };
  }
  return { machine: null, cached: null };
}

// What the status line bridge last wrote for one session, or null (no bridge
// installed, no status line drawn yet, unreadable). Never rejects.
export async function readBridge(machine, homes, sessionId) {
  if (!safeSessionId(sessionId)) return null;
  try {
    const base = await homeOn(machine, homes);
    if (!base) return null;
    const bridge = parseBridge(await readTextFile(`${base}/.claude/session-panel/${sessionId}.json`, { on: machine }), Date.now());
    return bridge && bridge.sessionId === sessionId ? bridge : null;
  } catch {
    return null;
  }
}
