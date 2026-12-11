// Everything folder-shaped that touches Herdr: the saved tree, the folder rows,
// dragging, and the popups and dialog the sidebar opens as overlays of itself.
// The rules for where things may go live in tree.js.
//
// From herdr-folders (https://github.com/chrisggraham/herdr-folders),
// Copyright (c) 2026 Chris Graham, MIT License (see LICENSE and NOTICE).
// The popup row drawing and key handling (ItemsPopup) are adapted from Herdr's
// "menu" mod v0.1.15 (https://github.com/herdrdev/herdr-app, defaults/mods/menu,
// Apache License 2.0; see LICENSE-APACHE and NOTICE). Changed from it: the
// items are objects, and a folder's items are added.
// Changed for folders-status: its own store keys (taking over herdr-folders'
// tree once), stored values are checked when read, status counts on folder
// rows, drop positions follow the zoom and a row's real height, tree lines in
// front of the rows, the header's menu (with the two options of sessions.js),
// and the "Move to folder…" dialog.

import { div, svg } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle } from "gpui-base";
import { run, spaces, machines, openOverlay, closeOverlay, theme, shared, setShared, keys, settings } from "herdr";
import {
  ROOT, DEFAULT_ICON, NEW_FOLDER_NAME, emptyTree, kindOf, nameOf, machineAt, isFolded, canMove, move, slotNear,
  newSpaceSlot, insertFolder, deleteFolder, updateFolder, setFolded, settle, rowsOf, isHex,
  normalizeTree, normalizePending, adoptedTree, topFor, moveTargets,
} from "./tree.js";
import { spaceMenuItems, folderMenuItems, headerMenuItems, iconOf, shortcutOf, stepSelection, stepChoice } from "./menu.js";
import { totalOf, urgentOf } from "./status.js";
import { markView, countsView, terminalsView } from "./status-view.js";
import { optionOn } from "./session-rows.js";

const MOD = "folders-status";
const STORE_KEY = "folders-status";
const PENDING_KEY = "folders-status.pending";
const OLD_STORE_KEY = "herdr-folders";
const LINES_KEY = "folders-status.lines";
const SESSIONS_KEY = "folders-status.sessions"; // as sessions.js
const USAGE_KEY = "folders-status.usage";
const PENDING_SPACE_MS = 60000;
const FOLDER_ROW = 28;
const RAIL_CELL = 32; // as main.js: one cell of the narrow sidebar
const INDENT = 14;
const EDGE = 7; // px at a folder row's top or bottom that drop beside it, not into it
const SPACE_ROW = 30;
const SWATCHES_PER_ROW = 8;
// Tree lines. A level's vertical line sits under the middle of the tile of the
// row it hangs from (8 px row padding + half of 18); its elbow ends where a
// child row's tile starts.
const LINE = 1.5; // drawn in theme().dim: input was too faint on dark themes
const LINE_X = 16;
export const NODE_STUB = INDENT + 8 - LINE_X;
const CHOICE_ROW = 30;
const CHOICES_SHOWN = 9;

// Theme names show these muted values on a folder's tile.
const THEME_COLORS = { ansi6: "#399a8f", ansi3: "#c67e57", ansi4: "#5d84cc", ansi5: "#8377cf", ansi2: "#4e9c6b", ansi1: "#bd6790" };

// "No color" shows the theme's dim grey with a cross, so it differs from the greys.
const NO_COLOR = null;

// 32 presets: 8 hues (red, orange, yellow, green, teal, blue, violet, pink)
// in three rows (vibrant, a little muted, more muted), then No color and 7
// greys, light to dark, none so light that the white icon vanishes.
const PRESETS = [
  "#e13e33", "#f86f25", "#eaa918", "#2bbf62", "#0dc6b1", "#2b75fe", "#664ff7", "#e4408e",
  "#ca524a", "#dc7741", "#ce9e34", "#3eac67", "#26ad9e", "#477de2", "#7665e1", "#ce568f",
  "#b8625c", "#c67e57", "#b8964a", "#4e9c6b", "#399a8f", "#5d84cc", "#8377cf", "#bd6790",
  NO_COLOR, "#a6a6a6", "#969696", "#858585", "#757575", "#656565", "#545454", "#444444",
];

const ICONS = ["folder", "layers", "archive", "files", "file-text", "server", "monitor", "terminal", "git-branch", "settings", "pin", "clock"];
const iconPath = (name) => `mods/workspace-chrome/${name}.svg`;

// ---- the saved tree ----

function loadTree() {
  return normalizeTree(shared(STORE_KEY));
}

function saveTree(tree) {
  setShared(STORE_KEY, tree);
}

// The first start after herdr-folders: its tree is copied, and stays there.
export function adoptOldStore() {
  const tree = adoptedTree(shared(STORE_KEY), shared(OLD_STORE_KEY));
  if (tree) saveTree(tree);
}

function fillOf(color, t) {
  if (!color) return t.dim;
  if (color.startsWith("#")) return color;
  return THEME_COLORS[color] ?? t[color] ?? t.dim;
}

// Tree lines are on until the header's menu turns them off.
export const linesOn = () => shared(LINES_KEY) !== false;

const folderId = () => `f${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

// A new folder in `ref`, with its dialog open to name it.
function newFolderIn(ref) {
  const id = folderId();
  saveTree(insertFolder(loadTree(), ref, id, NEW_FOLDER_NAME));
  openEditFolder(id);
}

// ---- opening the overlays ----

function openFolderMenu(key) {
  openOverlay({ mod: MOD, kind: "popup", width: 236, height: 330, props: { folderMenu: key } });
}

// `git` is "main", "linked" or null, for the worktree items. `nested`: a
// worktree shown under its repository, which cannot be moved by itself.
export function openSpaceMenu(id, git, nested = false) {
  openOverlay({ mod: MOD, kind: "popup", width: 236, height: 370, props: { spaceMenu: id, git, nested } });
}

export function openHeaderMenu() {
  openOverlay({ mod: MOD, kind: "popup", width: 220, height: 118, props: { headerMenu: true } });
}

function openMove(key) {
  openOverlay({ mod: MOD, kind: "dialog", width: 420, props: { moveTo: key } });
}

function openEditFolder(id) {
  openOverlay({ mod: MOD, kind: "dialog", width: 460, props: { edit: id } });
}

// The view for a copy of the sidebar opened as an overlay, or null for the sidebar itself.
export function overlayFor(props, cx) {
  const p = props ?? {};
  if (p.folderMenu) return new FolderMenu(p.folderMenu, p.overlay, cx);
  if (p.spaceMenu) return new SpaceMenu(p.spaceMenu, p.git, p.nested, p.overlay, cx);
  if (p.headerMenu) return new HeaderMenu(p.overlay, cx);
  if (p.moveTo) return new MoveDialog(p.moveTo, p.overlay, cx);
  if (p.edit) return new EditFolderDialog(p.edit, p.overlay);
  return null;
}

// ---- the sidebar's side: rows, dragging, new spaces ----

export class Folders {
  constructor() {
    this.tree = emptyTree();
    this.known = { spaces: [], machines: [] };
    this.dragged = null; // the key under the pointer since the press
    this.drop = null; // { ref, index, over, side } where a release would put it
  }

  // The draw list for what exists now (see rowsOf). Keeps the settled tree for
  // the folder rows, the counts and for aiming a drag.
  nodes(known) {
    this.known = known;
    this.tree = settle(loadTree(), known);
    return rowsOf(this.tree, known);
  }

  foldedMachines() {
    const machines = loadTree().machines;
    return new Set(Object.keys(machines).filter((name) => machines[name].folded));
  }

  toggleFold(key) {
    const tree = loadTree();
    saveTree(setFolded(tree, key, !isFolded(tree, key)));
  }

  unfoldMachine(name) {
    saveTree(setFolded(loadTree(), `machine:${name}`, false));
  }

  newFolderButton(t) {
    return div().id("folder-new").size(26).flex_none().flex().items_center().justify_center().rounded(6)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .tooltip("New folder")
      .on_click(() => newFolderIn(ROOT))
      .child(svg("mods/workspace-chrome/folder-plus.svg").size(14));
  }

  // ---- new spaces in a folder ----

  // Unfolds the folder so the new space shows. `run` names no id back, so the
  // first space that appears on the folder's machine goes in the folder (see adoptNew).
  newSpaceIn(key) {
    const tree = setFolded(loadTree(), key, false);
    saveTree(tree);
    const machine = machineAt(tree, key);
    const before = spaces().map((s) => s.id);
    const pending = { ref: key, machine, before, until: Date.now() + PENDING_SPACE_MS };
    setShared(PENDING_KEY, pending);
    run("space.new", { machine: machine ?? "" });
  }

  // Called often with the spaces that exist: files the one waiting for a folder.
  adoptNew(current) {
    const stored = shared(PENDING_KEY);
    if (stored === null || stored === undefined) return;
    const pending = normalizePending(stored);
    if (!pending || Date.now() > pending.until) {
      setShared(PENDING_KEY, null);
      return;
    }
    const fresh = current.find((s) => !pending.before.includes(s.id) && (s.machine ?? null) === pending.machine);
    if (!fresh) return;
    setShared(PENDING_KEY, null);
    const tree = loadTree();
    saveTree(move(tree, `space:${fresh.id}`, pending.ref, newSpaceSlot(tree, pending.ref)));
  }

  // ---- rows ----

  // `content` moved `depth` levels in; the narrow sidebar has no indent.
  // `guide`, when tree lines are drawn: { marks, middle, stub }, with `marks`
  // from guidesOf, `middle` the height of the elbow and `stub` its length.
  indent(content, depth, collapsed, guide) {
    const box = v_flex().pl(collapsed ? 0 : depth * INDENT).child(content);
    if (!guide) return box;
    return box.relative().flex_none().children(treeLines(guide, theme()));
  }

  // `counts`: the agents under this folder, folded or not; `terminals`: how
  // many other terminals are under it.
  folderRow(node, t, collapsed, counts, terminals = 0) {
    const id = nameOf(node.key);
    const folder = this.tree.folders[id];
    const tile = h_flex().size(18).flex_none().rounded(5).items_center().justify_center().bg(fillOf(folder.color, t))
      // 12 in 18 leaves 3 px on each side; 11 left 3.5 and the icon sat half a pixel off.
      .child(svg(folder.icon ?? DEFAULT_ICON).size(12).text_color("#ffffff"));
    const row = h_flex().id(`folder-${id}`).h(FOLDER_ROW).flex_none().px(collapsed ? 2 : 8).gap(9).items_center().rounded(8)
      .text_color(t.foreground).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click((_e, cx) => {
        this.toggleFold(node.key);
        cx.notify();
      });
    const urgent = urgentOf(counts);
    // The rail: the tile in a cell with the most urgent mark, named by its tooltip.
    if (collapsed) {
      return h_flex().flex_none().justify_center().child(row.relative().w(RAIL_CELL).px(0).rounded(6).justify_center()
        .tooltip(node.folded ? `${folder.name} (folded)` : folder.name).child(tile)
        .when(Boolean(urgent), (el) => el.child(div().absolute().right(0).top(0).child(markView(urgent, t)))));
    }
    return row
      .child(tile)
      .child(div().flex_1().min_w(0).truncate().font_medium().child(folder.name))
      .when(totalOf(counts) > 0, (el) => el.child(countsView(counts, t)))
      .when(terminals > 0, (el) => el.child(terminalsView(terminals, t)))
      // A drawn plus in a square: the text "+" took the row's line box and was cut at the top.
      .child(h_flex().id(`folder-add-${id}`).size(18).flex_none().items_center().justify_center().rounded(4).text_color(t.dim)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip("New space in this folder")
        .on_click((_e, cx) => {
          cx.stop_propagation();
          this.newSpaceIn(node.key);
        }).child(svg("mods/workspace-chrome/plus.svg").size(12)))
      .child(svg(`mods/workspace-chrome/chevron-${node.folded ? "right" : "down"}.svg`).size(11).flex_none().text_color(t.dim));
  }

  // Makes a row of any kind (already indented) draggable, a drop target, and
  // (for a folder or machine) right-clickable.
  wrap(content, node, t, collapsed) {
    const aimed = this.drop?.over === node.key ? this.drop : null;
    const left = collapsed ? 0 : node.depth * INDENT;
    return v_flex().relative().id(`node-${node.key}`).flex_none()
      .when(aimed?.side === "into", (el) => el.bg(t.selected).rounded(8))
      .when(this.dragged === node.key && this.drop !== null, (el) => el.opacity(0.5))
      .when(aimed?.side === "before", (el) => el.child(this.dropLine(t, left).top(0)))
      .when(aimed?.side === "after", (el) => el.child(this.dropLine(t, left).bottom(0)))
      .on_mouse_down("left", () => this.press(node.key))
      .on_mouse_move((e, cx) => this.hover(node, e, cx))
      .on_mouse_up("left", (_e, cx) => this.release(cx))
      .when(node.kind !== "space", (el) => el.on_mouse_down("right", () => openFolderMenu(node.key)))
      .child(content);
  }

  dropLine(t, left) {
    return div().absolute().left(left).right(0).h(2).bg(t.accent);
  }

  // ---- dragging ----

  press(key) {
    this.dragged = key;
    this.drop = null;
  }

  hover(node, event, cx) {
    if (!this.dragged || node.key === this.dragged) {
      this.aim(null, cx);
      return;
    }
    // Event positions are window px; row heights are px at zoom 1.
    const y = (event.local_position?.y ?? 0) / (Number(settings()?.zoom) || 1);
    this.aim(this.dropAt(node, y), cx);
  }

  aim(drop, cx) {
    const same = this.drop?.over === drop?.over && this.drop?.side === drop?.side;
    if (same) return;
    this.drop = drop;
    cx.notify();
  }

  // Where a release over `node` at `y` px down would put the dragged key; null when that is not allowed.
  dropAt(node, y) {
    const tree = this.tree;
    const side = this.sideOf(node, y);
    const ref = side === "into" ? node.key : node.parent;
    if (!canMove(tree, this.dragged, ref)) return null;
    const index = side === "into" ? (tree.children[ref] ?? []).length : slotNear(tree, ref, this.dragged, node.key, side);
    return { ref, index, over: node.key, side };
  }

  // A folder or machine takes a drop in its middle; a space splits in halves
  // (`node.height`: with its worktrees and agent rows).
  sideOf(node, y) {
    if (node.kind === "space") return y < (node.height ?? SPACE_ROW) / 2 ? "before" : "after";
    if (y < EDGE) return "before";
    const roomAfter = node.folded || node.empty;
    return roomAfter && y > FOLDER_ROW - EDGE ? "after" : "into";
  }

  release(cx) {
    const { dragged, drop } = this;
    this.cancel();
    if (dragged && drop) saveTree(move(settle(loadTree(), this.known), dragged, drop.ref, drop.index));
    cx.notify();
  }

  cancel() {
    this.dragged = null;
    this.drop = null;
  }
}

// ---- tree lines ----

// The lines are borders of elements placed over the row. A line that goes on
// runs from the row's very top to its very bottom, and the list has no gap
// between rows, so one row's piece meets the next.
function treeLines({ marks, middle, stub }, t) {
  const at = (level) => div().absolute().left(level * INDENT + LINE_X).border_color(t.dim ?? t.input);
  return marks.flatMap((mark, level) => {
    if (mark === " ") return [];
    // The last child: down to the middle, then across, with a round corner.
    if (mark === "└") return [at(level).top(0).h(middle + LINE / 2).w(stub).border_l(LINE).border_b(LINE).rounded_bl(4)];
    const down = at(level).top(0).bottom(0).w(LINE).border_l(LINE);
    return mark === "├" ? [down, at(level).top(middle - LINE / 2).h(LINE).w(stub).border_b(LINE)] : [down];
  });
}

// ---- shared pieces of the overlays ----

function separator(t) {
  return div().mx(7).my(4).h(1).bg(t.border);
}

// Color dots in rows; `current` has a ring and `pick(color, cx)` runs on a click.
function swatches(t, key, colors, current, pick) {
  const swatch = (color) => div().id(`${key}-color-${color ?? "default"}`).size(20).flex_none().rounded(10).cursor_pointer()
    .flex().items_center().justify_center().text_size(12).text_color(t.popover).child(color === NO_COLOR ? "×" : "")
    .bg(fillOf(color, t)).border_2().border_color(color === current ? t.foreground : t.popover)
    .hover((s) => s.border_color(t.muted))
    .on_click((_e, cx) => pick(color, cx));
  const lines = [];
  for (let at = 0; at < colors.length; at += SWATCHES_PER_ROW) lines.push(colors.slice(at, at + SWATCHES_PER_ROW));
  return v_flex().px(8).pt(6).pb(8).gap(6).children(
    lines.map((line, n) => h_flex().id(`${key}-colors-${n}`).gap(6).items_center().children(line.map(swatch))),
  );
}

// A popup of color swatches over a list of items (menu.js), drawn and driven
// as Herdr's own menu: icons, key hints, ↑/↓ to move, Enter to run, Esc to close.
class ItemsPopup {
  constructor(overlay, cx) {
    this.overlay = overlay;
    this.at = 0;
    this.handle = cx.focus_handle();
    this.handle.focus();
  }

  choose(item) {
    closeOverlay(this.overlay);
    this.run(item);
  }

  frame(t, id, items, top) {
    const bound = keys();
    return v_flex().id(id).track_focus(this.handle).w_full().min_h(0).p(5).gap(1).bg(t.popover).text_color(t.foreground).text_size(12.8)
      .on_key_down((e, cx) => {
        const next = stepSelection(this.at, items.length, e.key);
        if (next !== null) this.at = next;
        else if (e.key === "enter") this.choose(items[this.at]);
        else if (e.key === "escape") closeOverlay(this.overlay);
        else return;
        cx.notify();
      })
      .when(Boolean(top), (el) => el.child(top))
      .children(items.map((item, i) => v_flex()
        .when(Boolean(item.separated), (el) => el.child(separator(t)))
        .child(h_flex().id(item.id).h(31).px(8).gap(9).rounded(7).items_center().justify_between().cursor_pointer()
          .text_color(t.foreground)
          .when(i === this.at, (el) => el.bg(t.selected))
          .hover((s) => s.bg(t.hover))
          .on_click(() => this.choose(item))
          // An item that is on or off shows a check or its room.
          .child(item.checked === undefined ? svg(iconOf(item.command)).size(14).flex_none().text_color(t.muted)
            : item.checked ? svg("mods/workspace-chrome/check.svg").size(14).flex_none().text_color(t.foreground)
            : div().size(14).flex_none())
          .child(div().flex_1().child(item.label))
          .child(div().text_size(11).text_color(t.dim).child(shortcutOf(bound, item.command, item.args))))));
  }
}

// ---- overlay: a folder's or machine's menu ----

class FolderMenu extends ItemsPopup {
  constructor(key, overlay, cx) {
    super(overlay, cx);
    this.key = key;
  }

  run(item) {
    const id = nameOf(this.key);
    if (item.command === "folder.new") newFolderIn(this.key);
    else if (item.command === "folder.edit") openEditFolder(id);
    else if (item.command === "folder.move") openMove(this.key);
    else if (item.command === "folder.delete") saveTree(deleteFolder(loadTree(), id));
  }

  render() {
    const t = theme();
    const tree = loadTree();
    const id = nameOf(this.key);
    const isFolder = kindOf(this.key) === "folder";
    const paint = (color) => {
      saveTree(updateFolder(loadTree(), id, { color }));
      closeOverlay(this.overlay);
    };
    const colors = isFolder ? swatches(t, "folder", PRESETS, tree.folders[id]?.color ?? null, paint) : null;
    return this.frame(t, "folder-menu", folderMenuItems(kindOf(this.key)), colors);
  }
}

// ---- overlay: a space's menu ----

// Herdr's own space menu has no colors, so this one adds the swatches to its items.
// The sidebar gives a missing color a new one, so "No color" is stored as "dim".
class SpaceMenu extends ItemsPopup {
  constructor(id, git, nested, overlay, cx) {
    super(overlay, cx);
    this.id = id;
    this.git = git;
    this.nested = nested === true;
  }

  run(item) {
    const id = this.id;
    if (item.command === "folder.move") openMove(`space:${id}`);
    else if (item.command !== "worktree") run(item.command, { id });
    else {
      const size = item.action === "open" ? { width: 560, height: 480 } : { width: 440, height: 260 };
      openOverlay({ mod: "worktree", kind: "dialog", ...size, props: { space: id, action: item.action } });
    }
  }

  render() {
    const t = theme();
    const id = this.id;
    const stored = shared("space.colors")?.[id] ?? null;
    const paint = (color) => {
      setShared("space.colors", { ...(shared("space.colors") ?? {}), [id]: color ?? "dim" });
      closeOverlay(this.overlay);
    };
    const items = spaceMenuItems(this.git, !this.nested).map((item) => ({ ...item, args: { id } }));
    return this.frame(t, "space-menu", items, swatches(t, "space", PRESETS, stored === "dim" ? NO_COLOR : stored, paint));
  }
}

// ---- overlay: the header's menu ----

class HeaderMenu extends ItemsPopup {
  run(item) {
    if (item.command === "lines.toggle") setShared(LINES_KEY, !linesOn());
    else if (item.command === "sessions.toggle") setShared(SESSIONS_KEY, !optionOn(shared(SESSIONS_KEY)));
    else if (item.command === "usage.toggle") setShared(USAGE_KEY, !optionOn(shared(USAGE_KEY)));
  }

  render() {
    const items = headerMenuItems(linesOn(), optionOn(shared(SESSIONS_KEY)), optionOn(shared(USAGE_KEY)));
    return this.frame(theme(), "header-menu", items, null);
  }
}

// ---- overlay: Move to folder ----

// What exists now, as settle() takes it, so "the end" of a list is the end of
// what the sidebar shows.
function everything() {
  const all = spaces();
  const names = [...all.map((s) => s.machine), ...machines().map((m) => m.name)].filter(Boolean);
  return { spaces: all.map((s) => ({ id: s.id, machine: s.machine ?? null })), machines: [...new Set(names)] };
}

// A filter field over the places a space or folder can go. ↑/↓ move, Enter
// picks, Esc closes. "New folder…" asks for a name, then makes the folder at
// the top level and moves there.
class MoveDialog {
  constructor(key, overlay, cx) {
    this.key = key;
    this.overlay = overlay;
    this.naming = false;
    this.at = null; // the chosen row; null: the first that can be chosen
    this.scroll = ScrollHandle.new();
    this.filter = InputState.new({ placeholder: "Filter folders" });
    this.filter.on("change", (_e, cx) => {
      this.at = null;
      cx.notify();
    });
    this.filter.on("submit", (_e, cx) => this.pick(this.choices()[this.chosen(this.choices())], cx));
    this.name = InputState.new({ placeholder: "Folder name" });
    this.name.on("submit", () => this.create());
    this.filter.focus();
    // Asked again once the dialog is up, in case the first came too early.
    cx.timer.after(100, () => (this.naming ? this.name : this.filter).focus());
  }

  // The name of what is moved, or null when it has gone meanwhile.
  subject() {
    const id = nameOf(this.key);
    if (kindOf(this.key) === "folder") return loadTree().folders[id]?.name ?? null;
    return spaces().find((s) => s.id === id)?.name ?? null;
  }

  choices() {
    if (this.subject() === null) return [];
    const wanted = this.filter.value().trim().toLowerCase();
    const found = moveTargets(loadTree(), this.key, everything()).filter((c) => c.label.toLowerCase().includes(wanted));
    return [...found, { fresh: true, label: "New folder…", current: false }];
  }

  chosen(choices) {
    if (this.at !== null && choices[this.at] && !choices[this.at].current) return this.at;
    return Math.max(0, choices.findIndex((c) => !c.current));
  }

  pick(choice, cx) {
    if (!choice || choice.current) return;
    if (choice.fresh) {
      this.naming = true;
      this.name.set_value(this.filter.value().trim());
      this.name.focus();
      cx.notify();
      return;
    }
    closeOverlay(this.overlay);
    const tree = settle(loadTree(), everything());
    saveTree(move(tree, this.key, choice.ref, (tree.children[choice.ref] ?? []).length));
  }

  create() {
    const name = this.name.value().trim();
    if (!name || this.subject() === null) return;
    closeOverlay(this.overlay);
    const tree = settle(loadTree(), everything());
    const id = folderId();
    saveTree(move(insertFolder(tree, topFor(tree, this.key), id, name), this.key, `folder:${id}`, 0));
  }

  render() {
    const t = theme();
    const subject = this.subject();
    const choices = this.naming ? [] : this.choices();
    const at = this.chosen(choices);
    const input = this.naming ? this.name : this.filter;
    const row = (choice, i) => h_flex().id(`move-choice-${i}`).h(CHOICE_ROW).flex_none().px(10).gap(9).items_center().rounded(7)
      .when(i === at && !choice.current, (el) => el.bg(t.selected))
      .when(!choice.current, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)))
      .when(choice.current, (el) => el.text_color(t.dim))
      .on_click((_e, cx) => this.pick(choice, cx))
      .child(svg(`mods/workspace-chrome/${choice.fresh ? "folder-plus" : "folder"}.svg`).size(14).flex_none().text_color(t.muted))
      .child(div().flex_1().min_w(0).truncate().child(choice.current ? `${choice.label} (current)` : choice.label));
    return v_flex().id("move-to-folder").w_full().min_h(0).p(18).gap(12).bg(t.popover).text_color(t.foreground).text_size(12.8)
      .on_key_down((e, cx) => {
        if (e.key === "escape") closeOverlay(this.overlay);
        else {
          const next = stepChoice(choices, at, e.key);
          if (next === null) return;
          this.at = next;
          this.scroll.scroll_to_item(next);
        }
        cx.stop_propagation();
        cx.notify();
      })
      .child(div().text_size(15).font_semibold().truncate()
        .child(subject === null ? "It is no longer there" : this.naming ? `New folder for ${subject}` : `Move ${subject} to folder`))
      .child(div().h(34).flex_none().px(10).flex().items_center().rounded(8).border_1().border_color(t.input).bg(t.background)
        .child(Input.new(input).w_full().text_size(13).text_color(t.foreground)))
      .when(this.naming, (el) => el.child(div().text_size(11.5).text_color(t.dim).child("Enter creates the folder and moves there. Esc closes.")))
      .when(choices.length > 0, (el) => el.child(v_flex().id("move-list").h(Math.min(choices.length, CHOICES_SHOWN) * CHOICE_ROW).flex_none()
        .overflow_y_scrollbar().track_scroll(this.scroll).children(choices.map(row))));
  }
}

// ---- overlay: Edit folder ----

class EditFolderDialog {
  constructor(id, overlay) {
    this.id = id;
    this.overlay = overlay;
    const folder = loadTree().folders[id] ?? { name: NEW_FOLDER_NAME, icon: DEFAULT_ICON, color: null };
    this.icon = folder.icon ?? DEFAULT_ICON;
    this.color = folder.color ?? null;
    this.name = InputState.new({ value: folder.name });
    this.hex = InputState.new({ value: isHex(this.color) ? this.color : "", placeholder: "#rrggbb" });
    this.name.on("submit", () => this.save());
    this.hex.on("change", (_e, cx) => {
      if (!isHex(this.hex.value())) return;
      this.color = this.hex.value();
      cx.notify();
    });
    this.name.set_selected_range({ start: 0, end: folder.name.length });
    this.name.focus();
  }

  save() {
    const tree = loadTree();
    const name = this.name.value().trim() || tree.folders[this.id]?.name;
    saveTree(updateFolder(tree, this.id, { name, icon: this.icon, color: this.color }));
    closeOverlay(this.overlay);
  }

  chooseColor(color, cx) {
    this.color = color;
    this.hex.set_value(isHex(color) ? color : "");
    cx.notify();
  }

  render() {
    const t = theme();
    return v_flex().id("folder-edit").w_full().p(20).gap(16).bg(t.popover).text_color(t.foreground)
      .on_key_down((e, cx) => {
        if (e.key !== "escape") return;
        closeOverlay(this.overlay);
        cx.stop_propagation();
      })
      .child(div().text_size(15).font_semibold().child("Edit folder"))
      .child(this.field(t, "Name", Input.new(this.name).w_full().text_size(13).text_color(t.foreground)))
      .child(this.labeled(t, "Icon", this.iconRow(t)))
      .child(this.labeled(t, "Color", swatches(t, "edit", PRESETS, this.color, (color, cx) => this.chooseColor(color, cx))))
      .child(this.hexRow(t))
      .child(h_flex().pt(4).gap(8).justify_end()
        .child(this.button(t, "folder-cancel", "Cancel", false, () => closeOverlay(this.overlay)))
        .child(this.button(t, "folder-save", "Save", true, () => this.save())));
  }

  labeled(t, label, content) {
    return v_flex().gap(6).child(div().text_size(12).font_medium().text_color(t.muted).child(label)).child(content);
  }

  field(t, label, input) {
    return this.labeled(t, label, this.inputBox(t, input).w_full());
  }

  inputBox(t, input) {
    return div().h(34).px(10).flex().items_center().rounded(8).border_1().border_color(t.input).bg(t.background).child(input);
  }

  iconRow(t) {
    return h_flex().gap(4).children(ICONS.map((name) => {
      const path = iconPath(name);
      return h_flex().id(`edit-icon-${name}`).size(30).flex_none().items_center().justify_center().rounded(8).cursor_pointer()
        .when(path === this.icon, (el) => el.bg(t.selected).border_1().border_color(t.accent))
        .hover((s) => s.bg(t.hover))
        .on_click((_e, cx) => {
          this.icon = path;
          cx.notify();
        })
        .child(svg(path).size(15).text_color(t.foreground));
    }));
  }

  // A preview of the color, and the hex field.
  hexRow(t) {
    const preview = div().size(34).flex_none().rounded(8).border_1().border_color(t.input).bg(fillOf(this.color, t));
    const hexBox = this.inputBox(t, Input.new(this.hex).w_full().text_size(13).text_color(t.foreground)).flex_1().min_w(0);
    return h_flex().gap(8).child(preview).child(hexBox);
  }

  button(t, key, label, primary, action) {
    return h_flex().id(key).h(32).px(14).flex_none().items_center().rounded(8).border_1()
      .border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground)
      .text_size(12.5).font_medium().cursor_pointer().hover((s) => s.opacity(0.88))
      .on_click(action).child(label);
  }
}
