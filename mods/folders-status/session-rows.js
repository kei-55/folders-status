// Where the Claude Code sessions go in the sidebar's tree, and the few small
// texts their rows need. Pure logic with no Herdr calls, so `node --test`
// covers it. The sessions themselves (entries, places) come from
// sessions-model.js.
import { readTree, buildRows, NO_FOLDER_REF } from "./sessions-model.js";

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const isText = (value) => typeof value === "string" && value.length > 0;
const list = (value) => (Array.isArray(value) ? value : []);

// The two options of the header's menu, as stored: on only when `true`.
export const optionOn = (stored) => stored === true;

// A session's state as one of this mod's marks. A finished and an idle
// session read the same in `claude agents --json`, so both get the idle ring;
// a failed one needs the person, like a blocked one. Null: no mark.
const BUCKETS = { needs: "blocked", failed: "blocked", working: "working", done: "idle" };
export function bucketOfState(state) {
  return typeof state === "string" && Object.hasOwn(BUCKETS, state) ? BUCKETS[state] : null;
}

// Whether a session gets a dim row of its own: Herdr does not show it, or
// shows it in a terminal that is in no pane and that agents() does not list
// (so no other row stands for it).
export function isLoose(entry, agentAddresses) {
  if (!isObject(entry)) return false;
  if (!entry.shown) return true;
  return !entry.tab && !(agentAddresses instanceof Set && agentAddresses.has(entry.terminal));
}

// The folder a space is listed under in the stored tree, through machines;
// null for a space in no folder. `tree`: what readTree gives.
function folderOf(tree, spaceId) {
  const up = new Map();
  for (const [ref, keys] of tree.children) for (const key of keys) if (!up.has(key)) up.set(key, ref);
  const seen = new Set();
  let at = up.get(`space:${spaceId}`);
  while (typeof at === "string" && at.startsWith("machine:") && !seen.has(at)) {
    seen.add(at);
    at = up.get(at);
  }
  return typeof at === "string" && at.startsWith("folder:") ? at : null;
}

const byName = (entries) => [...entries].sort((a, b) =>
  (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

// Sorts the dim rows into the places the sidebar draws them:
//   bySpace   space id -> sessions that go last under that space's row: the
//             remembered space, while it exists and is where it was (still in
//             the remembered folder; for a space remembered outside every
//             folder, wherever it is now);
//   byFolder  "folder:<id>" -> sessions that go last among that folder's
//             children: the remembered folder, when the space is gone or has
//             left it;
//   rest      the others, for "No folder".
// Each list is in name order.
//   entries      from buildEntries
//   held         from trackPlaces: entry key -> { ref, space }
//   storedTree   the folder tree as stored
//   liveSpaces   a Set of the ids of the spaces that exist
//   agentAddresses  a Set of the addresses agents() lists
export function placeSessions(entries, held, storedTree, liveSpaces, agentAddresses) {
  const bySpace = new Map();
  const byFolder = new Map();
  const rest = [];
  const tree = readTree(storedTree);
  const kept = held instanceof Map ? held : new Map();
  const live = liveSpaces instanceof Set ? liveSpaces : new Set();
  const add = (map, key, entry) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(entry);
  };
  for (const entry of list(entries)) {
    if (!isLoose(entry, agentAddresses)) continue;
    const place = kept.get(entry.key);
    const ref = isObject(place) && isText(place.ref) ? place.ref : null;
    const there = ref !== null && isText(place.space) && live.has(place.space);
    if (ref === NO_FOLDER_REF) {
      if (there) add(bySpace, place.space, entry);
      else rest.push(entry);
      continue;
    }
    const folder = tree && ref !== null && ref.startsWith("folder:") && tree.folders.has(ref.slice("folder:".length)) ? ref : null;
    if (!folder) rest.push(entry);
    else if (there && folderOf(tree, place.space) === folder) add(bySpace, place.space, entry);
    else add(byFolder, folder, entry);
  }
  for (const [key, inside] of bySpace) bySpace.set(key, byName(inside));
  for (const [key, inside] of byFolder) byFolder.set(key, byName(inside));
  return { bySpace, byFolder, rest: byName(rest) };
}

// terminal address -> the session Herdr shows there.
export function sessionsByTerminal(entries) {
  const found = new Map();
  for (const entry of list(entries)) {
    if (isObject(entry) && entry.shown && isText(entry.terminal) && !found.has(entry.terminal)) found.set(entry.terminal, entry);
  }
  return found;
}

// One line per machine that could not be asked: [{ key, text }].
export function notesOf(snapshot) {
  return buildRows([], null, snapshot).filter((row) => row.type === "note").map((row) => ({ key: row.key, text: row.text }));
}

// "25m", "10h", "3d": how long ago, in one unit (for a usage number that is old).
export function agoText(ms) {
  const minutes = Math.max(1, Math.round((Number.isFinite(ms) ? ms : 0) / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours}h` : `${Math.round(hours / 24)}d`;
}

// Which machines to try for the plan's usage, in order: the one given first
// (the session in view, or the active space), then the others, each once.
export function usageOrder(first, machines) {
  const out = [];
  for (const machine of [first, ...list(machines)]) {
    const name = isText(machine) ? machine : machine === null ? null : undefined;
    if (name !== undefined && !out.includes(name)) out.push(name);
  }
  return out;
}
