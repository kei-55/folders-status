// Agent state for the folder list: which bucket an agent is in, when it last
// changed, and the counts per space and per folder. Pure logic with no Herdr
// calls, so `node --test` covers it.
//
// The change tracking follows track() in the Herdr App "agents" mod (Apache
// License, Version 2.0), rewritten and extended for folders-status.

// Most urgent first.
export const ORDER = ["blocked", "done", "working", "idle", "frozen"];
// An idle agent with no change for this long is "frozen".
export const STALE_MS = 24 * 60 * 60 * 1000;

// A record whose agent has not been listed for this long is dropped.
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
// How stale a record's "last listed" time may get before it is written again.
const SEEN_MS = 60 * 60 * 1000;
const STATUSES = new Set(["blocked", "done", "working", "idle"]);

export function emptyCounts() {
  return { blocked: 0, done: 0, working: 0, idle: 0, frozen: 0 };
}

export function addCounts(a, b) {
  const sum = emptyCounts();
  for (const bucket of ORDER) sum[bucket] = (a?.[bucket] ?? 0) + (b?.[bucket] ?? 0);
  return sum;
}

export function totalOf(c) {
  return ORDER.reduce((n, bucket) => n + (c?.[bucket] ?? 0), 0);
}

export function urgentOf(c) {
  return ORDER.find((bucket) => c?.[bucket] > 0) ?? null;
}

export function bucketOf(status, lastAt, now) {
  if (!STATUSES.has(status)) return null;
  if (status !== "idle") return status;
  return Number.isFinite(lastAt) && now - lastAt >= STALE_MS ? "frozen" : "idle";
}

const timeOr = (value, other) => (Number.isFinite(value) ? value : other);

// The stored records, leaving out anything damaged.
function load(storage, key) {
  const records = new Map();
  let stored;
  try {
    stored = JSON.parse(storage.getItem(key) ?? "{}");
  } catch {
    return records;
  }
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) return records;
  for (const [address, r] of Object.entries(stored)) {
    if (typeof r?.s !== "string" || !Number.isFinite(r.at)) continue;
    records.set(address, { s: r.s, at: r.at, born: timeOr(r.born, null), seen: timeOr(r.seen, r.at) });
  }
  return records;
}

// Remembers when each agent last changed, across restarts.
// A record is { s, at, born, seen }: its state ("done" read as "idle", since
// looking at a finished agent is not the agent doing anything), when that last
// changed, when its terminal was made, and when it was last listed.
export function createTracker(storage, key = "track") {
  const records = load(storage, key);
  let unsaved = false;

  function note({ address, status, created, statusMs }, now) {
    const old = records.get(address);
    const known = STATUSES.has(status);
    if (!old && !known) return;

    const born = timeOr(created, null);
    // Another terminal under a reused address.
    const reused = old && born !== null && old.born !== null && old.born !== born;
    const s = known ? (status === "done" ? "idle" : status) : old.s;

    // First sight: the core's time of the last report, when it gives one, so an
    // agent idle for days shows as frozen right away; else now.
    const first = Number.isFinite(statusMs) ? Math.min(statusMs, now) : now;
    const next = old && !reused ? { ...old } : { s, at: first, born, seen: now };
    if (next.s !== s) Object.assign(next, { s, at: now });
    if (next.born === null) next.born = born;
    // A time from another machine's clock may be ahead of ours.
    if (Number.isFinite(statusMs)) next.at = Math.max(next.at, Math.min(statusMs, now));
    if (now - next.seen >= SEEN_MS) next.seen = now;

    if (old && old.s === next.s && old.at === next.at && old.born === next.born && old.seen === next.seen) return;
    records.set(address, next);
    unsaved = true;
  }

  return {
    update(list, now) {
      const listed = new Set();
      for (const agent of list) {
        if (!agent?.address) continue;
        listed.add(agent.address);
        note(agent, now);
      }
      // The list alone says little (it is short right after a start), so only age drops a record.
      for (const [address, r] of records) {
        if (listed.has(address) || now - r.seen < KEEP_MS) continue;
        records.delete(address);
        unsaved = true;
      }
      if (!unsaved) return false;
      try {
        storage.setItem(key, JSON.stringify(Object.fromEntries(records)));
      } catch {
        return false; // tried again on the next update
      }
      unsaved = false;
      return true;
    },
    lastAt(address) {
      return records.get(address)?.at ?? null;
    },
  };
}

export function countBySpace(agentList, tracker, now) {
  const spaces = new Map();
  for (const agent of agentList) {
    const bucket = bucketOf(agent.status, tracker.lastAt(agent.address), now);
    if (!bucket) continue;
    if (!spaces.has(agent.space)) spaces.set(agent.space, emptyCounts());
    spaces.get(agent.space)[bucket] += 1;
  }
  return spaces;
}

// Counts for everything reachable from the root, folded or not. Pass a settled
// tree: a space that is in no list is not counted. Each key counts once, where
// it is first met, so a loop or a duplicate in a damaged store adds nothing.
export function aggregate(tree, countsOfSpace) {
  return sumTree(tree, countsOfSpace, emptyCounts, addCounts);
}

// The same walk for any value a space has: `valueOf(spaceId)`, starting from
// `zero()` and summed with `add(a, b)`. Terminal counts use numbers.
export function sumTree(tree, valueOf, zero, add) {
  const totals = new Map();
  const visited = new Set();

  const walk = (key) => {
    visited.add(key);
    let sum = zero();
    if (key.startsWith("space:")) {
      sum = add(sum, valueOf(key.slice("space:".length)));
    } else {
      for (const child of tree.children?.[key] ?? []) {
        if (visited.has(child)) continue;
        // A folder that no longer exists is not drawn, so neither is what it lists.
        if (child.startsWith("folder:") && tree.folders && !Object.hasOwn(tree.folders, child.slice("folder:".length))) continue;
        sum = add(sum, walk(child));
      }
    }
    totals.set(key, sum);
    return sum;
  };

  walk("root");
  return totals;
}
