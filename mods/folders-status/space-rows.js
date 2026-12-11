// What hangs under a space: its agents, its other terminals, and a header for
// each tab split into more than one pane. Pure logic with no Herdr calls, so
// `node --test` covers it.

// After this many rows of unknown place, an agent with no pane (a sub-agent)
// goes to the end of its tab.
const NO_PANE = Number.MAX_SAFE_INTEGER;

// The rows under one space, top to bottom, in tab order and, in a tab, in
// pane order.
//   tabs:   the space's tabs (spaces()[].tabs), in order
//   panes:  panes(), every pane of every tab
//   agents: agents() of this space
//   agentAddresses: every agent's address, any space (optional): a pane
//           showing one of them is never a terminal row
// Each row is one of
//   { kind: "split", tab, panes }          a tab with two or more panes
//   { kind: "agent", agent, tab, nested }
//   { kind: "terminal", pane, tab, nested } a terminal pane that is no agent
// `nested`: the row sits under its tab's split header.
export function spaceEntries(tabs, panes, agents, agentAddresses) {
  const rows = [];
  const agentAt = new Set([...(agents ?? []).map((a) => a.address), ...(agentAddresses ?? [])]);
  const placed = new Set();
  for (const tab of tabs ?? []) {
    const own = (panes ?? []).filter((p) => p.tab === tab.id);
    const order = new Map(own.map((p, i) => [p.pane, i]));
    const items = [];
    for (const agent of agents ?? []) {
      if (agent.tab !== tab.id) continue;
      placed.add(agent.address);
      items.push({ at: order.get(agent.pane) ?? NO_PANE, row: { kind: "agent", agent } });
    }
    for (const pane of own) {
      if (!pane.terminal || agentAt.has(pane.terminal) || pane.status != null) continue;
      items.push({ at: order.get(pane.pane), row: { kind: "terminal", pane } });
    }
    items.sort((a, b) => a.at - b.at);
    const count = Math.max(Number(tab.panes) || 0, own.length);
    const nested = count >= 2;
    if (nested) rows.push({ kind: "split", tab, panes: count });
    for (const { row } of items) rows.push({ ...row, tab, nested });
  }
  // An agent of a tab the space doesn't list (it shouldn't happen): still shown.
  for (const agent of agents ?? []) {
    if (!placed.has(agent.address)) rows.push({ kind: "agent", agent, tab: null, nested: false });
  }
  return rows;
}

export function terminalCount(rows) {
  return (rows ?? []).filter((row) => row.kind === "terminal").length;
}

// A title that is only a folder ("C:\work\web-app", "/srv/api", "~/x"):
// its last part says enough.
const PATH = /^(?:[A-Za-z]:[\\/]|[\\/]|~(?:[\\/]|$))/;
function shortTitle(title) {
  if (!PATH.test(title)) return title;
  const parts = title.split(/[\\/]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : title;
}

// What a terminal's row says: its pane's name when someone gave one; its tab's
// name when the tab is named and holds only this pane; else the terminal's
// title (a folder shortened to its last part); else the program's name.
export function terminalLabel(pane, tab, nested) {
  if (pane?.name) return pane.name;
  if (!nested && tab?.named && tab.name) return tab.name;
  const title = (pane?.title ?? "").trim();
  if (title) return shortTitle(title);
  return pane?.program?.name || "terminal";
}

// What a split tab's header says: its name, or "Tab 2" when nobody named it.
export function tabLabel(tab) {
  if (tab?.named && tab.name) return tab.name;
  return `Tab ${tab?.index ?? "?"}`;
}

// The spaces whose rows below are put away, as stored: a list of space ids.
// Anything else stored reads as none.
export function hiddenOf(stored) {
  return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === "string") : []);
}

// A click on a space's row: a space put away comes out (and is selected), the
// active space goes away, any other space is selected as before. `hidden` is
// what to store next (ids of spaces gone dropped), or null when it stays.
export function spaceClick(hidden, id, active, known) {
  const keep = (set) => [...set].filter((h) => !known || known.has(h));
  if (hidden.has(id)) return { hidden: keep(hidden).filter((h) => h !== id), select: !active };
  if (active) return { hidden: [...keep(hidden), id], select: false };
  return { hidden: null, select: true };
}
