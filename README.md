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

Records of agents that have been gone for 30 days are removed.

If you used [herdr-folders](https://github.com/chrisggraham/herdr-folders): on first run, when there is no `folders-status` tree yet, the `herdr-folders` tree is copied. The original is not removed.

## What it runs

Like Herdr's own Spaces sidebar, which it is built on, the mod runs programs:

- `git`, read-only commands, to show each space's repository and branch state (on the machine the space is on).
- `hc machine ...`, to list your machines, and to reconnect one when you press Connect.

The folder and status features added here need no programs and no network requests.

## Status of this project

The mod is built on the Spaces mod of Herdr app 0.1.18. It has been tried on Windows. It has not been tried on macOS or Linux.

## Credits and license

New code in this project is under the MIT License ([LICENSE](LICENSE)). Parts that come from Herdr are under the Apache License 2.0 ([LICENSE-APACHE](LICENSE-APACHE)). [NOTICE](NOTICE) says which file is under which.

- [Herdr](https://github.com/herdrdev/herdr-app): the Spaces mod, and parts of the menu and Agents mods (Apache-2.0).
- [chrisggraham/herdr-folders](https://github.com/chrisggraham/herdr-folders): the nested folder tree, its menus and tests (MIT, Copyright (c) 2026 Chris Graham).
- Ideas only, no code copied: [jankeesvw/herdr-space-folders](https://github.com/jankeesvw/herdr-space-folders), [RofieSagara/herdr-space-folders](https://github.com/RofieSagara/herdr-space-folders), [llehouerou/herdr-space-groups](https://github.com/llehouerou/herdr-space-groups).

This is not an official Herdr project.
