# folders-status

The Spaces sidebar, with spaces sorted into folders that nest to any depth. Each folder and machine header shows, at its right, how many agents below it are blocked, done, working, idle, or idle for a day or more, added up through every level and kept while the folder is closed. Under each space, every agent and every other terminal has a row of its own, a tab split into panes gets a header over its rows, and thin tree lines join them to the space; folders also count the terminals below them. A second layout puts Herdr's Agents list under the folders.

![folders-status](preview.png)

## What you see

- **Sidebar, top to bottom:** the header row "Spaces" with a new-folder button and a new-space button; then per machine a header row (26px), then the tree; Herdr's own footer below.
- **Folder row (28px):** a 22px tile (the folder's color, default the theme accent) with a folder icon or a chosen icon, the name, then at the right the counts and a chevron (down when open, right when closed).
- **Space row (30px):** Herdr's space tile and name as in the shipped Spaces mod (branch, ahead/behind), and at the far right one mark: the most urgent state of its agents. A repository's own space includes the worktree spaces shown under it.
- **Agent row (24px):** under its space, indented 21px, the tab's name if it was named, else the agent's title, else the program name; one mark at the right. Shown also when the space has only one agent.
- **Terminal row (24px):** a terminal pane that is no agent (a pane of `panes()` whose terminal is not in `agents()`): `mods/workspace-chrome/terminal.svg` (12px, `t.dim`), then the pane's name if renamed, else its tab's name if the tab is named and not split, else the terminal's title (a title that is only a folder path shows its last part), else the program name. No state mark.
- **Split header (24px):** for a tab with two or more panes (`tab.panes`): `split.svg` (12px, `t.accent`), the tab's name or "Tab N", and a small "N panes" tag. That tab's agent and terminal rows sit one level under it, in pane order; a sub-agent without a pane comes last in its tab.
- **Terminal counts:** on folder rows and machine headers, after the state counts: the terminal icon (11px, `t.dim`) and the number of terminal rows below, summed like the agents (a space with its worktrees, every level, kept while closed). Not shown for zero.
- **Indent:** 14px per level. **Tree lines:** 1.5px in `theme().dim`, drawn with borders: `│` for a level that continues, `├` for a row with siblings after it, `└` (rounded 4px corner) for the last one. They join folders, spaces, worktree spaces, split headers, and agent and terminal rows.
- **Counts:** for each state with at least one agent, its mark and the number, in this order: `!` blocked (a small tile in `t.blocked`), `●` done (filled dot, `t.done`), the spinner (`mods/workspace-chrome/spinner.svg`, `t.working`), `○` idle (a ring, `t.idle`), `❄` idle for 24 hours or more (`snowflake.svg`, `t.dim`). Zero counts are not shown.
- **Narrow rail** (sidebar under 160px): each folder is its tile and one mark, the most urgent state. No agent, terminal or split rows, no terminal counts, no lines.
- **Layout `folders-status`:** the sidebar's spaces block is this mod, full height; the Agents block is gone. **Layout `folders-status-agents`:** this mod above Herdr's Agents list, 1:1.

## How it behaves

- **States:** an agent is in one bucket: blocked, done, working, idle; idle becomes "idle 24h+" when its state has not changed for 24 hours. A done agent that someone looked at (done → idle) is not counted as a change. A folder's counts are the sum of every space under it, at any depth; a machine header sums the machine.
- **Clicks:** a folder row opens or closes it. A space row selects the space; a click on the active space puts its rows away (agent, terminal and split rows), and a click on a space put away brings them back (selecting it if it is not active). A space put away shows its terminal count and `chevron-right.svg` (11px, `t.dim`) at its right; the ids are kept in shared state `folders-status.hidden` (a list). An agent row runs `pane.focus` with that agent's pane, which also switches the space and tab. A terminal row does the same with its pane; a split header with the first pane of its tab.
- **Drag and drop:** dropping on the middle of a folder row puts the item into it, at the end; the top 7px of a folder row puts it before; the bottom 7px of a closed or empty folder puts it after. On a space row, the upper half puts it before, the lower half after. A folder moves with its contents, never into itself; nothing moves to another machine. Herdr's own space order is not changed.
- **Right-click a space:** the color swatches, then Rename, **Move to folder…**, New worktree and Open worktree (in a git checkout), Remove worktree (in a linked worktree), Close. **Right-click a folder:** New folder here, Edit folder… (name, color, icon), **Move to folder…**, Delete folder. **Right-click a machine header:** New folder here.
- **Move to folder…** opens a dialog: Top level, every folder as a path (`projects / web`), New folder…; typing filters, `↑` `↓` select, `Enter` moves, `Esc` closes; the current place is marked `(current)`; folders of another machine and the folder's own subtree are not offered; the item goes to the end of the chosen folder. A worktree space shown under its repository has no Move item: it moves with the repository's space.
- **Header:** the folder button makes a folder at the top level. Right-click it for **Show tree lines** (a check item, on by default).
- **Agent shortcuts:** in `folders-status` the mod calls `setAgentOrder` in tree order (block prop `"agentOrder": true`), so `agent.next` / `agent.prev` follow the tree. In `folders-status-agents` the Agents list keeps that job.

## Built from

- A clone of the shipped `spaces` mod 0.1.18 (`mod.json`: `"place": "none"`, `cloned_from`), with the nested-folder tree of chrisggraham/herdr-folders (`tree.js` pure tree logic, `folders.js` rows/drag/dialogs, `menu.js` menu items). New: `status.js` (pure: buckets, time tracking, sums; `sumTree` for any per-space value), `status-view.js` (marks, counts, terminal counts), `space-rows.js` (pure: the rows under a space, terminal and tab labels, the click that puts a space's rows away), `snowflake.svg`, `split.svg`.
- Layouts: copies of the shipped `main` layout; block `spaces` → `{"mod": "folders-status", "props": {"agentOrder": true}}` with the `agents` block removed (`folders-status`), or only the mod swapped (`folders-status-agents`).
- `herdr` calls: `spaces` (with `tabs[].panes`), `panes`, `agents`, `terminals` (`created_ms`, `status_ms`), `machines`, `run` (`pane.focus`, `space.*`), `openOverlay`, `shared` / `setShared`, `theme`, `checking`, `setAgentOrder`, `props`, `layout`, `exec`, `hc`.
- Programs: `git` read-only (`rev-parse`, `symbolic-ref`, `rev-list --count`) on the space's machine, as the Spaces mod does; `hc machine ls --json` every 15s, and `hc` to reconnect a machine on Connect. No network requests.
- Timers (never in `checking()`): 250ms new-space check, 5s time tracking, 15s machines, 10min repaint for the 24h switch.
- Shared state: `folders-status` (tree: `{version, folders: {id: {name, icon, color, folded}}, machines: {name: {folded}}, children: {"root" | "folder:<id>" | "machine:<name>": ["folder:<id>" | "space:<id>" | "machine:<name>", …]}}`), `folders-status.pending`, `folders-status.track` (per agent `{s, at, born, seen}`), `folders-status.reconnecting`, `folders-status.lines`. On first run, an existing `herdr-folders` tree is copied (not removed).

## Watch out

- Count from `agents()`, not `spaces()[].status`: a space's status is already collapsed to its most urgent one.
- Never write shared state from `render`; the tracker updates on the 5s timer only. `setShared` re-renders every mod.
- First sight of an agent: take `status_ms` from `terminals()` (capped at now) as the last change, else now; then a fresh install shows `❄` at once where it is due.
- Compare `created_ms` to notice a reused address; prune records gone for 30 days.
- Guard against cycles and duplicates when summing the tree (a visited set): one space is counted once.
- Remote space ids are `machine/id`; keep moves within one machine.
- The spinner rotates with `.spin(900)`, not a timer.
- Tested on Windows; macOS and Linux not tried. On macOS the rail is unfolded by a button in the Agents list, which `folders-status` does not have.

## Done when

- `herdr-app check mods/folders-status` passes, and `herdr-app status` lists no errors with either layout shown.
- Nested folders three levels deep sum correctly: a parent's counts equal the sum of its children, closed or open.
- An idle agent whose terminal reports a `status_ms` older than 24h shows `❄` right after install.
- Each space shows one row per agent, with lines from the space down to the last agent; clicking an agent row switches to its space and tab.
- Clicking the active space hides its rows and shows ▶; clicking it again shows them; clicking another space only switches.
- A shell opened in a space shows a terminal row and adds 1 to every folder above it; splitting its tab shows a "2 panes" header with both panes under it; closing the shell removes the row and the count.
- Move to folder… moves a space into a nested folder with the keyboard alone, and drag and drop follows the drop zones above.
- Turning off Show tree lines leaves only the indent; the narrow rail shows tiles and one mark.
- `node --test test/*.test.js` passes.
