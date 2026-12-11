import { test } from "node:test";
import assert from "node:assert/strict";
import { spaceEntries, terminalCount, terminalLabel, tabLabel, hiddenOf, spaceClick } from "../mods/folders-status/space-rows.js";
import { sumTree } from "../mods/folders-status/status.js";

// Made-up tabs, panes and agents in the shapes spaces()[].tabs, panes() and agents() give.
const tab = (id, index, panes, name = String(index), named = false) => ({ id, index, panes, name, named });
const pane = (id, tabId, terminal, extra = {}) => ({ pane: id, tab: tabId, terminal, status: null, title: "", name: null, program: { name: "bash" }, focused: false, ...extra });
const agent = (address, tabId, paneId, status = "idle") => ({ address, tab: tabId, pane: paneId, status, title: "fix login" });

const kinds = (rows) => rows.map((r) => r.kind + (r.nested ? ">" : "") + ":" + (r.agent?.address ?? r.pane?.pane ?? r.tab.id));

test("one tab, one agent: as before, no split header", () => {
  const rows = spaceEntries([tab("tb1", 1, 1)], [pane("p1", "tb1", "t1", { status: "idle" })], [agent("t1", "tb1", "p1")]);
  assert.deepEqual(kinds(rows), ["agent:t1"]);
});

test("a terminal that is no agent gets its own row, in pane order", () => {
  const tabs = [tab("tb1", 1, 1), tab("tb2", 2, 1)];
  const panes = [pane("p1", "tb1", "t1", { status: "working" }), pane("p2", "tb2", "t2", { title: "npm run dev" })];
  const rows = spaceEntries(tabs, panes, [agent("t1", "tb1", "p1", "working")]);
  assert.deepEqual(kinds(rows), ["agent:t1", "terminal:p2"]);
  assert.equal(terminalCount(rows), 1);
});

test("a split tab: a header, then its panes under it in pane order", () => {
  const tabs = [tab("tb1", 1, 2, "dev", true), tab("tb2", 2, 1)];
  const panes = [
    pane("p1", "tb1", "t9"),                              // shell first
    pane("p2", "tb1", "t1", { status: "done" }),         // the agent beside it
    pane("p3", "tb2", "t3"),
  ];
  const rows = spaceEntries(tabs, panes, [agent("t1", "tb1", "p2", "done")]);
  assert.deepEqual(kinds(rows), ["split:tb1", "terminal>:p1", "agent>:t1", "terminal:p3"]);
  assert.equal(rows[0].panes, 2);
  assert.equal(terminalCount(rows), 2);
});

test("the tab's own pane count decides a split, even with a mod pane", () => {
  const rows = spaceEntries([tab("tb1", 1, 2)], [pane("p1", "tb1", "t1"), { pane: "p2", tab: "tb1", terminal: null, mod: "files" }], []);
  assert.deepEqual(kinds(rows), ["split:tb1", "terminal>:p1"]);
});

test("a sub-agent without a pane goes to the end of its tab", () => {
  const tabs = [tab("tb1", 1, 1)];
  const panes = [pane("p1", "tb1", "t1", { status: "idle" })];
  const rows = spaceEntries(tabs, panes, [agent("t5", "tb1", null, "working"), agent("t1", "tb1", "p1")]);
  assert.deepEqual(kinds(rows), ["agent:t1", "agent:t5"]);
});

test("an agent whose tab is not listed is still shown, at the end", () => {
  const rows = spaceEntries([tab("tb1", 1, 1)], [pane("p1", "tb1", "t1")], [agent("t7", "tbX", "pX")]);
  assert.deepEqual(kinds(rows), ["terminal:p1", "agent:t7"]);
});

test("a pane showing another space's agent is no terminal row", () => {
  const rows = spaceEntries([tab("tb1", 1, 1)], [pane("p1", "tb1", "t8")], [], new Set(["t8"]));
  assert.deepEqual(rows, []);
});

test("another tab's panes and empty input", () => {
  assert.deepEqual(spaceEntries([tab("tb1", 1, 1)], [pane("p9", "tbOther", "t9")], []), []);
  assert.deepEqual(spaceEntries(undefined, undefined, undefined), []);
  assert.equal(terminalCount(undefined), 0);
});

test("terminalLabel: pane name, then a lone tab's name, then title, then program", () => {
  const named = tab("tb1", 1, 1, "server", true);
  assert.equal(terminalLabel(pane("p", "tb1", "t", { name: "logs", title: "x" }), named, false), "logs");
  assert.equal(terminalLabel(pane("p", "tb1", "t", { title: "x" }), named, false), "server");
  assert.equal(terminalLabel(pane("p", "tb1", "t", { title: "npm run dev" }), named, true), "npm run dev");
  assert.equal(terminalLabel(pane("p", "tb1", "t", { title: "  " }), tab("tb1", 1, 1), false), "bash");
  assert.equal(terminalLabel({ pane: "p", tab: "tb1", terminal: "t" }, null, false), "terminal");
});

test("terminalLabel: a title that is only a folder shows its last part", () => {
  const plain = tab("tb1", 1, 1);
  assert.equal(terminalLabel(pane("p", "tb1", "t", { title: "C:\\work\\web-app" }), plain, false), "web-app");
  assert.equal(terminalLabel(pane("p", "tb1", "t", { title: "/srv/api/" }), plain, false), "api");
  assert.equal(terminalLabel(pane("p", "tb1", "t", { title: "~/notes" }), plain, false), "notes");
  assert.equal(terminalLabel(pane("p", "tb1", "t", { title: "~" }), plain, false), "~");
  assert.equal(terminalLabel(pane("p", "tb1", "t", { title: "ssh build-box" }), plain, false), "ssh build-box");
});

test("tabLabel: its name, or Tab N", () => {
  assert.equal(tabLabel(tab("tb1", 3, 2, "dev", true)), "dev");
  assert.equal(tabLabel(tab("tb1", 3, 2)), "Tab 3");
});

test("sumTree: terminal counts add up through nested folders, once per space", () => {
  const tree = {
    folders: { a: {}, b: {} },
    children: {
      root: ["folder:a", "space:s3"],
      "folder:a": ["folder:b", "space:s1"],
      "folder:b": ["space:s2", "space:s2"],
    },
  };
  const n = { s1: 1, s2: 2, s3: 4 };
  const totals = sumTree(tree, (id) => n[id] ?? 0, () => 0, (x, y) => x + y);
  assert.equal(totals.get("folder:b"), 2);
  assert.equal(totals.get("folder:a"), 3);
  assert.equal(totals.get("root"), 7);
});

test("hiddenOf reads only a list of ids", () => {
  assert.deepEqual([...hiddenOf(["a", 3, "b"])], ["a", "b"]);
  assert.equal(hiddenOf(null).size, 0);
  assert.equal(hiddenOf({ a: 1 }).size, 0);
});

test("spaceClick: active space folds, folded space unfolds, others select", () => {
  const known = new Set(["a", "b"]);
  assert.deepEqual(spaceClick(new Set(), "a", true, known), { hidden: ["a"], select: false });
  assert.deepEqual(spaceClick(new Set(["a"]), "a", true, known), { hidden: [], select: false });
  assert.deepEqual(spaceClick(new Set(["b"]), "b", false, known), { hidden: [], select: true });
  assert.deepEqual(spaceClick(new Set(["b"]), "a", false, known), { hidden: null, select: true });
  // a space that is gone drops out when the list is written
  assert.deepEqual(spaceClick(new Set(["gone"]), "a", true, known), { hidden: ["a"], select: false });
});
