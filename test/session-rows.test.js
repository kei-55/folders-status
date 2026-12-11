// Run: npm test   (node --test, no dependencies). All names here are made up.
import { test } from "node:test";
import assert from "node:assert/strict";
import { optionOn, bucketOfState, isLoose, placeSessions, sessionsByTerminal, notesOf, agoText, usageOrder } from "../mods/folders-status/session-rows.js";

// projects > web > [web-app (s1)], api-server (s2) in projects, infra (s3) at the top.
const tree = {
  version: 1,
  folders: { a: { name: "projects" }, b: { name: "web" } },
  machines: {},
  children: { root: ["folder:a", "space:s3"], "folder:a": ["folder:b", "space:s2"], "folder:b": ["space:s1"] },
};
const entry = (name, over = {}) => ({
  key: `|background|${name}`, machine: null, kind: "background", id: name, name, cwd: "/work/web-app", terminal: null,
  sessionId: `${name}-0000`, state: "working", startedAt: null, shown: false, space: null, spaceName: "", tab: null, order: Infinity, openable: true, ...over,
});
const live = new Set(["s1", "s2", "s3"]);
const names = (entries) => (entries ?? []).map((e) => e.name);

test("optionOn: only a stored true is on", () => {
  assert.equal(optionOn(true), true);
  for (const value of [false, null, undefined, "true", 1, {}, []]) assert.equal(optionOn(value), false);
});

test("bucketOfState: a session's state as one of the sidebar's marks", () => {
  assert.equal(bucketOfState("needs"), "blocked");
  assert.equal(bucketOfState("failed"), "blocked");
  assert.equal(bucketOfState("working"), "working");
  assert.equal(bucketOfState("done"), "idle");
  for (const value of ["none", "", null, undefined, "toString", 3]) assert.equal(bucketOfState(value), null);
});

test("isLoose: a session Herdr does not show, or shows where no row stands for it", () => {
  assert.equal(isLoose(entry("a")), true);
  assert.equal(isLoose(entry("b", { shown: true, terminal: "t1", tab: "tab-1", space: "s1" }), new Set(["t1"])), false);
  // shown in a pane that is a plain terminal row: that row stands for it
  assert.equal(isLoose(entry("c", { shown: true, terminal: "t2", tab: "tab-1", space: "s1" }), new Set()), false);
  // in a terminal that is in no pane: an agent row if agents() lists it, else a row of its own
  assert.equal(isLoose(entry("d", { shown: true, terminal: "t3" }), new Set(["t3"])), false);
  assert.equal(isLoose(entry("e", { shown: true, terminal: "t3" }), new Set()), true);
  assert.equal(isLoose(null), false);
});

test("placeSessions: under the remembered space while it is still in the remembered folder", () => {
  const a = entry("refactor-auth"), b = entry("add-tests");
  const held = new Map([[a.key, { ref: "folder:b", space: "s1" }], [b.key, { ref: "folder:b", space: "s1" }]]);
  const got = placeSessions([a, b], held, tree, live, new Set());
  assert.deepEqual(names(got.bySpace.get("s1")), ["add-tests", "refactor-auth"]);
  assert.equal(got.byFolder.size, 0);
  assert.deepEqual(got.rest, []);
});

test("placeSessions: at the end of the remembered folder when the space is gone or has left it", () => {
  const gone = entry("gone-space"), moved = entry("moved-space");
  const held = new Map([[gone.key, { ref: "folder:b", space: "s9" }], [moved.key, { ref: "folder:b", space: "s2" }]]);
  const got = placeSessions([gone, moved], held, tree, live, new Set());
  assert.equal(got.bySpace.size, 0);
  assert.deepEqual(names(got.byFolder.get("folder:b")), ["gone-space", "moved-space"]);
  // a space the tree still lists, but that was closed
  const closed = placeSessions([gone], new Map([[gone.key, { ref: "folder:b", space: "s1" }]]), tree, new Set(["s2", "s3"]), new Set());
  assert.deepEqual(names(closed.byFolder.get("folder:b")), ["gone-space"]);
});

test("placeSessions: everything else goes to the rest, in name order", () => {
  const a = entry("nightly-check"), b = entry("docs-cleanup"), c = entry("old-folder");
  const shown = entry("fix-login", { shown: true, terminal: "t1", tab: "tab-1", space: "s1" });
  const held = new Map([[c.key, { ref: "folder:zz", space: "s1" }], [b.key, "broken"]]);
  const got = placeSessions([a, shown, b, c], held, tree, live, new Set(["t1"]));
  assert.deepEqual(names(got.rest), ["docs-cleanup", "nightly-check", "old-folder"]);
  assert.equal(got.bySpace.size + got.byFolder.size, 0);
});

test("placeSessions: a space remembered outside every folder: under it while it exists, else the rest", () => {
  const a = entry("at-the-top"), b = entry("closed-space"), c = entry("moved-in");
  const held = new Map([
    [a.key, { ref: "root", space: "s3" }],
    [b.key, { ref: "root", space: "s9" }],
    [c.key, { ref: "root", space: "s1" }], // the space went into a folder since: still under it
  ]);
  const got = placeSessions([a, b, c], held, tree, live, new Set());
  assert.deepEqual(names(got.bySpace.get("s3")), ["at-the-top"]);
  assert.deepEqual(names(got.bySpace.get("s1")), ["moved-in"]);
  assert.deepEqual(names(got.rest), ["closed-space"]);
  assert.equal(got.byFolder.size, 0);
  // the same with no folders at all
  for (const stored of [null, {}, { folders: {} }]) {
    const plain = placeSessions([a, b], held, stored, live, new Set());
    assert.deepEqual(names(plain.bySpace.get("s3")), ["at-the-top"]);
    assert.deepEqual(names(plain.rest), ["closed-space"]);
  }
  assert.deepEqual(names(placeSessions([a], new Map([[a.key, { ref: "root" }]]), tree, live, new Set()).rest), ["at-the-top"]);
});

test("placeSessions: without folders, or with odd input, a folder's place reads as none", () => {
  const a = entry("nightly-check");
  const held = new Map([[a.key, { ref: "folder:b", space: "s1" }]]);
  for (const stored of [null, undefined, {}, { folders: {} }, "tree", []]) {
    assert.deepEqual(names(placeSessions([a], held, stored, live, new Set()).rest), ["nightly-check"]);
  }
  assert.deepEqual(names(placeSessions([a], null, tree, null, null).rest), ["nightly-check"]);
  assert.deepEqual(placeSessions(null, null, null, null, null).rest, []);
  assert.deepEqual(placeSessions([null, 3, "x"], held, tree, live, new Set()).rest, []);
});

test("placeSessions: a space under a machine inside a folder counts as in that folder", () => {
  const remote = {
    version: 1,
    folders: { a: { name: "projects" } },
    machines: {},
    children: { root: ["folder:a"], "folder:a": ["machine:build-box"], "machine:build-box": ["space:build-box/s1"] },
  };
  const a = entry("deploy-check", { machine: "build-box" });
  const got = placeSessions([a], new Map([[a.key, { ref: "folder:a", space: "build-box/s1" }]]), remote, new Set(["build-box/s1"]), new Set());
  assert.deepEqual(names(got.bySpace.get("build-box/s1")), ["deploy-check"]);
});

test("sessionsByTerminal: the shown sessions by their terminal, the first one winning", () => {
  const a = entry("fix-login", { shown: true, terminal: "t1" });
  const b = entry("twice", { shown: true, terminal: "t1" });
  const got = sessionsByTerminal([a, b, entry("loose"), null]);
  assert.deepEqual([...got.keys()], ["t1"]);
  assert.equal(got.get("t1"), a);
  assert.equal(sessionsByTerminal(null).size, 0);
});

test("notesOf: one line per machine that could not be asked", () => {
  assert.deepEqual(notesOf([{ machine: null, error: null, sessions: [], parked: {} }]), []);
  assert.deepEqual(notesOf([{ machine: "build-box", error: "failed", sessions: [], parked: {} }]),
    [{ key: "note-build-box", text: "Could not list sessions on build-box" }]);
  // this computer without Claude Code is worth a note only when no machine answered
  assert.deepEqual(notesOf([{ machine: null, error: "missing" }, { machine: "build-box", error: null, sessions: [] }]), []);
  assert.deepEqual(notesOf([{ machine: null, error: "missing" }]), [{ key: "note-", text: "Claude Code not found on this computer" }]);
  assert.deepEqual(notesOf(null), []);
});

test("agoText: how long ago, in one unit", () => {
  assert.equal(agoText(0), "1m");
  assert.equal(agoText(25 * 60000), "25m");
  assert.equal(agoText(10 * 3600000), "10h");
  assert.equal(agoText(47 * 3600000), "47h");
  assert.equal(agoText(72 * 3600000), "3d");
  assert.equal(agoText(NaN), "1m");
});

test("usageOrder: the given machine first, then the others, each once", () => {
  assert.deepEqual(usageOrder("build-box", [null, "build-box", "other-box"]), ["build-box", null, "other-box"]);
  assert.deepEqual(usageOrder(null, [null, "build-box"]), [null, "build-box"]);
  assert.deepEqual(usageOrder(undefined, ["build-box"]), ["build-box"]);
  assert.deepEqual(usageOrder(null, null), [null]);
  assert.deepEqual(usageOrder("", [3, {}]), []);
});
