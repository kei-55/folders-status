import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ORDER, STALE_MS, emptyCounts, addCounts, totalOf, urgentOf, bucketOf,
  createTracker, countBySpace, aggregate,
} from "../mods/folders-status/status.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = 1_700_000_000_000;

function memory(initial) {
  const items = new Map(initial === undefined ? [] : [["track", initial]]);
  return {
    writes: 0,
    getItem: (key) => items.get(key) ?? null,
    setItem(key, value) {
      this.writes += 1;
      items.set(key, value);
    },
    read: (key = "track") => JSON.parse(items.get(key)),
  };
}

const agent = (status, extra) => ({ address: "t1", status, ...extra });
const counts = (part) => ({ ...emptyCounts(), ...part });

test("order and count helpers", () => {
  assert.deepEqual(ORDER, ["blocked", "done", "working", "idle", "frozen"]);
  assert.deepEqual(Object.keys(emptyCounts()), ORDER);
  const a = counts({ done: 1, idle: 2 });
  const sum = addCounts(a, counts({ idle: 1, frozen: 3 }));
  assert.deepEqual(sum, counts({ done: 1, idle: 3, frozen: 3 }));
  assert.deepEqual(a, counts({ done: 1, idle: 2 }), "inputs stay as they were");
  assert.deepEqual(addCounts(a, undefined), a);
  assert.equal(totalOf(sum), 7);
  assert.equal(totalOf(emptyCounts()), 0);
});

test("urgentOf picks the most urgent bucket that has any", () => {
  assert.equal(urgentOf(emptyCounts()), null);
  assert.equal(urgentOf(undefined), null);
  const all = { blocked: 1, done: 1, working: 1, idle: 1, frozen: 1 };
  for (const bucket of ORDER) {
    assert.equal(urgentOf(all), bucket);
    all[bucket] = 0;
  }
  assert.equal(urgentOf(all), null);
});

test("bucketOf: idle turns frozen at 24 hours", () => {
  assert.equal(STALE_MS, DAY);
  assert.equal(bucketOf("idle", NOW - STALE_MS + 1, NOW), "idle");
  assert.equal(bucketOf("idle", NOW - STALE_MS, NOW), "frozen");
  assert.equal(bucketOf("idle", NOW - 3 * DAY, NOW), "frozen");
  assert.equal(bucketOf("idle", null, NOW), "idle");
  assert.equal(bucketOf("idle", undefined, NOW), "idle");
});

test("bucketOf: other states never freeze; unknown is null", () => {
  for (const status of ["blocked", "done", "working"]) {
    assert.equal(bucketOf(status, NOW - 10 * DAY, NOW), status);
  }
  for (const status of [null, undefined, "", "error", "frozen"]) {
    assert.equal(bucketOf(status, NOW, NOW), null);
  }
});

test("tracker: first sight, then only a change of state moves the time", () => {
  const storage = memory();
  const tracker = createTracker(storage);
  assert.equal(tracker.lastAt("t1"), null);
  assert.equal(tracker.update([agent("working")], NOW), true);
  assert.equal(tracker.lastAt("t1"), NOW);
  assert.equal(tracker.update([agent("working")], NOW + 1000), false);
  assert.equal(storage.writes, 1);
  assert.equal(tracker.update([agent("idle")], NOW + 2000), true);
  assert.equal(tracker.lastAt("t1"), NOW + 2000);
});

test("tracker: done to idle (and back) is not a change", () => {
  const tracker = createTracker(memory());
  tracker.update([agent("done")], NOW);
  assert.equal(tracker.update([agent("idle")], NOW + 1000), false);
  assert.equal(tracker.lastAt("t1"), NOW);
  tracker.update([agent("done")], NOW + 2000);
  assert.equal(tracker.lastAt("t1"), NOW);
  assert.equal(bucketOf("idle", tracker.lastAt("t1"), NOW + DAY), "frozen");
});

test("tracker: records survive a restart", () => {
  const storage = memory();
  createTracker(storage).update([agent("idle")], NOW);
  const again = createTracker(storage);
  again.update([agent("idle")], NOW + 2 * DAY);
  assert.equal(again.lastAt("t1"), NOW);
});

test("tracker: another born starts the record again", () => {
  const tracker = createTracker(memory());
  tracker.update([agent("idle", { created: 100 })], NOW);
  tracker.update([agent("idle", { created: 100 })], NOW + DAY);
  assert.equal(tracker.lastAt("t1"), NOW);
  tracker.update([agent("idle", { created: 200 })], NOW + 2 * DAY);
  assert.equal(tracker.lastAt("t1"), NOW + 2 * DAY);
});

test("tracker: a missing born is not another terminal", () => {
  const storage = memory();
  const tracker = createTracker(storage);
  tracker.update([agent("idle")], NOW);
  tracker.update([agent("idle", { created: 100 })], NOW + 1000);
  assert.equal(storage.read().t1.born, 100, "filled in once known");
  tracker.update([agent("idle", { created: null })], NOW + 2000);
  assert.equal(storage.read().t1.born, 100);
  assert.equal(tracker.lastAt("t1"), NOW);
});

test("tracker: drops a record unlisted for 30 days", () => {
  const storage = memory();
  const tracker = createTracker(storage);
  tracker.update([agent("idle"), { address: "t2", status: "idle" }], NOW);
  tracker.update([agent("idle")], NOW + 30 * DAY - 1);
  assert.equal(tracker.lastAt("t2"), NOW);
  assert.equal(tracker.update([agent("idle")], NOW + 30 * DAY), true);
  assert.equal(tracker.lastAt("t2"), null);
  assert.deepEqual(Object.keys(storage.read()), ["t1"]);
});

test("tracker: the 30 days count from when it was last listed, not last changed", () => {
  const tracker = createTracker(memory());
  for (let day = 0; day <= 40; day++) tracker.update([agent("idle")], NOW + day * DAY);
  tracker.update([], NOW + 41 * DAY);
  assert.equal(tracker.lastAt("t1"), NOW);
  tracker.update([], NOW + 70 * DAY);
  assert.equal(tracker.lastAt("t1"), null);
});

test("tracker: a listed record stays however long the app was closed", () => {
  const storage = memory();
  createTracker(storage).update([agent("idle")], NOW);
  const later = createTracker(storage);
  later.update([agent("idle")], NOW + 90 * DAY);
  assert.equal(later.lastAt("t1"), NOW);
});

test("tracker: damaged stored values", () => {
  for (const bad of ["{", "null", "[1,2]", "7", '"text"', ""]) {
    const tracker = createTracker(memory(bad));
    assert.equal(tracker.update([agent("idle")], NOW), true, `stored ${bad}`);
    assert.equal(tracker.lastAt("t1"), NOW);
  }
  const mixed = createTracker(memory(JSON.stringify({
    a: null, b: 3, c: { s: "idle" }, d: { s: 1, at: NOW }, e: { s: "idle", at: "x" },
    ok: { s: "idle", at: NOW - DAY, born: "x" },
  })));
  for (const address of ["a", "b", "c", "d", "e"]) assert.equal(mixed.lastAt(address), null);
  assert.equal(mixed.lastAt("ok"), NOW - DAY);
});

test("tracker: storage that throws", () => {
  let fail = true;
  const storage = {
    getItem() { throw new Error("no read"); },
    setItem() { if (fail) throw new Error("no write"); },
  };
  const tracker = createTracker(storage);
  assert.equal(tracker.update([agent("idle")], NOW), false);
  assert.equal(tracker.lastAt("t1"), NOW);
  fail = false;
  assert.equal(tracker.update([agent("idle")], NOW + 1), true, "saved on the next try");
});

test("tracker: its own storage key, and entries it cannot read", () => {
  const storage = memory();
  const tracker = createTracker(storage, "other");
  tracker.update([null, { status: "idle" }, agent(null), agent("idle")], NOW);
  assert.deepEqual(Object.keys(storage.read("other")), ["t1"]);
  tracker.update([agent(null)], NOW + 1000);
  assert.equal(tracker.lastAt("t1"), NOW, "an unknown state changes nothing");
});

test("tracker: first sight uses statusMs (not past now), else now", () => {
  const a = createTracker(memory());
  a.update([agent("idle", { statusMs: NOW - 5 * DAY })], NOW);
  assert.equal(a.lastAt("t1"), NOW - 5 * DAY, "an agent idle for days is frozen at once");
  assert.equal(bucketOf("idle", a.lastAt("t1"), NOW), "frozen");
  const b = createTracker(memory());
  b.update([agent("idle", { statusMs: NOW + DAY })], NOW);
  assert.equal(b.lastAt("t1"), NOW, "a time ahead of ours is capped at now");
  const c = createTracker(memory());
  c.update([agent("idle")], NOW);
  assert.equal(c.lastAt("t1"), NOW, "no statusMs: now");
});

test("tracker: statusMs only moves the time later, never past now", () => {
  const tracker = createTracker(memory());
  tracker.update([agent("idle")], NOW);
  assert.equal(tracker.lastAt("t1"), NOW, "first sight without statusMs is now");
  tracker.update([agent("idle", { statusMs: NOW + HOUR })], NOW + 2 * HOUR);
  assert.equal(tracker.lastAt("t1"), NOW + HOUR);
  tracker.update([agent("idle", { statusMs: NOW })], NOW + 3 * HOUR);
  assert.equal(tracker.lastAt("t1"), NOW + HOUR);
  tracker.update([agent("idle", { statusMs: NOW + 99 * DAY })], NOW + 4 * HOUR);
  assert.equal(tracker.lastAt("t1"), NOW + 4 * HOUR);
  tracker.update([agent("idle", { statusMs: "soon" })], NOW + 5 * HOUR);
  assert.equal(tracker.lastAt("t1"), NOW + 4 * HOUR);
});

test("countBySpace", () => {
  const list = [
    { address: "a", space: "s1", status: "idle" },
    { address: "b", space: "s1", status: "idle" },
    { address: "c", space: "s1", status: "blocked" },
    { address: "d", space: "box/s2", status: "working" },
    { address: "e", space: "s3", status: null },
  ];
  const old = { a: NOW - 2 * DAY, b: NOW };
  const tracker = { lastAt: (address) => old[address] ?? null };
  const spaces = countBySpace(list, tracker, NOW);
  assert.deepEqual([...spaces.keys()], ["s1", "box/s2"]);
  assert.deepEqual(spaces.get("s1"), counts({ blocked: 1, idle: 1, frozen: 1 }));
  assert.deepEqual(spaces.get("box/s2"), counts({ working: 1 }));
});

const spaceCounts = (table) => (id) => table[id];
const folders = (...ids) => Object.fromEntries(ids.map((id) => [id, { name: id, folded: false }]));

test("aggregate: three levels and more, folded or not", () => {
  const tree = {
    folders: { ...folders("projects", "web", "front", "deep"), tools: { name: "tools", folded: true } },
    machines: {},
    children: {
      root: ["folder:projects", "folder:tools", "space:loose"],
      "folder:projects": ["folder:web", "space:infra"],
      "folder:web": ["folder:front", "space:api-server"],
      "folder:front": ["folder:deep"],
      "folder:deep": ["space:web-app"],
      "folder:tools": ["space:cli"],
    },
  };
  tree.folders.web.folded = true;
  const totals = aggregate(tree, spaceCounts({
    "web-app": counts({ done: 1 }),
    "api-server": counts({ idle: 2 }),
    infra: counts({ working: 1 }),
    cli: counts({ blocked: 1 }),
  }));
  assert.deepEqual(totals.get("folder:deep"), counts({ done: 1 }));
  assert.deepEqual(totals.get("folder:front"), counts({ done: 1 }));
  assert.deepEqual(totals.get("folder:web"), counts({ done: 1, idle: 2 }));
  assert.deepEqual(totals.get("folder:projects"), counts({ done: 1, working: 1, idle: 2 }));
  assert.deepEqual(totals.get("folder:tools"), counts({ blocked: 1 }));
  assert.deepEqual(totals.get("space:web-app"), counts({ done: 1 }));
  assert.deepEqual(totals.get("space:loose"), emptyCounts());
  assert.deepEqual(totals.get("root"), counts({ blocked: 1, done: 1, working: 1, idle: 2 }));
});

test("aggregate: loops stop", () => {
  const tree = {
    folders: folders("a", "b"),
    children: {
      root: ["folder:a", "root"],
      "folder:a": ["folder:b", "space:one"],
      "folder:b": ["folder:a", "folder:b", "space:two"],
    },
  };
  const totals = aggregate(tree, () => counts({ idle: 1 }));
  assert.equal(totals.get("root").idle, 2);
  assert.equal(totals.get("folder:a").idle, 2);
  assert.equal(totals.get("folder:b").idle, 1);
});

test("aggregate: a space or folder listed twice counts once", () => {
  const tree = {
    folders: folders("a", "b"),
    children: {
      root: ["folder:a", "folder:b", "space:one", "folder:a"],
      "folder:a": ["space:one", "space:one"],
      "folder:b": ["space:one"],
    },
  };
  const totals = aggregate(tree, () => counts({ done: 1 }));
  assert.equal(totals.get("root").done, 1);
  assert.equal(totals.get("folder:a").done, 1);
  assert.equal(totals.get("folder:b").done, 0);
});

test("aggregate: a machine and the folders in it", () => {
  const tree = {
    folders: folders("remote"),
    machines: { box: { folded: true } },
    children: {
      root: ["space:here", "machine:box"],
      "machine:box": ["folder:remote", "space:box/s2"],
      "folder:remote": ["space:box/s1"],
    },
  };
  const totals = aggregate(tree, spaceCounts({
    here: counts({ idle: 1 }),
    "box/s1": counts({ blocked: 1 }),
    "box/s2": counts({ frozen: 2 }),
  }));
  assert.deepEqual(totals.get("folder:remote"), counts({ blocked: 1 }));
  assert.deepEqual(totals.get("machine:box"), counts({ blocked: 1, frozen: 2 }));
  assert.deepEqual(totals.get("root"), counts({ blocked: 1, idle: 1, frozen: 2 }));
});

test("aggregate: a deleted folder's leftover list is not counted", () => {
  const tree = { folders: {}, children: { root: ["folder:gone"], "folder:gone": ["space:one"] } };
  const totals = aggregate(tree, () => counts({ idle: 1 }));
  assert.equal(totals.get("root").idle, 0);
  assert.equal(totals.has("folder:gone"), false);
});
