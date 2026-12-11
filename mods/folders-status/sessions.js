// Two options of the header's menu, both off until turned on there:
//   "Claude Code sessions"  the sessions of `claude agents --json`. One Herdr
//       does not show gets a dim row (a click selects it, "Open" attaches it
//       in a new space); agent rows show how long their session has run; the
//       row in view and the selected row show a one-line summary.
//   "AI usage"  a small box at the bottom of the sidebar: what is left of the
//       plan's limits and, with the sessions option on too, of the context
//       window of the session in view.
// While an option is off nothing of it runs: no program is started and no
// file is read. Nothing is sent anywhere.
//
// This file holds what is polled and remembered, and draws those rows; main.js
// puts them in the tree. Where a session was last shown is kept in shared
// state (`folders-status.places`), written from the timer and after a poll,
// never from render.
//
// Adapted from main.js of session-panel (https://github.com/kei-55/session-panel,
// commit d0bd049, MIT License; see LICENSE and NOTICE): the polling, the
// "AI" box and the Open button come from there; the panel's own lists, header
// and tree drawing were left out, and the rows use this mod's marks.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { spaces, terminals, panes, focused, shared, setShared, run, window, layout, checking } from "herdr";
import {
  FOLDERS_KEY, PENDING_KEY, machinesToAsk, buildEntries, panelHidden, currentEntry, ageText, tokensText, percentOf,
  levelOf, safeId, readPlaces, trackPlaces, prunePlaces, pendingFor, NO_FOLDER,
} from "./sessions-model.js";
import { collect, readDetail } from "./sessions-source.js";
import { collectUsageFrom, readBridge } from "./usage-source.js";
import { usageRows, untilText } from "./usage.js";
import { markView } from "./status-view.js";
import { optionOn, bucketOfState, placeSessions, sessionsByTerminal, notesOf, agoText, usageOrder } from "./session-rows.js";

export const SESSIONS_KEY = "folders-status.sessions"; // shared: true while "Claude Code sessions" is on
export const USAGE_KEY = "folders-status.usage"; // shared: true while "AI usage" is on
const PLACES_KEY = "folders-status.places"; // shared: the folder each session was last shown under
const NO_FOLDER_KEY = "folders-status.nofolder"; // shared: true while "No folder" is closed

export const POLL_MS = 5000;
const STUCK_MS = 60000; // a poll that has not come back by then no longer blocks the next
const OPENING_MS = 20000; // how long a row says "Opening…" after Open
const KEEP_FAILS = 2; // failed polls in a row that keep a machine's last good list
const USAGE_MS = 60000; // how often the plan's usage is read
const CONTEXT_MS = 10000; // how often the context and the summaries are read
const STALE_MS = 15 * 60000; // a usage number older than this is shown as old

const MOD = "folders-status"; // this mod's name in a layout's blocks
const ICON = "mods/folders-status/session.svg";
export const SESSION_ROW = 24;
export const DETAIL_ROW = 18;
export const NO_FOLDER_ROW = 28;
export const NOTE_ROW = 22;

const on = (key) => {
  try { return optionOn(shared(key)); } catch { return false; }
};
export const sessionsOn = () => on(SESSIONS_KEY);
export const usageOn = () => on(USAGE_KEY);
export const noFolderFolded = () => on(NO_FOLDER_KEY);

// Nobody can see the sidebar: the window is not presented, or the layout hides
// the block.
function outOfSight() {
  try {
    if (window()?.visible === false) return true;
    return panelHidden(layout(), MOD);
  } catch { return false; }
}

function storedPlaces() {
  try { return readPlaces(JSON.stringify(shared(PLACES_KEY) ?? null)); } catch { return new Map(); }
}

export class Sessions {
  constructor() {
    this.homes = new Map(); // machine -> home folder
    this.places = storedPlaces(); // session -> the folder and space it was last shown in
    this.dirty = false; // `places` changed since it was last written
    this.paused = false;
    this.clearSessions();
    this.clearUsage();
  }

  // What "Claude Code sessions" holds, as before the first poll.
  clearSessions() {
    this.snapshot = null; // null until the first poll comes back
    this.stamp = "";
    this.asked = false; // the first poll was started
    this.fails = new Map(); // machine -> failed polls in a row
    this.busySince = 0;
    this.selected = null; // key of the selected dim row
    this.opening = new Map(); // key -> when Open was pressed
    this.seen = new Map(); // a session in a new space outside every folder -> since when
    this.minute = 0; // the minute the ages were drawn in
    this.details = new Map(); // session key -> its one-line summary
    this.watch = { current: null, wanted: [] }; // what the last render had in view
    this.context = undefined; // undefined until read, then what the bridge wrote, or null
    this.contextKey = null;
    this.contextStamp = "";
    this.sideAt = 0;
    this.sideFor = "";
  }

  // What "AI usage" holds. `usage`: undefined until read, then what usage.js
  // made of the cache, or null.
  clearUsage() {
    this.usage = undefined;
    this.usageStamp = "";
    this.usageAt = 0;
    this.usageFor = ""; // the machines the last read was for
  }

  // ---- polling ----

  // Every POLL_MS, from the view's timer (never under `herdr-app check`).
  tick(cx) {
    const sessions = sessionsOn(), usage = usageOn();
    if (!sessions && (this.snapshot !== null || this.asked)) this.clearSessions();
    if (!usage && (this.usage !== undefined || this.usageAt)) this.clearUsage();
    if (!sessions && !usage) return;
    if (outOfSight()) {
      this.paused = true; // render starts it again
      return;
    }
    this.paused = false;
    if (sessions) this.refresh(cx);
    this.side(cx);
    this.flush();
    if (!sessions) return;
    // The ages move on; a newly opened space's minute, or "Opening…", may be over.
    if (Math.floor(Date.now() / 60000) !== this.minute || this.seen.size > 0 || this.opening.size > 0) cx.notify();
  }

  // From render: starts at once what an option just turned on needs, and what
  // a pause held back; then the reads for what is in view now.
  kick(cx) {
    try {
      if (checking()) return;
      const sessions = sessionsOn(), usage = usageOn();
      if ((!sessions && !usage) || outOfSight()) return;
      if (sessions && (this.paused || !this.asked)) this.refresh(cx);
      this.paused = false;
      this.side(cx);
    } catch { /* the timer tries again */ }
  }

  // One poll at a time: a tick that finds the last one still out is skipped.
  refresh(cx) {
    const now = Date.now();
    if (this.busySince && now - this.busySince < STUCK_MS) return;
    this.asked = true;
    this.busySince = now;
    let machines, current;
    try {
      machines = machinesToAsk(spaces());
      current = terminals();
    } catch {
      this.busySince = 0;
      return;
    }
    cx.spawn(async (cx) => {
      let changed = false;
      try {
        const snapshot = await collect(machines, current, this.homes);
        if (!sessionsOn()) return; // turned off meanwhile
        changed = this.take(snapshot);
        this.flush();
      } catch { /* the last list stays */ }
      if (this.busySince === now) this.busySince = 0;
      if (changed) cx.notify();
    });
  }

  // Keeps a new snapshot; true when the list has to be drawn again. A machine
  // that fails once or twice keeps its last good list, so one slow answer does
  // not empty it.
  take(snapshot) {
    // The sessions a machine no longer lists are forgotten (never after a failed poll).
    try { this.keep(prunePlaces(this.places, snapshot)); } catch { /* the places stay */ }
    const before = new Map((this.snapshot ?? []).map((part) => [part.machine, part]));
    const next = snapshot.map((part) => {
      if (!part.error) {
        this.fails.delete(part.machine);
        return part;
      }
      const count = (this.fails.get(part.machine) ?? 0) + 1;
      this.fails.set(part.machine, count);
      const last = before.get(part.machine);
      return last && !last.error && count <= KEEP_FAILS ? last : part;
    });
    const stamp = JSON.stringify(next);
    if (this.snapshot && stamp === this.stamp) return false;
    this.snapshot = next;
    this.stamp = stamp;
    return true;
  }

  // The machines to try for the plan's usage: the one of the session in view,
  // else one that listed sessions; without a list, the active space's first.
  usageMachines() {
    let all = [], active = null;
    try {
      const sp = spaces();
      all = machinesToAsk(sp);
      active = sp.find((s) => s.active)?.machine ?? null;
    } catch { /* this computer alone */ }
    if (this.snapshot !== null) {
      const answered = this.snapshot.filter((part) => !part.error);
      const current = this.watch.current;
      const first = current && answered.some((part) => part.machine === current.machine) ? current.machine
        : (answered.find((part) => part.sessions.length > 0) ?? answered[0])?.machine;
      if (first !== undefined) return [first];
    }
    return usageOrder(active, all.length ? all : [null]);
  }

  // The slower reads: the plan's usage once a minute; the context of the
  // session in view and the summaries every ten seconds, and at once when
  // what is in view changes. Only called while the sidebar is in sight.
  side(cx) {
    const now = Date.now();
    const usage = usageOn();
    if (usage) {
      const order = this.usageMachines();
      const key = JSON.stringify(order);
      if (now - this.usageAt >= USAGE_MS || this.usageFor !== key) {
        this.usageAt = now;
        this.usageFor = key;
        cx.spawn(async (cx) => {
          let cached = null;
          try { cached = (await collectUsageFrom(order, this.homes))?.cached ?? null; } catch { /* reads as unavailable */ }
          if (this.usageFor !== key || !usageOn()) return;
          const stamp = JSON.stringify(cached);
          if (this.usage !== undefined && stamp === this.usageStamp) return;
          this.usage = cached;
          this.usageStamp = stamp;
          cx.notify();
        });
      }
    }
    if (!sessionsOn() || this.snapshot === null) return;
    const { current, wanted } = this.watch;
    const key = `${usage ? "u" : ""}\n${current?.key ?? ""}\n${wanted.map((entry) => entry.key).join("\n")}`;
    if (now - this.sideAt < CONTEXT_MS && key === this.sideFor) return;
    this.sideAt = now;
    this.sideFor = key;
    if (current?.key !== this.contextKey) {
      this.contextKey = current?.key ?? null;
      this.context = undefined;
      this.contextStamp = "";
    }
    // The context belongs to the "AI" box: not read while that is off.
    if (current && usage) {
      cx.spawn(async (cx) => {
        let value = null;
        try { value = await readBridge(current.machine, this.homes, current.sessionId); } catch { /* reads as not set up */ }
        if (this.contextKey !== current.key) return;
        const stamp = JSON.stringify(value);
        if (this.context !== undefined && stamp === this.contextStamp) return;
        this.context = value;
        this.contextStamp = stamp;
        cx.notify();
      });
    }
    for (const entry of wanted) {
      cx.spawn(async (cx) => {
        let text = "";
        try { text = await readDetail(entry.machine, this.homes, entry.id); } catch { /* no summary */ }
        if ((this.details.get(entry.key) ?? "") === text) return;
        this.details.set(entry.key, text);
        cx.notify();
      });
    }
  }

  // Takes what trackPlaces or prunePlaces made; written later, by flush.
  keep(result) {
    if (!result.changed) return;
    this.places = result.places;
    this.dirty = true;
  }

  // Writes the places when they changed. Never called from render: writing
  // shared state draws every mod again.
  flush() {
    if (!this.dirty) return;
    this.dirty = false;
    try { setShared(PLACES_KEY, Object.fromEntries(this.places)); } catch { /* remembered until the mod restarts */ }
  }

  // ---- what one render shows ----

  // The sessions as this render needs them, or null while the option is off
  // (or when they cannot be worked out: the tree is drawn without them).
  //   agentList  agents(), as the caller read it
  // Result: { now, loaded, bySpace, byFolder, rest (see placeSessions),
  //           byTerminal, current, notes }.
  frame(agentList, now) {
    if (!sessionsOn()) return null;
    try {
      const loaded = this.snapshot !== null;
      const sp = spaces();
      const entries = loaded ? buildEntries(this.snapshot, terminals(), panes(), sp) : [];
      const stored = shared(FOLDERS_KEY);
      let held = new Map();
      if (loaded) {
        const tracked = trackPlaces(entries, stored, this.places, this.seen, now);
        this.seen = tracked.seen;
        held = tracked.held;
        this.keep(tracked);
      }
      this.minute = Math.floor(now / 60000);
      for (const [key, at] of this.opening) if (now - at >= OPENING_MS) this.opening.delete(key);
      const addresses = new Set((agentList ?? []).map((a) => a.address));
      const placed = placeSessions(entries, held, stored, new Set(sp.map((s) => s.id)), addresses);
      const loose = [...placed.rest, ...[...placed.bySpace.values()].flat(), ...[...placed.byFolder.values()].flat()];
      if (this.selected && !loose.some((e) => e.key === this.selected && !e.shown)) this.selected = null;
      const at = focused();
      const current = currentEntry(entries, at?.terminal ?? at?.shown ?? null);
      // What the slower reads are for: the session in view and the selected row.
      const picked = this.selected ? loose.find((e) => e.key === this.selected) ?? null : null;
      const wanted = [current, picked].filter((e, i, all) => e && e.kind === "background" && safeId(e.id) && all.indexOf(e) === i);
      for (const key of this.details.keys()) if (!wanted.some((e) => e.key === key)) this.details.delete(key);
      this.watch = { current, wanted };
      return { now, loaded, ...placed, byTerminal: sessionsByTerminal(entries), current, notes: loaded ? notesOf(this.snapshot) : [] };
    } catch {
      return null;
    }
  }

  // How long the session in that terminal has run ("12m"); "" when unknown.
  ageOf(frame, address) {
    return ageText(frame?.byTerminal.get(address)?.startedAt, frame?.now);
  }

  // The summary to draw under a session's row: only for the row in view and
  // the selected one, and only once it was read. "" for none.
  detailOf(entry) {
    if (!entry || !this.watch.wanted.some((e) => e.key === entry.key)) return "";
    return this.details.get(entry.key) ?? "";
  }

  // The same for an agent's row: the session Herdr has in front.
  detailAt(frame, address) {
    const current = frame?.current;
    return current && current.terminal === address ? this.detailOf(current) : "";
  }

  // ---- actions ----

  go(entry) {
    if (entry.space) run("space.select", { id: entry.space });
    if (entry.tab) {
      run("tab.select", { id: entry.tab });
      run("pane.focus", { terminal: entry.terminal });
    } else {
      // In Herdr, but in no pane (sent to the background): look at it over the tab.
      run("terminal.peek", { terminal: entry.terminal });
    }
  }

  open(entry, cx) {
    const args = { argv: ["claude", "attach", entry.id], machine: entry.machine ?? "" };
    if (entry.cwd) args.folder = entry.cwd;
    // The new space belongs in the folder the session was last shown under:
    // the next new space of that machine is filed there (Folders.adoptNew).
    let pending = null;
    try {
      pending = pendingFor(entry, this.places, shared(FOLDERS_KEY), shared(PENDING_KEY), spaces().map((s) => s.id), Date.now());
      if (pending) setShared(PENDING_KEY, pending);
    } catch { pending = null; /* opened all the same, outside the folder */ }
    try {
      run("space.new", args);
    } catch (e) {
      if (pending) try { setShared(PENDING_KEY, null); } catch { /* it runs out by itself */ }
      throw e;
    }
    this.opening.set(entry.key, Date.now());
    this.selected = null;
    // The new terminal shows up in the next polls; ask a little sooner than the timer would.
    cx.timer.after(1500, (cx) => this.refresh(cx));
    cx.notify();
  }

  // ---- rows ----

  ageView(age, t) {
    return div().flex_none().text_size(10.5).text_color(t.dim).child(age);
  }

  // A session without a row of Herdr's: dim, with a dotted ring. A click
  // selects one that can be opened and shows "Open".
  // `pad`: where its content starts.
  sessionRow(entry, frame, t, pad) {
    const now = frame.now;
    const loose = !entry.shown;
    const selected = loose && this.selected === entry.key;
    const opening = loose && now - (this.opening.get(entry.key) ?? 0) < OPENING_MS;
    const button = selected && entry.openable && !opening;
    const clickable = entry.shown || entry.openable;
    const age = ageText(entry.startedAt, now);
    return h_flex().id(`session-${entry.key}`).h(SESSION_ROW).flex_none().pl(pad).pr(8).gap(6).items_center().rounded(8).text_size(12)
      .when(selected, (el) => el.bg(t.selected))
      .when(clickable, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
      .when(!clickable, (el) => el.tooltip("Running in a terminal outside Herdr"))
      .on_click((_e, cx) => {
        try {
          if (entry.shown) {
            this.selected = null;
            this.go(entry);
          } else if (entry.openable) {
            this.selected = selected ? null : entry.key;
          }
        } catch { /* a command Herdr refused changes nothing here */ }
        cx.notify();
      })
      .child(svg(ICON).size(12).flex_none().text_color(t.dim))
      .child(div().flex_initial().min_w(0).truncate().text_color(t.dim).child(entry.name))
      .when(button, (el) => el.child(
        div().id(`session-open-${entry.key}`).flex_none().px(8).h(17).rounded(5).flex().items_center()
          .bg(t.solid).text_color(t.solid_foreground).text_size(10.5).font_bold().cursor_pointer()
          .on_click((_e, cx) => {
            cx.stop_propagation();
            try { this.open(entry, cx); } catch { cx.notify(); }
          })
          .child("Open")))
      .child(div().flex_1().min_w(0))
      .when(opening, (el) => el.child(div().flex_none().text_size(10.5).text_color(t.dim).child("Opening…")))
      .when(!opening && Boolean(age), (el) => el.child(this.ageView(age, t)))
      .child(markView(bucketOfState(entry.state), t));
  }

  // The one-line summary under a row.
  detailRow(key, text, t, pad) {
    return div().id(`session-detail-${key}`).h(DETAIL_ROW).flex_none().pl(pad).pr(8).truncate().text_size(11.5).text_color(t.dim).child(text);
  }

  // The heading over the sessions that have no folder; a click opens and closes it.
  noFolderRow(t, folded) {
    return h_flex().id("nofolder").h(NO_FOLDER_ROW).flex_none().px(8).gap(9).items_center().rounded(8)
      .cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        try { setShared(NO_FOLDER_KEY, !folded); } catch { /* stays as it is */ }
        cx.notify();
      })
      .child(h_flex().size(18).flex_none().rounded(5).items_center().justify_center().bg(t.raised)
        .child(svg(ICON).size(12).text_color(t.dim)))
      .child(div().flex_1().min_w(0).truncate().font_medium().text_color(t.muted).child(NO_FOLDER))
      .child(svg(`mods/workspace-chrome/chevron-${folded ? "right" : "down"}.svg`).size(11).flex_none().text_color(t.dim));
  }

  noteRow(note, t) {
    return div().id(`session-${note.key}`).h(NOTE_ROW).flex_none().px(8).flex().items_center().truncate().text_size(11).text_color(t.dim).child(note.text);
  }

  // ---- the "AI" box ----

  // One line: a label, a bar of what is left, the percent, and a short text.
  // `old`: the number is from an earlier fetch; the bar and the percent go dim
  // and `end` (how old it is) takes the warning color.
  meter(t, id, label, left, end, tip, old = false) {
    const level = levelOf(left);
    const color = old ? t.dim : (level === "ok" ? t.ansi2 : level === "mid" ? t.ansi3 : t.ansi1) ?? t.accent;
    return h_flex().id(id).h(19).flex_none().gap(6).items_center().text_size(11)
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .child(div().w(56).flex_none().truncate().text_color(t.dim).child(label))
      .child(h_flex().flex_1().min_w(0).h(5).rounded(3).overflow_hidden().bg(t.border)
        .when(left > 0, (el) => el.child(div().h(5).flex_basis(0).flex_grow(left).bg(color)))
        .when(left < 100, (el) => el.child(div().h(5).flex_basis(0).flex_grow(100 - left))))
      .child(div().w(30).flex_none().text_color(old ? t.dim : t.foreground).flex().justify_end().child(`${left}%`))
      .child(div().w(42).flex_none().text_size(10).text_color(old ? t.ansi3 ?? t.dim : t.dim).flex().justify_end().child(end));
  }

  plain(t, id, label, text) {
    return h_flex().id(id).h(19).flex_none().gap(6).items_center().text_size(11)
      .child(div().w(56).flex_none().truncate().text_color(t.dim).child(label))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child(text));
  }

  usageLines(t, now) {
    if (this.usage === undefined) return [this.plain(t, "ai-wait", "5h", "…")];
    let rows = [];
    // The status line reports on every reply, the cache only now and then: the newer wins.
    try { rows = usageRows(this.usage, this.context ?? null); } catch { rows = []; }
    if (rows.length === 0) return [this.plain(t, "ai-five_hour", "5h", "unavailable"), this.plain(t, "ai-week", "Week", "unavailable")];
    return rows.slice(0, 6).map((row, at) => {
      const label = typeof row?.label === "string" && row.label ? row.label : row?.key === "five_hour" ? "5h" : "Week";
      const left = percentOf(row?.leftPercent);
      if (left === null) return this.plain(t, `ai-${at}`, label, "unavailable");
      let until = "";
      try { until = untilText(row.resetsAt, now) ?? ""; } catch { /* no reset time */ }
      // Claude Code refreshes its cached usage only now and then: say so when the number is old.
      const age = Number.isFinite(row?.at) && !row.reset ? now - row.at : 0;
      if (age > STALE_MS) {
        const ago = `${agoText(age)} ago`;
        return this.meter(t, `ai-${at}`, label, left, ago,
          `${label}: ${left}% left as of ${ago}, when Claude Code last fetched it. It may be lower now.`, true);
      }
      return this.meter(t, `ai-${at}`, label, left, String(until), `${label}: ${left}% left${until ? `, resets in ${until}` : ""}`);
    });
  }

  contextLine(t) {
    const current = this.watch.current;
    if (!current) return this.plain(t, "ai-context", "Context", "no session in view");
    if (this.context === undefined || this.contextKey !== current.key) return this.plain(t, "ai-context", "Context", "…");
    if (this.context === null) return div().id("ai-context").h(19).flex_none().flex().items_center().truncate().text_size(11).text_color(t.dim)
      .tooltip("Add the statusline bridge to Claude Code's settings (see the README)")
      .child("Context: needs statusline setup");
    const left = percentOf(this.context.leftPercent);
    if (left === null) return this.plain(t, "ai-context", "Context", "unavailable");
    const model = typeof this.context.model === "string" ? this.context.model : "";
    return this.meter(t, "ai-context", "Context", left, tokensText(this.context.leftTokens),
      `${current.name}${model ? ` · ${model}` : ""}: ${left}% of the context left`);
  }

  // Fixed at the bottom of the sidebar while "AI usage" is on. Never throws.
  aiBox(t, now) {
    const box = v_flex().id("ai-usage").flex_none().px(16).pt(7).pb(8).border_t(1).border_color(t.border);
    const head = h_flex().h(16).flex_none().mb(3).items_center().text_size(10.5).text_color(t.dim)
      .child(div().flex_1().font_medium().child("AI · % left"))
      .child(div().flex_none().child("Claude Code"));
    try {
      // The context is of the session in view: without the session list, no such row.
      const lines = sessionsOn() ? [...this.usageLines(t, now), this.contextLine(t)] : this.usageLines(t, now);
      return box.child(head).children(lines);
    } catch {
      return v_flex().id("ai-usage").flex_none().px(16).py(7).border_t(1).border_color(t.border)
        .child(div().text_size(11).text_color(t.dim).child("AI usage could not be drawn"));
    }
  }
}
