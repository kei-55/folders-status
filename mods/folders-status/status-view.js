// The state marks and counts drawn at the right of a row.
//
// The marks are adapted from status() in the Herdr App "agents" mod, licensed
// under the Apache License, Version 2.0. Modified for folders-status: every
// mark takes the same width, "blocked" is always the small "!" tile, a
// "frozen" mark was added, and counts can be drawn beside the marks.

import { div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { ORDER, urgentOf } from "./status.js";

function colorOf(bucket, t) {
  if (bucket === "idle") return t.idle ?? t.dim;
  if (bucket === "frozen") return t.dim;
  return t[bucket] ?? t.dim;
}

// One bucket's mark, 14px wide. An empty div for null.
export function markView(bucket, t, _opts) {
  if (!ORDER.includes(bucket)) return div();
  const color = colorOf(bucket, t);
  if (bucket === "working") return svg("mods/workspace-chrome/spinner.svg").size(12).mx(1).flex_none().text_color(color).spin(900);
  if (bucket === "frozen") return svg("mods/folders-status/snowflake.svg").size(12).mx(1).flex_none().text_color(color);
  if (bucket === "blocked") {
    return div().size(14).flex_none().rounded(4).bg(color + "26").text_size(10.5).font_bold().text_color(color)
      .flex().items_center().justify_center().child("!");
  }
  // Idle: a ring; done: a dot.
  const dot = div().size(8).mx(3).flex_none().rounded(4);
  return bucket === "idle" ? dot.border(1.5).border_color(color) : dot.bg(color);
}

// "mark + number" for each bucket that has any, most urgent first.
// opts.compact: only the most urgent mark.
export function countsView(counts, t, opts) {
  if (opts?.compact) return markView(urgentOf(counts), t);
  const row = h_flex().flex_none().items_center().gap(6);
  for (const bucket of ORDER) {
    if (!(counts?.[bucket] > 0)) continue;
    row.child(h_flex().flex_none().items_center().gap(2)
      .child(markView(bucket, t))
      .child(div().text_size(11).text_color(t.muted ?? t.dim).child(String(counts[bucket]))));
  }
  return row;
}

// The number of terminals (not agents) below a folder or machine: the terminal
// icon and the count. Nothing for none.
export function terminalsView(count, t) {
  if (!(count > 0)) return div();
  return h_flex().flex_none().items_center().gap(2)
    .child(svg("mods/workspace-chrome/terminal.svg").size(11).flex_none().text_color(t.dim))
    .child(div().text_size(11).text_color(t.dim).child(String(count)));
}
