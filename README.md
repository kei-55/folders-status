# folders-status

English | [日本語](README.ja.md)

A sidebar mod for the Herdr app. It puts your spaces into folders, nested to any depth, and shows on each folder how many agents under it are in each state.

It is Herdr's own Spaces sidebar with nested folders, tree lines and status counts added.

![folders-status: the two layouts](preview.png)

```
 Spaces
 projects                      ● 1  ⠋ 1  ○ 3  ❄ 1  ▼   <- sum of everything below
 ├─ web                             ● 1  ⠋ 1  ○ 1  ▼
 │ ├─ web-app                                       ●   <- most urgent state of the space
 │ │ ├╴fix login                                    ●   <- one row for each agent
 │ │ └╴docs                                         ○
 │ └─ api-server                                    ⠋
 │   └╴add endpoint                                 ⠋
 └─ tools                                 ○ 2  ❄ 1  ▶
 misc                                     ! 1  ○ 2  ▶   <- visible while closed
```

All names above are made up. The picture is a drawing of the sidebar, and the sketch is text; neither is a screenshot.

## What you get

- Folders inside folders, to any depth. Folders can have a color.
- Tree lines that show what is inside what. They can be turned off.
- Counts on every folder and machine header, added up from all levels below. They stay when the folder is closed.
- One mark at the right of each space: the most urgent state among its agents. For a repository's own space, this includes the worktree spaces shown under it.
- Under each space, one row for each of its agents, also when there is only one. Click a row to go to that agent.
- Under each space, also a row for each terminal that is not an agent (a shell, a dev server, ssh), with a terminal icon and no state mark. Click it to go to that terminal.
- A tab split into two or more panes gets a header row (the tab's name and "2 panes"); the agents and terminals of that tab sit under it.
- Folder rows and machine headers also show how many terminals are below them (terminal icon and number), added up like the agent counts.
- Click the space you are in to put its rows away (a ▶ and its terminal count stay on its row); click it again to bring them back. Clicking another space switches to it as before.
- In the narrow rail, each folder shows its tile and one mark.
- Optional, off until you turn it on: **Claude Code sessions**. A session that runs outside Herdr's terminals (a background session) gets a dim row where it was last shown, with an **Open** button; agent rows show how long their session has run; the row you are on shows a one-line summary. See [Claude Code sessions and AI usage](#claude-code-sessions-and-ai-usage).
- Optional, off until you turn it on: **AI usage**. A small box at the bottom of the sidebar shows how much of the Claude plan's limits and of the current session's context is left.

## Moving spaces and folders

### Drag and drop

Where you let go decides what happens. A line or a highlight shows it beforehand.

| Drop on | Result |
|---|---|
| The middle of a folder row | Into that folder, at the end |
| The top 7px of a folder row | Before that folder |
| The bottom 7px of a closed or empty folder row | After that folder |
| The upper half of a space (its worktree and agent rows included) | Before that space |
| The lower half of a space | After that space |

- A folder moves with everything in it. It cannot go into itself.
- Nothing moves to another machine: a remote space stays under its machine.
- Moving things here does not change the order of the spaces in Herdr itself.

### Move to folder…

Right-click a space or a folder and choose **Move to folder…**. A dialog lists **Top level**, every folder as a path (`projects / web`), and **New folder…**.

- Type to filter the list. `↑` and `↓` select, `Enter` moves, `Esc` closes. You can also click.
- The place it is in now is marked `(current)` and cannot be chosen.
- What you move goes to the end of the chosen folder.
- A folder is not offered itself or the folders inside it. Folders of another machine are not offered. For something on a remote machine, **Top level** means the top of that machine.
- **New folder…** asks for a name, makes the folder at the top level, and moves there.
- A worktree space shown under its repository moves with the repository's space, so it has no item of its own.

### Making a folder

- The folder button on the sidebar's header makes a folder at the top level (not in the narrow rail).
- Right-click a folder or a machine and choose **New folder here**.
- **New folder…** in the Move to folder dialog.

### Tree lines

Right-click the sidebar's header and choose **Show tree lines** to turn the lines off or on. Without them, rows are only indented. The narrow rail never has lines.

## Claude Code sessions and AI usage

Both are options in the menu you get by right-clicking the sidebar's header ("Spaces"). Both are **off** at first, and each has a check mark while it is on. While an option is off, nothing of it runs and nothing is read.

```
 projects                          ● 1  ⠋ 2  >_ 2  ▼
 ├─ web-app                                        ●
 │ ├╴fix login                              12m    ●   <- how long the session has run
 │ │ Login form now keeps the email after a wrong…     <- summary of the row you are on
 │ ├╴>_ npm run dev
 │ └╴◌ refactor auth  [Open]                25m    ⠋   <- a session Herdr does not show
 └─ api-server                                     ⠋
 ◌ No folder                                       ▼
 └─ ◌ nightly-check                          2h    ○
 ─────────────────────────────────────────────────────
 AI · % left                              Claude Code
 5h       ████████████░░░░   78%   2h10m
 Week     ████████░░░░░░░░   52%      3d
 Context  ██████████░░░░░░   61%    120k
```

### Claude Code sessions

- The list comes from `claude agents --json`, asked every 5 seconds on each machine that has a space, while the window is visible.
- **A session Herdr does not show** (a background session, or one in a terminal outside Herdr) gets a dim row with a dotted ring. Its state mark is at the right: `!` needs you or failed, the spinner while working, `○` otherwise.
- **Where the dim row goes:** under the space it was last shown in, after that space's agents and terminals. If that space was in a folder and is gone, or has left the folder, at the end of that folder. Otherwise (never shown in Herdr, or its space is gone and was in no folder, or the folder is gone) under **No folder** at the bottom of the tree (click it to close or open it).
- **Open:** click a dim row to select it, then **Open**. A new space starts in the session's folder and attaches to it (`claude attach <id>`); when a folder is remembered for the session, the new space is put into it. Only background sessions can be opened; a session in a terminal outside Herdr has a tooltip instead.
- **How long:** agent rows and dim rows show how long the session has run (`12m`, `3h`, `2d`), left of the mark.
- **Summary:** under the agent you are on, and under a selected dim row, one dim line with the session's own summary (background sessions only; nothing is shown when there is none).
- Dim rows are not counted in the numbers on folders and machines. They are not shown under a space whose rows are put away, and not in the narrow rail.

### AI usage

- A box fixed at the bottom of the sidebar: **5h**, **Week**, a per-model week when your plan has one, and, while **Claude Code sessions** is on too, **Context**: a bar, the percent left, and the time until the reset (for Context, the tokens left).
- The plan numbers are the ones Claude Code itself last saved (in `~/.claude.json`), read once a minute. Claude Code refreshes them only now and then: a number older than 15 minutes is dim and says how old it is (`10h ago`).
- **Context** is for the session you are on. The row is there only while **Claude Code sessions** is on, and it needs a small script in Claude Code's status line: [docs/STATUSLINE.ja.md](docs/STATUSLINE.ja.md) (Japanese; the script is `tools/statusline-bridge.mjs`). Without the script the row says `needs statusline setup`.
- If you already set up the bridge for the session-panel mod, nothing has to change: the same files are read.
- Not shown in the narrow rail. Other agents (Codex and so on) have no usage rows.

### What these two options read

Only while the option is on, and only on the machine Claude Code runs on:

| Option | What | Used for |
|---|---|---|
| Claude Code sessions | runs `claude agents --json` | the list of sessions |
| Claude Code sessions | `~/.claude/sessions/<pid>.json`, the `parkedJobId` field | which terminal has which background session |
| Claude Code sessions | `~/.claude/jobs/<id>/state.json`, the `detail` field | the one-line summary |
| AI usage | `~/.claude.json`, the cached plan usage only | 5h / Week |
| AI usage (with sessions on) | `~/.claude/session-panel/<session id>.json`, written by the bridge | Context |

No conversation text and no credentials file is read. Nothing is sent anywhere. These files of Claude Code are not documented interfaces: if their shape changes, a row says `unavailable` or a dim row is missing, and the rest of the sidebar goes on working.

## Status marks

From most urgent to least urgent:

| Mark | State | Meaning |
|---|---|---|
| `!` | blocked | An agent is waiting for you. |
| `●` | done | An agent finished while you were not looking. |
| spinner (`⠋` in the sketch) | working | An agent is working. |
| `○` | idle | An agent is waiting for its next task. |
| `❄` | idle for 24h+ | Idle, with no change for 24 hours or more. |

Counts that are zero are not shown.

How the 24 hours are counted:

- The mod keeps track of the time of each agent's last state change. For an agent it sees for the first time, it starts from the time Herdr's core last heard from that agent, when the core gives one; otherwise the count starts then, and right after installing you may see no `❄` for a day.
- Looking at a finished agent (done becomes idle) does not count as activity.

## Install

The app's folder is `~/.config/herdr-app` (or `$HERDR_APP_HOME` if that is set), according to the guide that ships with the app (`AGENTS.md` in that folder). On Windows this is `%USERPROFILE%\.config\herdr-app` (checked on a Windows machine). Use the folder your Herdr app really uses: it is the one that contains `AGENTS.md`, `layouts`, `mods` and `keys.json`.

1. Copy the folder `mods/folders-status` into the app folder's `mods/`.
2. Copy `layouts/folders-status.json` and `layouts/folders-status-agents.json` into the app folder's `layouts/`.
3. Press `Ctrl+Shift+L` until the sidebar shows the folder tree.

Do not overwrite anything. Your `layouts/main.json` and `keys.json` stay as they are. If a file or folder with one of these names already exists, stop and check what it is.

You can check the mod with the `herdr-app` command (it works on Windows too; if a terminal says the command is not found, that terminal's PATH does not include the app):

```sh
herdr-app check ~/.config/herdr-app/mods/folders-status
```

Japanese step-by-step instructions for Windows: [docs/INSTALL.ja.md](docs/INSTALL.ja.md).

## The two layouts

| Layout | Left sidebar | Agent shortcuts (`agent.next`, `agent.prev`, `agent.select`) |
|---|---|---|
| `folders-status` | The folder tree only, full height | Follow the order of the folder tree |
| `folders-status-agents` | The folder tree above Herdr's Agents list | Follow the Agents list |

Both are copies of Herdr's `main` layout with only the sidebar changed. Later changes that Herdr makes to `main` do not reach these copies.

On macOS, Herdr's narrow rail is unfolded by a button in the Agents list. In the `folders-status` layout that list is not there: use `folders-status-agents`, or drag the edge of the sidebar.

## Going back

- `Ctrl+Shift+L` switches layouts. Press it until you are back on your usual one. Nothing else changes.
- `ctrl-alt-shift-escape` is Herdr's emergency exit back to the default `main` layout. **Use it only if the window is unusable.** It also sets your `keys.json` aside, together with the layout that is showing (both are renamed to `*.reset-<time>`). To get your keys back, rename that file to `keys.json` again.

To uninstall: switch to another layout first, then delete `mods/folders-status` and the two layout files you added.

## Where data is stored

| What | Where |
|---|---|
| Folder tree (folders, order, colors, open or closed) | Herdr shared state, key `folders-status` (and `folders-status.pending`) |
| Time of each agent's last state change | Shared state, key `folders-status.track` (shared by both layouts) |
| A machine reconnection in progress (after pressing Connect) | Shared state, key `folders-status.reconnecting` |
| Whether tree lines are shown | Shared state, key `folders-status.lines` (shown when not set) |
| Which spaces have their rows put away | Shared state, key `folders-status.hidden` |
| Whether Claude Code sessions / AI usage are on | Shared state, keys `folders-status.sessions`, `folders-status.usage` (off when not set) |
| The space each session was last shown in, and that space's folder | Shared state, key `folders-status.places` (at most 500; forgotten when the session ends) |
| Whether "No folder" is closed | Shared state, key `folders-status.nofolder` |

Records of agents that have been gone for 30 days are removed.

If you used [herdr-folders](https://github.com/chrisggraham/herdr-folders): on first run, when there is no `folders-status` tree yet, the `herdr-folders` tree is copied. The original is not removed.

## What it runs

Like Herdr's own Spaces sidebar, which it is built on, the mod runs programs:

- `git`, read-only commands, to show each space's repository and branch state (on the machine the space is on).
- `hc machine ...`, to list your machines, and to reconnect one when you press Connect.

The folder and status features added here need no programs and no network requests.

With **Claude Code sessions** turned on, it also runs `claude agents --json` (and `printenv HOME` once per machine, to find the home folder) and reads the files listed [above](#what-these-two-options-read). With **AI usage** turned on, it reads `~/.claude.json`. Neither makes a network request.

## Status of this project

The mod is built on the Spaces mod of Herdr app 0.1.18. It has been tried on Windows. It has not been tried on macOS or Linux. The two Claude Code options come from the session-panel mod, which was tried with the app on Windows and Claude Code on a Linux machine.

## Credits and license

New code in this project is under the MIT License ([LICENSE](LICENSE)). Parts that come from Herdr are under the Apache License 2.0 ([LICENSE-APACHE](LICENSE-APACHE)). [NOTICE](NOTICE) says which file is under which.

- [Herdr](https://github.com/herdrdev/herdr-app): the Spaces mod, and parts of the menu and Agents mods (Apache-2.0).
- [chrisggraham/herdr-folders](https://github.com/chrisggraham/herdr-folders): the nested folder tree, its menus and tests (MIT, Copyright (c) 2026 Chris Graham).
- [session-panel](https://github.com/kei-55/session-panel): the Claude Code sessions, the AI usage box and the status line bridge (MIT, by the same author).
- Ideas only, no code copied: [jankeesvw/herdr-space-folders](https://github.com/jankeesvw/herdr-space-folders), [RofieSagara/herdr-space-folders](https://github.com/RofieSagara/herdr-space-folders), [llehouerou/herdr-space-groups](https://github.com/llehouerou/herdr-space-groups).

This is not an official Herdr project.
