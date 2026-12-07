// The tree lines in front of each row, and the places "Move to folder…" offers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { guidesOf, rowsOf, moveTargets, topFor } from "../mods/folders-status/tree.js";

// Each row's lines as one string, one character per level.
const drawn = (rows) => guidesOf(rows).map((marks) => marks.join(""));
const at = (...depths) => depths.map((depth) => ({ depth }));

test("guidesOf: the top level has no lines", () => {
  assert.deepEqual(drawn(at(0, 0, 0)), ["", "", ""]);
  assert.deepEqual(drawn([]), []);
});

test("guidesOf: ├ for a child with a later sibling, └ for the last", () => {
  assert.deepEqual(drawn(at(0, 1, 1, 1, 0)), ["", "├", "├", "└", ""]);
});

test("guidesOf: three levels and more, │ while an ancestor has a later sibling", () => {
  assert.deepEqual(drawn(at(0, 1, 2, 3, 4, 2, 1)), ["", "├", "│├", "││└", "││ └", "│└", "└"]);
  // Under a last child nothing runs on.
  assert.deepEqual(drawn(at(0, 1, 2, 2)), ["", "└", " ├", " └"]);
});

test("guidesOf: a top-level row ends every line", () => {
  assert.deepEqual(drawn(at(0, 1, 2, 0, 1)), ["", "└", " └", "", "└"]);
});

test("guidesOf: a space in a folder, and its agent rows keep the ancestors' lines", () => {
  // projects > [web > [web-app(agent), api-server], project-a(2 agents), docs-site(1 agent)]
  const rows = at(0, 1, 2, 3, 2, 1, 2, 2, 1, 2);
  assert.deepEqual(drawn(rows), ["", "├", "│├", "││└", "│└", "├", "│├", "│└", "└", " └"]);
});

test("guidesOf: an agent under a space that is not the last child has │ above it", () => {
  // folder > sub > [project-a(2 agents), other], then a sibling of sub
  assert.deepEqual(drawn(at(0, 1, 2, 3, 3, 2, 1)), ["", "├", "│├", "││├", "││└", "│└", "└"]);
});

test("guidesOf: agents and worktrees of one space are siblings", () => {
  // space(agent) with a worktree(agent) under it
  assert.deepEqual(drawn(at(0, 1, 1, 2)), ["", "├", "└", " └"]);
});

test("guidesOf: lines stop at a folded folder", () => {
  const folder = (name, folded) => ({ name, icon: "i", color: null, folded });
  const tree = {
    version: 1,
    folders: { a: folder("projects", false), z: folder("misc", true) },
    machines: {},
    children: { root: ["folder:a"], "folder:a": ["folder:z", "space:s2"], "folder:z": ["space:s1"] },
  };
  const rows = rowsOf(tree, { spaces: [{ id: "s1", machine: null }, { id: "s2", machine: null }], machines: [] });
  assert.deepEqual(rows.map((r) => r.key), ["folder:a", "folder:z", "space:s2"]);
  assert.deepEqual(drawn(rows), ["", "├", "└"]);
});

test("guidesOf: a through row is not a child, lines only pass it", () => {
  const rows = [{ depth: 0 }, { depth: 1 }, { depth: 2, through: true }, { depth: 2 }, { depth: 1 }];
  assert.deepEqual(drawn(rows), ["", "├", "││", "│└", "└"]);
});

// ---- moveTargets ----

function sample() {
  const folder = (name) => ({ name, icon: "i", color: null, folded: false });
  return {
    version: 1,
    folders: { a: folder("A"), b: folder("B"), c: folder("C"), d: folder("D"), m: folder("remote-tools"), o: folder("elsewhere") },
    machines: {},
    children: {
      root: ["folder:a", "folder:d", "machine:dev", "machine:other"],
      "folder:a": ["folder:b", "space:s1"],
      "folder:b": ["folder:c"],
      "folder:c": ["space:s2"],
      "folder:d": [],
      "machine:dev": ["folder:m", "space:dev/r1"],
      "folder:m": [],
      "machine:other": ["folder:o"],
    },
  };
}
const known = {
  spaces: [{ id: "s1", machine: null }, { id: "s2", machine: null }, { id: "s3", machine: null }, { id: "dev/r1", machine: "dev" }],
  machines: ["dev", "other"],
};
const offered = (key, tree = sample()) => moveTargets(tree, key, known).map((c) => `${c.label}${c.current ? " *" : ""}`);

test("moveTargets: Top level, then folders in tree order by path; the current one marked", () => {
  assert.deepEqual(offered("space:s1"), ["Top level", "A *", "A / B", "A / B / C", "D"]);
  assert.deepEqual(offered("space:s2"), ["Top level", "A", "A / B", "A / B / C *", "D"]);
});

test("moveTargets: a space no list holds yet is at the top level", () => {
  assert.deepEqual(offered("space:s3"), ["Top level *", "A", "A / B", "A / B / C", "D"]);
});

test("moveTargets: a folder is not offered itself or what is inside it", () => {
  assert.deepEqual(offered("folder:b"), ["Top level", "A *", "D"]);
  assert.deepEqual(offered("folder:a"), ["Top level *", "D"]);
});

test("moveTargets: folded folders are offered too", () => {
  const tree = sample();
  tree.folders.a.folded = true;
  assert.deepEqual(offered("space:s3", tree), ["Top level *", "A", "A / B", "A / B / C", "D"]);
});

test("moveTargets: a remote space stays on its machine", () => {
  const targets = moveTargets(sample(), "space:dev/r1", known);
  assert.deepEqual(targets.map((c) => [c.ref, c.label, c.current]), [
    ["machine:dev", "Top level", true],
    ["folder:m", "remote-tools", false],
  ]);
  // Also when the machine is not among what is known.
  assert.deepEqual(moveTargets(sample(), "space:dev/r1", { spaces: [], machines: [] }).map((c) => c.ref), ["machine:dev", "folder:m"]);
});

test("moveTargets: a folder on a machine stays there; a machine inside a folder keeps its folders apart", () => {
  assert.deepEqual(offered("folder:m"), ["Top level *"]);
  const tree = sample();
  tree.children.root = ["folder:a", "folder:d", "machine:other"];
  tree.children["folder:d"] = ["machine:dev"];
  assert.deepEqual(offered("space:s3", tree), ["Top level *", "A", "A / B", "A / B / C", "D"]);
  assert.deepEqual(offered("space:dev/r1", tree), ["Top level *", "remote-tools"]);
});

test("topFor: the machine's top level for what is on a machine, else the root", () => {
  assert.equal(topFor(sample(), "space:dev/r1"), "machine:dev");
  assert.equal(topFor(sample(), "folder:m"), "machine:dev");
  assert.equal(topFor(sample(), "space:s2"), "root");
  assert.equal(topFor(sample(), "folder:c"), "root");
});
