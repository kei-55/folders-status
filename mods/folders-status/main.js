// folders-status. This file started as Herdr's "spaces" mod, v0.1.18
// (https://github.com/herdrdev/herdr-app, defaults/mods/spaces, Apache License
// 2.0; see LICENSE-APACHE and NOTICE). The folder tree parts follow
// herdr-folders (https://github.com/chrisggraham/herdr-folders), which changed
// an earlier version of the same mod. Changed from Herdr's, per Apache 2.0
// section 4(b):
//   - the rows are drawn as a tree of folders, spaces and remote machines
//     (tree.js, folders.js); the "This computer" header is gone;
//   - a New folder button on the header (not in the narrow rail);
//   - a machine's fold state is kept in the folder tree, not localStorage;
//   - dragging a row moves it in the tree, not in Herdr's space order;
//   - right-click on a space opens this mod's menu: Herdr's items with colors;
//   - agent status: counts on folder rows and machine headers, a mark on each
//     space, a row per agent under its space (status.js, status-view.js);
//   - under each space also its other terminals, and a header for each tab
//     split into panes; folder rows and machine headers count the terminals
//     (a click on the active space puts these rows away, another brings them back)
//     (space-rows.js);
//   - tree lines in front of nested rows, turned on and off from the header's
//     right-click menu;
//   - two options in that menu, both off at first (sessions.js): Claude Code
//     sessions (a dim row for one Herdr does not show, how long each has run,
//     a one-line summary), and an "AI usage" box at the bottom;
//   - git paths are read with either separator;
//   - nothing is started or written during `herdr-app check`.
//
// Spaces: stable colored avatars, worktrees under their checkout, in folders of
// any depth. After a space's name, the repo its first terminal is in now, only
// where unusual: branch, ahead/behind; then its most urgent agent state. Click
// to switch, right-click for its menu, drag to move.

import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { spaces, machines, panes, agents, terminals, run, openOverlay, exec, hc, theme, shared, setShared, setAgentOrder, watchFolder, window, layout, props, checking } from "herdr";
import { Folders, overlayFor, openSpaceMenu, openHeaderMenu, adoptOldStore, linesOn, NODE_STUB } from "./folders.js";
import { nameOf, spaceOrder, guidesOf, agentLabel, isHex } from "./tree.js";
import { emptyCounts, addCounts, totalOf, urgentOf, bucketOf, createTracker, countBySpace, aggregate, sumTree } from "./status.js";
import { markView, countsView, terminalsView } from "./status-view.js";
import { spaceEntries, terminalCount, terminalLabel, tabLabel, hiddenOf, spaceClick } from "./space-rows.js";
import { Sessions, POLL_MS, usageOn, noFolderFolded, SESSION_ROW, DETAIL_ROW, NO_FOLDER_ROW, NOTE_ROW } from "./sessions.js";

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// The sidebar's rail goes by its width, not a flag: dragging its edge narrows it too.
const narrow = () => (find(layout(), "sidebar")?.size?.px ?? Infinity) < 160;

// Where a space is now: its first terminal's live folder, else where it was made.
// `ps`: panes(), read once by the caller (each read copies every pane).
function place(s, ps) {
  const tabs = new Set((s.tabs ?? []).map((c) => c.id));
  return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
}
const rowHeight = ({ tree }) => (tree ? 28 : 30);
const AGENT_ROW = 24;
const MACHINE_ROW = 26;
const FOLDER_ROW = 28;
// With tree lines, an agent row sits one level in, so this much padding keeps
// its label where it is without them; its elbow is a little longer.
const AGENT_PAD = 21;
const AGENT_STUB = 10;
// Without tree lines, a row under a split tab's header goes this much further in
// (one level of the tree).
const NESTED_PAD = 14;
const RAIL_CELL = 32;
const RAIL_ROW = 26;
// A space's name and its git tail never shrink below this, so a short one ("api")
// stays readable instead of turning into an ellipsis next to a long branch.
const SIDE_MIN = 48;
const railCell = (el) => h_flex().flex_none().justify_center().child(el);
const where = (s, ps) => JSON.stringify([s.machine ?? null, place(s, ps)]);
// Paths may use either separator (git on Windows answers with "/").
const slashed = (path) => path.replace(/\\/g, "/");
const base = (path) => slashed(path).replace(/\/+$/, "").split("/").pop();
// A repo's name from its git folder: the folder holding .git, a bare repo's own
// name, or the folder holding a hidden bare repo (<project>/.bare).
const repoName = (common) => {
  const path = slashed(common);
  if (path.endsWith("/.git")) return base(path.slice(0, -5));
  const own = base(path);
  return own === ".bare" ? base(path.slice(0, -own.length - 1)) : own.replace(/\.git$/, "");
};
// Changes made outside Herdr (an editor's save, a commit in another app): looked
// for this often, in repos the list shows, while the window is in front.
const FALLBACK = 60000;
// Places looked at together (two git runs each). All at once, a few hundred spaces
// run out of the app's open files (256 when started from the Dock on macOS) or
// past a machine core's 16 running execs, and those spaces wait for FALLBACK.
const AT_ONCE = 6;
// How often the list is drawn again so an agent left alone for a day shows it.
const STALE_LOOK = 10 * 60 * 1000;

// Both runs, finished: a place isn't done while one of its runs still holds a slot.
async function both(a, b) {
  const done = await Promise.allSettled([a, b]);
  const failed = done.find((d) => d.status === "rejected");
  if (failed) throw failed.reason;
  return done.map((d) => d.value);
}

// What a stored color name looks like on an avatar (the same in every mod
// that draws space avatars): one strong color per hue, light and dark alike.
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };

// Keep the whole leading emoji in the avatar (same rule in spaces and picker).
// Newer pictographs such as 🖥 may be drawn as emoji without VS16. A trailing
// selector, modifier or joiner can signal that we matched only part of a glyph.
const EMOJI = /^(?:[#*0-9]️?⃣|\p{Regional_Indicator}{2}|(?:\p{Emoji_Presentation}|(?=[\u{1F000}-\u{1FFFF}])\p{Extended_Pictographic}|\p{Extended_Pictographic}(?=️)|\p{Emoji_Modifier_Base}(?=\p{Emoji_Modifier}))️?[\p{Emoji_Modifier}\u{E0020}-\u{E007F}]*(?:‍\p{Extended_Pictographic}️?\p{Emoji_Modifier}?)*)(?![\p{Grapheme_Extend}\p{Emoji_Modifier}‍])/u;
function spaceAvatar(name) {
  return EMOJI.exec(name)?.[0] ?? ([...name][0]?.toUpperCase() ?? "?");
}

const RECONNECT_KEY = "folders-status.reconnecting";

// The spaces whose rows below are put away (a click on the active space).
const HIDDEN_KEY = "folders-status.hidden";

// The record of each agent's last change, in shared state (see init).
const TRACK_KEY = "folders-status.track";
const TRACK_EVERY = 5000;
const sharedStorage = {
  getItem: (key) => { const v = shared(key); return v == null ? null : JSON.stringify(v); },
  setItem: (key, text) => { setShared(key, JSON.parse(text)); },
};

// agents() with what only terminals() knows about when each one started and
// last changed (left out when the core does not say).
function timed(list) {
  const known = new Map(terminals().map((term) => [term.address, term]));
  const number = (value) => (typeof value === "number" ? value : null);
  return list.map((a) => ({
    address: a.address,
    status: a.status,
    created: number(known.get(a.address)?.created_ms),
    statusMs: number(known.get(a.address)?.status_ms),
  }));
}

export default class Spaces extends View {
  init(_props, cx) {
    // Opened as one of the folder menus or dialogs: draw only that.
    this.overlay = overlayFor(props(), cx);
    if (this.overlay) return;
    this.folders = new Folders();
    // Kept in shared state, not localStorage: localStorage is per mod and props,
    // and the two layouts give this mod different props.
    this.tracker = createTracker(sharedStorage, TRACK_KEY);
    this.git = {}; // where() -> { name, branch, ahead, behind, repo, linked }, null: not a repo
    this.checked = {}; // where() -> when it was last looked at
    this.unsure = new Set(); // where()s git couldn't answer for (a machine away)
    this.pending = new Set(); // where()s to look at next
    this.busy = {}; // pane -> an agent working or a program in front of its shell
    this.ready = {}; // machine -> its layout was readable at the last look
    this.at = {}; // space -> its where() at the last look
    this.watching = new Map(); // local repos' pending folder watches
    // Spaces made while this runs wait (at most a moment) for their git, so a
    // worktree appears under its repo instead of jumping there.
    this.shown = new Set(spaces().map((s) => s.id));
    this.born = {};
    this.scroll = ScrollHandle.new(); // the list's position: the active space is brought into view through it
    this.activeAt = -1; // the active space's place among the list's children, -1 when not drawn
    this.machines = [];
    try {
      // In shared state, like the track record: the two layouts give this mod
      // different props, and localStorage is per mod and props.
      const saved = shared(RECONNECT_KEY);
      this.reconnecting = saved && typeof saved === "object" && !Array.isArray(saved) ? JSON.parse(JSON.stringify(saved)) : {};
      for (const [name, state] of Object.entries(this.reconnecting)) {
        if (typeof state?.machine?.name !== "string") delete this.reconnecting[name];
        else state.busy = false;
      }
    } catch { this.reconnecting = {}; }
    this.folded = new Set(); // machines folded in the folder tree, read each tick
    // The two options of the header's menu. Off, this starts and reads nothing.
    this.sessions = new Sessions();
    // `herdr-app check` runs init for real: no writes, programs or timers there.
    if (checking()) return;
    adoptOldStore();
    this.refreshMachines(cx);
    cx.timer.every(15000, cx => this.refreshMachines(cx));
    // Refresh only when the refs could have changed (see `due`).
    cx.timer.every(250, (cx) => this.checkNew(cx));
    cx.timer.every(STALE_LOOK, (cx) => cx.notify());
    // Writing shared state re-renders every mod, so the record is updated from a
    // timer, never from render.
    this.track(cx);
    cx.timer.every(TRACK_EVERY, (cx) => this.track(cx));
    cx.timer.every(POLL_MS, (cx) => this.sessions.tick(cx));
  }

  saveReconnecting() {
    setShared(RECONNECT_KEY, JSON.parse(JSON.stringify(this.reconnecting)));
  }

  // Notes the agents' changes; redraws when the record changed.
  track(cx) {
    if (this.tracker.update(timed(agents()), Date.now())) cx.notify();
  }

  checkNew(cx) {
    const now = Date.now();
    const sp = spaces();
    this.folded = this.folders.foldedMachines();
    this.folders.adoptNew(sp);
    for (const s of sp) if (!this.shown.has(s.id)) this.born[s.id] ??= now;
    const due = this.due(now, sp, panes());
    if (due.size) this.refreshGit(due, cx);
    if (sp.some((s) => !this.shown.has(s.id)) || this.orderingDue(now)) cx.notify();
  }

  // Places whose git could have changed: new ones (a new space, a cd), where a
  // command or an agent's turn just ended (a checkout, a commit, edits), those on
  // a machine that is back, and repos in view whose fallback is due.
  due(now, sp, ps) {
    // Moved there: what it knew of that place may be old.
    const at = {};
    for (const s of sp) at[s.id] = where(s, ps);
    const keys = new Set(Object.values(at).filter((k) => JSON.parse(k)[1]));
    for (const k of Object.keys(this.git)) if (!keys.has(k)) {
      delete this.git[k];
      delete this.checked[k];
      this.unsure.delete(k);
    }
    const repos = new Set(Object.values(this.git).filter(Boolean).map((g) => g.repo));
    for (const [repo, pending] of this.watching) if (!repos.has(JSON.stringify([null, repo]))) {
      this.watching.delete(repo);
      pending.cancel();
    }
    const due = new Set([...keys].filter((k) => !(k in this.git)));
    for (const [id, k] of Object.entries(at)) if (this.at[id] && this.at[id] !== k && keys.has(k)) due.add(k);
    this.at = at;
    const spaceOf = {};
    for (const s of sp) for (const t of s.tabs ?? []) spaceOf[t.id] = s;
    const busy = {};
    for (const p of ps) {
      if (!p.terminal || !spaceOf[p.tab]) continue;
      busy[p.pane] = p.status === "working" || !(p.program?.shell || p.program?.agent);
      if (this.busy[p.pane] && !busy[p.pane]) this.sameRepo(at[spaceOf[p.tab].id], keys).forEach((k) => due.add(k));
    }
    this.busy = busy;
    for (const m of machines()) {
      const ready = m.layout === "ready";
      if (ready && this.ready[m.name] === false) for (const k of keys) if (JSON.parse(k)[0] === m.name) due.add(k);
      this.ready[m.name] = ready;
    }
    if (window().active) {
      for (const k of keys) {
        const asks = this.git[k] || this.unsure.has(k);
        if (asks && !this.folded.has(JSON.parse(k)[0]) && now - (this.checked[k] ?? 0) > FALLBACK) due.add(k);
      }
    }
    return due;
  }

  // `key` and the other places in its repo (a commit there moves their ahead/behind).
  sameRepo(key, keys) {
    const repo = this.git[key]?.repo;
    return [key, ...(repo ? [...keys].filter((k) => this.git[k]?.repo === repo) : [])];
  }

  refreshMachines(cx) {
    cx.spawn(async cx => {
      try { const r = await hc(["machine", "ls", "--json"]); if (r.code === 0) this.machines = (JSON.parse(r.stdout).machines ?? []).filter((m) => !m.temporary); } catch {}
      cx.notify();
    });
  }

  rebuilt(machine) {
    return machine?.state === "unreachable" && /^a different core answers there \("[^"]+"\)$/.test(machine.why ?? "");
  }

  reconnect(machine, cx) {
    const name = machine.name;
    if (this.reconnecting[name]?.busy) return;
    const state = this.reconnecting[name] ??= { machine, removed: false };
    state.busy = true;
    state.error = null;
    this.saveReconnecting();
    cx.notify();
    cx.spawn(async cx => {
      try {
        const ask = async args => {
          const r = await hc([...args, "--json"]);
          if (r.code !== 0) {
            let error;
            try { error = JSON.parse(r.stdout || r.stderr).error?.message; } catch {}
            throw new Error(error || r.stderr || r.stdout || "Couldn't connect.");
          }
        };
        if (!state.removed) {
          await ask(["machine", "rm", name]);
          state.removed = true;
          this.saveReconnecting();
        }
        const args = ["machine", "add"];
        if (machine.via) args.push("--via", machine.target);
        else args.push(machine.target);
        args.push("--name", name);
        if (machine.session) args.push("--session", machine.session);
        if (machine.temporary) args.push("--temp");
        await ask(args);
        this.folders.unfoldMachine(name);
        delete this.reconnecting[name];
      } catch (e) {
        state.error = String(e.message ?? e);
        state.busy = false;
      }
      this.saveReconnecting();
      this.refreshMachines(cx);
      cx.notify();
    });
  }

  // One look at a time, each place once however often it was asked for meanwhile.
  refreshGit(keys, cx) {
    for (const k of keys) this.pending.add(k);
    if (this.refreshing) return;
    this.refreshing = true;
    cx.spawn(async (cx) => {
      while (this.pending.size) {
        const keys = [...this.pending];
        this.pending.clear();
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(AT_ONCE, keys.length) }, async () => {
          while (next < keys.length) await this.check(keys[next++], cx);
        }));
      }
      this.refreshing = false;
      cx.notify();
    });
  }

  // One place's git: branch, ahead/behind, its repo.
  async check(key, cx) {
    const [on, cwd] = JSON.parse(key);
    this.checked[key] = Date.now();
    this.unsure.delete(key);
    try {
      // Ref-only reads avoid scanning the worktree or waking its index watch.
      // Two reads: a folder name may itself contain a newline.
      const [r, common] = await both(
        exec("git", ["rev-parse", "--path-format=absolute", "--show-toplevel"], { cwd, on }),
        exec("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd, on }),
      );
      if (r.code !== 0 || common.code !== 0) {
        // Only git's own "no" is remembered as no repo; anything else is asked again.
        if (!/not a git repository/i.test(r.code !== 0 ? r.stderr : common.stderr)) {
          this.unsure.add(key);
          this.git[key] ??= null;
        } else this.git[key] = null;
        return;
      }
      // The repo's own .git folder names it; a worktree's top differs from it.
      const top = r.stdout.replace(/\r?\n$/, ""), repo = common.stdout.replace(/\r?\n$/, "");
      const [branch, counts] = await both(
        exec("git", ["symbolic-ref", "-q", "HEAD"], { cwd, on }),
        exec("git", ["rev-list", "--left-right", "--count", "HEAD...@{upstream}"], { cwd, on }),
      );
      const name = repoName(repo);
      const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : [0, 0];
      const info = { name, branch: branch.code === 0 ? branch.stdout.trim().replace(/^refs\/heads\//, "") : "(detached)", ahead, behind, repo: JSON.stringify([on, repo]), linked: slashed(repo) !== `${slashed(top)}/.git` };
      this.git[key] = info;
      if (!on) this.watch(repo, cx);
    } catch {
      // Couldn't ask (the machine is away): keep what it showed, look again later.
      this.git[key] ??= null;
      this.unsure.add(key);
    }
  }

  watch(repo, cx) {
    if (this.watching.has(repo)) return;
    const pending = watchFolder(repo);
    this.watching.set(repo, pending);
    cx.spawn(async (cx) => {
      let current = pending;
      try {
        for (;;) {
          await current;
          if (this.watching.get(repo) !== current) return;
          const mine = JSON.stringify([null, repo]);
          const keys = Object.keys(this.git).filter((k) => this.git[k]?.repo === mine);
          if (!keys.length) break;
          this.refreshGit(keys, cx);
          current = watchFolder(repo);
          this.watching.set(repo, current);
        }
      } catch {}
      if (this.watching.get(repo) === current) this.watching.delete(repo);
    });
  }

  menu(w, g, nested) {
    openSpaceMenu(w.id, g ? (g.linked ? "linked" : "main") : null, nested);
  }

  orderingDue(now) {
    return this.ordering && now - this.ordering.at >= 1000
      && this.ordering.machines.every(name => machines().some(m => m.name === name && m.layout === "ready"));
  }

  // Spaces in order, each worktree space moved under its main checkout's.
  ordered() {
    const sp = spaces(), ps = panes();
    const ready = (w) => this.shown.has(w.id) || where(w, ps) in this.git || Date.now() - (this.born[w.id] ??= Date.now()) > 1500;
    for (const w of sp) if (!this.shown.has(w.id) && ready(w)) this.shown.add(w.id);
    const list = sp.map((w, i) => ({ w, i, g: this.git[where(w, ps)] ?? null }));
    const mains = new Set(list.filter((r) => r.g && !r.g.linked).map((r) => r.g.repo));
    const nested = (r) => r.g?.linked && mains.has(r.g.repo);
    const out = [];
    const placed = new Set(); // repos whose worktrees are listed (under the first of its spaces)
    for (const r of list) {
      if (nested(r)) continue;
      out.push({ ...r, tree: null });
      if (!r.g || r.g.linked || placed.has(r.g.repo)) continue;
      placed.add(r.g.repo);
      const kids = list.filter((k) => nested(k) && k.g.repo === r.g.repo);
      kids.forEach((k, n) => out.push({ ...k, tree: n === kids.length - 1 ? "└─" : "├─" }));
    }
    // Simulate the batch so later indexes include earlier moves. An attempted
    // write can lose a sync conflict: allow the echo to settle before retrying.
    const order = sp.map(w => w.id);
    const target = out.map(r => r.w.id);
    const key = JSON.stringify([order, target, machines()]);
    if (order.every((id, i) => id === target[i])) {
      this.ordering = null;
    } else if (!checking() && (this.ordering?.key !== key || this.orderingDue(Date.now()))) {
      const moved = new Set();
      this.ordering = { key, at: Date.now(), machines: [] };
      for (let i = 0; i < out.length; i++) {
        const from = order.indexOf(out[i].w.id);
        if (from === i) continue;
        run("space.move", { id: out[i].w.id, index: i + 1 });
        moved.add(out[i].w.machine ?? null);
        order.splice(i, 0, order.splice(from, 1)[0]);
      }
      this.ordering.machines = [...moved];
    }
    return out.filter(r => this.shown.has(r.w.id));
  }

  // The agents now: each space's own list and counts.
  agentState() {
    const now = Date.now();
    const list = agents();
    const bySpace = new Map();
    for (const a of list) {
      if (!bySpace.has(a.space)) bySpace.set(a.space, []);
      bySpace.get(a.space).push(a);
    }
    return { now, list, bySpace, counts: countBySpace(list, this.tracker, now) };
  }

  // The rows as the folder tree: folders, spaces (each with its worktrees) and a
  // header per remote machine, in the tree's order.
  grouped(t, collapsed) {
    const rows = this.ordered();
    const state = this.agentState();
    // Each space with the worktree spaces nested under it.
    const groups = {};
    let last = null;
    for (const r of rows) {
      if (r.tree && last && groups[last][0].g?.repo === r.g?.repo) {
        groups[last].push(r);
        continue;
      }
      last = `space:${r.w.id}`;
      groups[last] = [r];
    }
    const tops = Object.values(groups).map(([r]) => ({ id: r.w.id, machine: r.w.machine ?? null }));
    const remote = [...new Set([...rows.map(r => r.w.machine).filter(Boolean), ...this.machines.map(m => m.name), ...Object.keys(this.reconnecting)])].sort();
    const loading = m => {
      const layout = machines().find(k => k.name === m)?.layout;
      return layout === "loading" || (!layout && this.machines.some(k => k.name === m && k.state === "connected"))
        || spaces().some(s => (s.machine ?? null) === m && !this.shown.has(s.id));
    };
    const loadingRow = m => h_flex().id(`machine-loading-${m ?? "local"}`).h(28).flex_none().px(collapsed ? 0 : 8).items_center().when(collapsed, el => el.justify_center()).text_size(12).text_color(t.dim).child(collapsed ? "…" : "Loading…");
    const known = { spaces: tops, machines: remote };
    const nodes = this.folders.nodes(known);
    // A space counts together with the worktrees under it. Those have no place
    // of their own in the tree, so a key left for one counts nothing.
    const own = (id) => state.counts.get(id) ?? emptyCounts();
    const together = new Map(Object.values(groups).map((group) =>
      [group[0].w.id, group.reduce((sum, r) => addCounts(sum, own(r.w.id)), emptyCounts())]));
    const sums = aggregate(this.folders.tree, (id) => together.get(id) ?? emptyCounts());
    // What hangs under each space (agents, terminals, split tabs), and the
    // terminals counted like the agents: a space with its worktrees.
    const allPanes = panes();
    const agentAddresses = new Set([...state.bySpace.values()].flat().map((a) => a.address));
    const entries = new Map(spaces().map((s) => [s.id, spaceEntries(s.tabs, allPanes, state.bySpace.get(s.id) ?? [], agentAddresses)]));
    const terms = (id) => terminalCount(entries.get(id));
    const termsTogether = new Map(Object.values(groups).map((group) =>
      [group[0].w.id, group.reduce((sum, r) => sum + terms(r.w.id), 0)]));
    const hidden = hiddenOf(shared(HIDDEN_KEY));
    const termSums = sumTree(this.folders.tree, (id) => termsTogether.get(id) ?? 0, () => 0, (a, b) => a + b);
    this.orderAgents(known, groups, state);
    // Where the active space lands among the children this returns: the list
    // scrolls by its direct children.
    this.activeAt = -1;
    // Claude Code sessions, when that option is on (never in the rail).
    const ses = collapsed ? null : this.sessions.frame(state.list, state.now);
    if (!nodes.length && !ses?.rest.length && !ses?.notes.length) return loading(null) ? [loadingRow(null)] : [];

    // The list is planned first and drawn after: the tree lines of a row depend
    // on the rows below it. A line of the plan is { depth, height, draw };
    // `depth` is its level in the tree, `indent` where it sits if not there.
    const lines = !collapsed && linesOn();

    // A session without a row of Herdr's, and its summary when it is selected.
    // `pad`: where the row's content starts.
    const sessionLines = (entry, depth, pad, stub) => {
      const out = [{ depth, height: SESSION_ROW, stub, draw: () => this.sessions.sessionRow(entry, ses, t, pad) }];
      const text = this.sessions.detailOf(entry);
      if (text) out.push({ depth, through: true, height: DETAIL_ROW, draw: () => this.sessions.detailRow(entry.key, text, t, pad + 18) });
      return out;
    };

    // One space and its worktrees, each with its agents, terminals and split tabs.
    const spaceLines = (node) => {
      const planned = groups[node.key].flatMap((r, n) => {
        const urgent = urgentOf(n === 0 ? together.get(r.w.id) : own(r.w.id));
        if (collapsed) return [{ depth: node.depth, height: RAIL_ROW, draw: () => this.compact(r, t, urgent) }];
        // Worktrees hang from their repository's space, agents from their space.
        const depth = node.depth + (n === 0 ? 0 : 1);
        const away = hidden.has(r.w.id);
        const below = (away ? [] : entries.get(r.w.id) ?? []).flatMap((e) => {
          const level = depth + 1 + (e.nested ? 1 : 0);
          const draw = e.kind === "split" ? () => this.splitRow(e, r, allPanes, t, lines)
            : e.kind === "terminal" ? () => this.terminalRow(e, r, t, lines)
            : () => this.agentRow(e.agent, r, e.nested ? null : e.tab, state.now, t, lines, e.nested, ses ? this.sessions.ageOf(ses, e.agent.address) : "");
          const row = { depth: level, height: AGENT_ROW, stub: AGENT_STUB, draw };
          // The agent in view: its session's one-line summary under it.
          const text = ses && e.kind === "agent" ? this.sessions.detailAt(ses, e.agent.address) : "";
          if (!text) return [row];
          const pad = this.belowPad(r.tree, lines, e.nested);
          return [row, { depth: level, through: true, height: DETAIL_ROW, draw: () => this.sessions.detailRow(e.agent.address, text, t, pad) }];
        });
        // Sessions that were last shown in this space and are in no terminal now.
        if (ses && !away) {
          for (const entry of ses.bySpace.get(r.w.id) ?? []) below.push(...sessionLines(entry, depth + 1, this.belowPad(r.tree, lines, false), AGENT_STUB));
        }
        return [{ depth, height: rowHeight(r), draw: () => this.row(r, t, urgent, lines, away ? terms(r.w.id) : -1) }, ...below];
      });
      // Without tree lines the whole block sits at the space's own level.
      if (!lines) for (const line of planned) line.indent = node.depth;
      node.height = planned.reduce((sum, line) => sum + line.height, 0); // a drag splits the block in halves
      return planned;
    };

    // A machine's header, its login guidance, and, unless it's folded, a row to
    // start a space when it has nothing.
    const machinePlan = (node) => {
      const m = nameOf(node.key);
      const repair = this.reconnecting[m];
      const machine = this.machines.find(k => k.name === m) ?? repair?.machine;
      const connected = !m || machine?.state === "connected";
      const rebuilt = this.rebuilt(machine) || !!repair;
      const login = machine?.state === "needs_login" ? `hc machine login ${m}` : null;
      const folded = node.folded;
      const counts = sums.get(node.key) ?? emptyCounts();
      const urgent = urgentOf(counts);
      const icon = svg("mods/workspace-chrome/server.svg").size(13).flex_none();
      const badge = div().absolute().right(-3).bottom(-2).size(6).rounded(3).border_1().border_color(t.chrome).bg(connected ? t.ansi2 : t.dim);
      const head = h_flex().id(`machine-${m}`).h(26).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().text_size(11).text_color(t.dim)
        .when(collapsed, el => el.relative().mt(4).w(RAIL_CELL).justify_center().rounded(6).tooltip(login ? `${m} needs a login: run ${login}. Click for Copy.` : `${m} · ${connected ? "connected" : (machine?.state ?? "asleep").replace(/_/g, " ")}`))
        .cursor_pointer().hover(s => s.bg(t.hover))
        .on_click((_e, cx) => {
          if (collapsed && login) { run("app.settings", { section: "machines" }); return; }
          this.folders.toggleFold(node.key);
          cx.notify();
        })
        .when(machine?.keeps_running_after_logout === false, el => el.child(div().id(`machine-logout-${m}`)
          .flex_none().text_color(t.blocked).tooltip("Agents stop when you disconnect. Click for the fix.")
          .on_click((_e, cx) => { cx.stop_propagation(); openOverlay({ mod: "machine-add", kind: "dialog", width: 560 }); }).child("⚠")))
        .when(!collapsed, el => el.child(icon))
        .when(collapsed, el => el.child(div().relative().flex_none().child(icon).child(badge))
          .when(Boolean(urgent), el => el.child(div().absolute().right(0).top(0).child(markView(urgent, t)))))
        .when(!collapsed, el => el.child(div().flex_1().truncate().child(m))
          .when(!connected && !rebuilt && !login, el => el.child(div().flex_none().child((machine?.state ?? "asleep").replace(/_/g, " "))))
          .when(rebuilt, el => el.child(h_flex().flex_none().gap(3).items_center()
            .child(div().max_w(140).truncate().child(repair?.error || "rebuilt ·"))
            .child(div().id(`machine-connect-${m}`).text_color(repair?.error ? t.blocked : t.muted)
              .hover(s => s.text_color(t.foreground))
              .tooltip(repair?.error || "This machine was rebuilt or replaced. Click to connect to the new one.")
              .on_click((_e, cx) => { cx.stop_propagation(); this.reconnect(machine, cx); })
              .child(repair?.busy ? "Connecting…" : "Connect"))))
          .when(totalOf(counts) > 0, el => el.child(countsView(counts, t)))
          .when((termSums.get(node.key) ?? 0) > 0, el => el.child(terminalsView(termSums.get(node.key), t)))
          .when(connected, el => el.child(div().id(`machine-add-${m}`).flex_none().px(4).rounded(4).hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click((_e, cx) => { cx.stop_propagation(); run("space.new", { machine: m }); }).child("+")))
          .child(div().size(6).rounded(3).flex_none().bg(connected ? t.ansi2 : t.dim))
          .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none()));
      const empty = h_flex().id(`machine-new-${m}`).h(28).flex_none().px(collapsed ? 0 : 8).gap(7).items_center().rounded(7)
        .text_size(12).text_color(t.dim).hover(s => s.bg(t.hover).text_color(t.foreground))
        .on_click(() => run("space.new", { machine: m }))
        .when(collapsed, el => el.w(RAIL_CELL).rounded(6).justify_center().tooltip(`New space on ${m}`)
          .child(h_flex().size(18).rounded(5).border_1().border_color(t.dim).items_center().justify_center()
            .child(svg("mods/workspace-chrome/plus.svg").size(10))))
        .when(!collapsed, el => el.child(svg("mods/workspace-chrome/plus.svg").size(12)).child("New space there"));
      const cell = collapsed ? railCell : (el) => el;
      const shown = { node, lines: [{ depth: node.depth, height: MACHINE_ROW, draw: () => cell(head) }] };
      if (!collapsed && rebuilt) return { items: [shown], hidesChildren: true };
      // With tree lines the note sits right of the line down to the machine's rows.
      const note = () => v_flex().px(8).pb(6).gap(3).flex_none()
        .child(div().text_size(11).text_color(t.blocked).child("needs a login: run"))
        .child(h_flex().gap(5).items_center()
          .child(div().flex_1().min_w(0).truncate().tooltip(login).text_size(11).text_color(t.muted).child(login))
          .child(div().id(`machine-login-copy-${m}`).flex_none().px(5).py(2).rounded(4)
            .text_size(11).text_color(t.foreground).bg(t.raised).cursor_pointer().hover(s => s.bg(t.hover))
            .on_click((_e, cx) => { cx.stop_propagation(); cx.write_to_clipboard(login); this.copiedLogin = login; cx.notify(); })
            .child(this.copiedLogin === login ? "Copied" : "Copy")));
      const guidance = !collapsed && login
        ? [{ lines: [{ depth: node.depth + 1, indent: lines ? node.depth + 1 : node.depth, through: true, height: 0, draw: note }] }]
        : [];
      if (folded || !node.empty) return { items: [shown, ...guidance], hidesChildren: false };
      const start = { depth: node.depth + 1, height: 28, draw: () => (loading(m) ? loadingRow(m) : cell(empty)) };
      return { items: [shown, ...guidance, { lines: [start] }], hidesChildren: false };
    };

    // One item per direct child of the list: { node?, lines }.
    const items = [];
    // Open folders that hold sessions whose space is gone: those rows go last
    // among the folder's children, so they wait until the folder's rows are done.
    const waiting = [];
    const settle = (depth) => {
      while (waiting.length && waiting[waiting.length - 1].depth >= depth) {
        const folder = waiting.pop();
        for (const entry of folder.entries) items.push({ lines: sessionLines(entry, folder.depth + 1, 8, NODE_STUB) });
      }
    };
    let hiddenBelow = null; // depth of a rebuilt machine whose spaces aren't shown
    for (const node of nodes) {
      if (hiddenBelow !== null && node.depth > hiddenBelow) continue;
      hiddenBelow = null;
      settle(node.depth);
      if (node.kind === "folder") {
        const draw = () => this.folders.folderRow(node, t, collapsed, sums.get(node.key) ?? emptyCounts(), termSums.get(node.key) ?? 0);
        items.push({ node, lines: [{ depth: node.depth, height: FOLDER_ROW, draw }] });
        const kept = ses?.byFolder.get(node.key);
        if (kept?.length && !node.folded) waiting.push({ depth: node.depth, entries: kept });
      } else if (node.kind === "space") {
        if (groups[node.key].some((r) => r.w.active)) this.activeAt = items.length;
        items.push({ node, lines: spaceLines(node) });
      } else {
        const plan = machinePlan(node);
        items.push(...plan.items);
        if (plan.hidesChildren) hiddenBelow = node.depth;
      }
    }
    settle(0);
    // The sessions of no folder, under a heading of their own at the end; then
    // one note per machine that could not be asked.
    if (ses?.rest.length) {
      const folded = noFolderFolded();
      items.push({ lines: [{ depth: 0, height: NO_FOLDER_ROW, draw: () => this.sessions.noFolderRow(t, folded) }] });
      if (!folded) for (const entry of ses.rest) items.push({ lines: sessionLines(entry, 1, 8, NODE_STUB) });
    }
    for (const note of ses?.notes ?? []) items.push({ lines: [{ depth: 0, height: NOTE_ROW, draw: () => this.sessions.noteRow(note, t) }] });

    const marks = lines ? guidesOf(items.flatMap((item) => item.lines)) : [];
    let at = 0;
    return items.map(({ node, lines: planned }) => {
      const drawn = planned.map((line) => {
        const mark = marks[at++];
        const guide = mark?.length ? { marks: mark, middle: line.height / 2, stub: line.stub ?? NODE_STUB } : null;
        return this.folders.indent(line.draw(), line.indent ?? line.depth, collapsed, guide);
      });
      if (!node) return drawn.length === 1 ? drawn[0] : v_flex().flex_none().children(drawn);
      return this.folders.wrap(node.kind === "space" ? v_flex().children(drawn) : drawn[0], node, t, collapsed);
    });
  }

  // agent.next, agent.prev and agent.select go in this list's order. Only where
  // the layout asks for it (props `agentOrder`): beside an agents list, that
  // list's order is the one to follow.
  orderAgents(known, groups, state) {
    if (checking() || props()?.agentOrder !== true) return;
    setAgentOrder(spaceOrder(this.folders.tree, known)
      .flatMap((id) => groups[`space:${id}`] ?? [])
      .flatMap((r) => state.bySpace.get(r.w.id) ?? [])
      .map((a) => a.address));
  }

  // Only what's unusual, after the name: "herdr · spike ↑2 ↓1". The repo or
  // branch goes when the name already says it (a worktree is named after its branch),
  // and master/main go: nearly every space is on one. When the row is full, it
  // and the name both start from their text's width and give way in proportion.
  gitTail(g, tree, name, t) {
    const raw = g.branch ?? "detached";
    const fullName = name.toLowerCase();
    const emoji = EMOJI.exec(name)?.[0];
    const label = emoji ? name.slice(emoji.length).trim().toLowerCase() : fullName;
    const same = (a) => {
      const text = a.toLowerCase();
      return text === fullName || text === label;
    };
    const branch = same(raw) || raw === "master" || raw === "main" ? "" : raw;
    const repo = tree || same(g.name) ? "" : g.name;
    const where = [repo, branch].filter(Boolean).join(" · ");
    return h_flex()
      .flex_auto()
      .min_w(where ? SIDE_MIN : 0)
      .gap(5)
      .justify_end()
      .items_center()
      .text_size(11.5)
      .text_color(t.dim)
      .when(Boolean(where), (el) => el.child(div().min_w(0).truncate().child(where)))
      .when(g.ahead > 0, (el) => el.child(div().flex_none().text_color(t.ansi2).child(`↑${g.ahead}`)))
      .when(g.behind > 0, (el) => el.child(div().flex_none().text_color(t.ansi1).child(`↓${g.behind}`)));
  }

  // `away`: the terminals under a space whose rows are put away, else -1.
  row({ w, g, tree }, t, urgent, lines, away = -1) {
    const on = w.active;
    const stored = shared("space.colors")?.[w.id];
    const color = typeof stored === "string" && (isHex(stored) || t[stored]) ? stored : "ansi6";
    const fill = color.startsWith("#") ? color : (MARK[color] ?? t[color]);
    return v_flex()
      .relative()
      .id(`space-${w.id}`)
      .px(8)
      .h(rowHeight({ tree }))
      .flex_none()
      .justify_center()
      .rounded(8)
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => this.clickSpace(w, cx))
      .on_mouse_down("right", () => this.menu(w, g, Boolean(tree)))
      .child(
        h_flex()
          .gap(9)
          .items_center()
          // With tree lines a worktree is already a level in, like any child.
          .when(Boolean(tree) && !lines, el => el.pl(22))
          .when(Boolean(tree), el => el.child(svg("mods/workspace-chrome/branch.svg").size(13).flex_none().text_color(t.dim)))
          .when(!tree, el => el.child(h_flex().size(18).flex_none().rounded(5).bg(fill).items_center().justify_center().text_size(10.5).font_bold().text_color("#ffffff").child(spaceAvatar(w.name))))
          .child(div().flex_initial().min_w(SIDE_MIN).truncate().text_color(t.foreground).child(w.name))
          .child(g ? this.gitTail(g, tree, w.name, t) : div().flex_1())
          .when(away > 0, el => el.child(terminalsView(away, t)))
          .when(Boolean(urgent), el => el.child(markView(urgent, t)))
          .when(away >= 0, el => el.child(svg("mods/workspace-chrome/chevron-right.svg").size(11).flex_none().text_color(t.dim))),
      );
  }

  // The active space puts its rows away; one put away brings them back.
  clickSpace(w, cx) {
    const next = spaceClick(hiddenOf(shared(HIDDEN_KEY)), w.id, w.active, new Set(spaces().map((s) => s.id)));
    if (next.hidden) setShared(HIDDEN_KEY, next.hidden);
    if (next.select) run("space.select", { id: w.id });
    cx.notify();
  }

  // Where a row under a space starts its text. With tree lines its level does
  // it; without, a row under a split tab's header goes one step further in.
  belowPad(tree, lines, nested) {
    return lines ? AGENT_PAD : (tree ? 57 : 35) + (nested ? NESTED_PAD : 0);
  }

  // One agent under its space; a click goes to its pane.
  // `age`: how long its Claude Code session has run, when that is known.
  agentRow(a, { tree }, tab, now, t, lines, nested = false, age = "") {
    return h_flex()
      .id(`agent-${a.address}`)
      .h(AGENT_ROW)
      .flex_none()
      .pl(this.belowPad(tree, lines, nested))
      .pr(8)
      .gap(9)
      .items_center()
      .rounded(8)
      .text_size(12)
      .cursor_pointer()
      .when(a.focused, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("pane.focus", { pane: a.pane }))
      .child(div().flex_1().min_w(0).truncate().text_color(a.focused ? t.foreground : t.muted).child(agentLabel(a, tab)))
      .when(Boolean(age), (el) => el.child(this.sessions.ageView(age, t)))
      .child(markView(bucketOf(a.status, this.tracker.lastAt(a.address), now), t));
  }

  // A terminal that is no agent (a shell, a dev server, ssh): its icon and
  // label, and no state mark (it has none). A click goes to its pane.
  terminalRow({ pane, tab, nested }, { tree }, t, lines) {
    return h_flex()
      .id(`terminal-${pane.pane}`)
      .h(AGENT_ROW)
      .flex_none()
      .pl(this.belowPad(tree, lines, nested))
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(8)
      .text_size(12)
      .cursor_pointer()
      .when(pane.focused, (el) => el.bg(t.raised))
      .hover((s) => s.bg(t.hover))
      .on_click(() => run("pane.focus", { pane: pane.pane }))
      .child(svg("mods/workspace-chrome/terminal.svg").size(12).flex_none().text_color(t.dim))
      .child(div().flex_1().min_w(0).truncate().text_color(pane.focused ? t.foreground : t.dim).child(terminalLabel(pane, tab, nested)));
  }

  // A tab split into panes: its name and how many panes; its agents and
  // terminals hang under it. A click goes to its first pane, which also
  // switches the space and tab.
  splitRow({ tab, panes: count }, { tree }, allPanes, t, lines) {
    const first = allPanes.find((p) => p.tab === tab.id);
    return h_flex()
      .id(`split-${tab.id}`)
      .h(AGENT_ROW)
      .flex_none()
      .pl(this.belowPad(tree, lines, false))
      .pr(8)
      .gap(6)
      .items_center()
      .rounded(8)
      .text_size(12)
      .cursor_pointer()
      .hover((s) => s.bg(t.hover))
      .on_click(() => (first ? run("pane.focus", { pane: first.pane }) : run("tab.select", { id: tab.id })))
      .child(svg("mods/folders-status/split.svg").size(12).flex_none().text_color(t.accent ?? t.muted))
      .child(div().flex_initial().min_w(0).truncate().text_color(t.muted).child(tabLabel(tab)))
      .child(div().flex_none().px(5).rounded(4).bg(t.raised).text_size(10.5).text_color(t.dim).child(`${count} panes`))
      .child(div().flex_1());
  }

  compact({ w, i }, t, urgent) {
    return railCell(h_flex()
      .id(`space-${w.id}`)
      .relative()
      .w(RAIL_CELL)
      .h(RAIL_ROW)
      .rounded(6)
      .justify_center()
      .items_center()
      .when(w.active, (el) => el.bg(t.selected))
      .when(!w.active, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click(() => run("space.select", { id: w.id }))
      .child(div().text_color(w.active ? t.foreground : t.muted).child(String(i + 1)))
      .when(Boolean(urgent), (el) => el.child(div().absolute().right(1).child(markView(urgent, t)))));
  }

  // Each space gets a color once, and a closed one's is forgotten.
  colorSpaces(sp) {
    const palette = ["ansi6", "ansi3", "ansi4", "ansi5", "ansi2", "ansi1"];
    const ids = new Set(sp.map(p => p.id));
    const kept = Object.fromEntries(Object.entries(shared("space.colors") ?? {}).filter(([id]) => ids.has(id)));
    let changed = Object.keys(kept).length !== Object.keys(shared("space.colors") ?? {}).length;
    for (const p of sp) {
      if (kept[p.id] || p.name === "~") continue;
      const uses = c => Object.values(kept).filter(v => v === c).length;
      kept[p.id] = palette.reduce((best, c) => uses(c) < uses(best) ? c : best);
      changed = true;
    }
    if (changed) setShared("space.colors", kept);
  }

  render(cx) {
    if (this.overlay) return this.overlay.render();
    const t = theme();
    const collapsed = narrow();
    const sp = spaces();
    if (!checking()) this.colorSpaces(sp);
    const list = this.grouped(t, collapsed);
    // After the list: what is in view decides what the options read next.
    if (cx) this.sessions.kick(cx);
    const ai = !collapsed && usageOn();
    // Bring the active space into view when it, or its place in the list, changes; a row already in view stays put.
    const active = sp.find(p => p.active)?.id;
    if (active !== this.revealed || this.activeAt !== this.revealedAt) {
      this.revealed = active;
      this.revealedAt = this.activeAt;
      if (this.activeAt >= 0) this.scroll.scroll_to_item(this.activeAt);
    }
    return v_flex().size_full().min_h(0).bg(t.chrome).text_size(13)
      .child(h_flex().id("spaces-header").h(31).pl(16).pr(10).items_center().justify_between().text_size(11.5).text_color(t.dim)
        .when(!collapsed, el => el.on_mouse_down("right", () => openHeaderMenu()))
        .when(collapsed, el => el.pl(0).pr(0).justify_center())
        .when(!collapsed, el => el.child("Spaces"))
        // The rail has room for one button: the new space one, as Herdr's.
        .child(h_flex().items_center()
          .when(!collapsed, el => el.child(this.folders.newFolderButton(t)))
          .child(div().id("space-new").size(26).flex_none().flex().items_center().justify_center().rounded(6).hover(s => s.bg(t.hover).text_color(t.foreground))
            .on_click(() => run("space.new")).child(svg("mods/workspace-chrome/plus.svg").size(14)))))
      .child(v_flex().id("space-list").flex_1().min_h(0).px(collapsed ? 0 : 8).pb(14).overflow_y_scrollbar().mode("always").track_scroll(this.scroll)
        // A block above (another mod's) growing, or the window resizing, shrinks this list and can push the active space out.
        .on_size_change((_size, cx) => { if (this.activeAt >= 0) { this.scroll.scroll_to_item(this.activeAt); cx.notify(); } })
        .on_mouse_up("left", (_e, cx) => { this.folders.cancel(); cx.notify(); })
        // Rows only see the pointer over them, so leaving the list ends the drag.
        .on_hover((hovered, cx) => { if (!hovered) { this.folders.cancel(); cx.notify(); } })
        .children(list))
      .when(ai, el => el.child(this.sessions.aiBox(t, Date.now())));
  }
}
