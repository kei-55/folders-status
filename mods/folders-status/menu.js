// The items of the menus Folders opens, as data, so `node --test` covers them.
// Pure: no Herdr calls.
//
// From herdr-folders (https://github.com/chrisggraham/herdr-folders),
// Copyright (c) 2026 Chris Graham, MIT License (see LICENSE and NOTICE).
// The space items, their icons, the key hint and the arrow keys follow Herdr's
// "menu" mod v0.1.15 (https://github.com/herdrdev/herdr-app,
// defaults/mods/menu, Apache License 2.0; see LICENSE-APACHE and NOTICE).
// Changed from it: the items are objects, and a folder's items are added.
// Added for folders-status: "Move to folder…", the header's menu (tree lines,
// Claude Code sessions, AI usage), and the selection in the move dialog's list.
//
// An item: { id, label, command, action?, separated? }. `command` is a Herdr
// command, "worktree" (the worktree dialog, with `action`), or "folder.*" for
// the items folders.js runs itself. `separated` draws a line above it.

const ICONS = "mods/workspace-chrome";

const move = { id: "move-to-folder", label: "Move to folder…", command: "folder.move" };

// `git` is "main", "linked" or null: the space's checkout. `movable` is false
// for a worktree shown under its repository, which has no place of its own.
export function spaceMenuItems(git, movable = true) {
  return [
    { id: "space-rename", label: "Rename", command: "space.rename" },
    ...(movable ? [move] : []),
    ...(git
      ? [
          { id: "space-worktree-new", label: "New worktree", command: "worktree", action: "new" },
          { id: "space-worktree-open", label: "Open worktree", command: "worktree", action: "open" },
        ]
      : []),
    ...(git === "linked" ? [{ id: "space-worktree-remove", label: "Remove worktree", command: "worktree", action: "remove" }] : []),
    { id: "space-close", label: "Close", command: "space.close", separated: true },
  ];
}

// `kind` is "folder" or "machine": a machine is Herdr's, so it takes folders only.
export function folderMenuItems(kind) {
  return [
    { id: "folder-new-here", label: "New folder here", command: "folder.new" },
    ...(kind === "folder"
      ? [
          { id: "folder-edit", label: "Edit folder…", command: "folder.edit" },
          move,
          { id: "folder-delete", label: "Delete folder", command: "folder.delete", separated: true },
        ]
      : []),
  ];
}

// The menu of the sidebar's header: three things that are on or off.
// `sessions` and `usage` are off until someone turns them on.
export function headerMenuItems(lines, sessions = false, usage = false) {
  return [
    { id: "header-lines", label: "Show tree lines", command: "lines.toggle", checked: lines },
    { id: "header-sessions", label: "Claude Code sessions", command: "sessions.toggle", checked: sessions === true, separated: true },
    { id: "header-usage", label: "AI usage", command: "usage.toggle", checked: usage === true },
  ];
}

export function iconOf(command) {
  const name = command === "folder.new" ? "folder-plus"
    : command === "folder.edit" ? "square-pen"
    : command === "folder.delete" ? "x"
    : command === "folder.move" ? "folder"
    : command.endsWith(".close") ? "x"
    : command.endsWith(".rename") ? "square-pen"
    : command.endsWith(".new") ? "plus"
    : command === "worktree" ? "git-branch"
    : "terminal";
  return `${ICONS}/${name}.svg`;
}

// The global key bound to a command, for the hint on the right; `keys` is
// Herdr's keys(). "pane.split:right" binds pane.split with { direction: "right" }.
export function shortcutOf(keys, command, args) {
  const value = args && Object.values(args)[0];
  const bound = keys.find((k) => k.section === "global" && (k.action === command || k.action === `${command}:${value}`));
  return bound ? bound.keys : "";
}

// The item ↑ or ↓ moves to from `at`, wrapping; null for any other key.
export function stepSelection(at, length, key) {
  if (length === 0) return null;
  if (key === "down") return (at + 1) % length;
  if (key === "up") return (at + length - 1) % length;
  return null;
}

// As `stepSelection`, in a list where `current` entries cannot be chosen.
export function stepChoice(choices, at, key) {
  let next = stepSelection(at, choices.length, key);
  for (let tries = 1; next !== null && choices[next].current && tries < choices.length; tries++) {
    next = stepSelection(next, choices.length, key);
  }
  return next;
}
