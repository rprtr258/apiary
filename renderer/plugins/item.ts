import {none, Option, some} from "@/option.ts";

// Badge of a sidebar item (kind/method marker rendered next to the label).
export type ItemBadge = {
  label: string,
  color: string,
  background?: string,
};

// A node of the sidebar source subtree returned by Plugin.root(id). The root
// itself is invisible (never rendered, key/label unused); the facade renders
// its children under the source request row. Factories must be pure — they
// only build closures; all effects belong in the thunks below.
export type Item = {
  key: string, // pure identity, never parsed for structure; folders are explicit via children
  label: string,
  badge?: ItemBadge,
  section?: "grid" | "wrench" | "terminal" | "file",
  itemKey?: string,
  tooltip?: string,
  empty?: boolean,
  cached?(): Item[], // palette lookups must not trigger listings or connect to a source

  onOpen?(): void, // click action; closure captures (sourceID, item data, itemKey)
  children?(): Item[], // lazy thunk; listing thunks fire staleness-guarded fetches and return the current items
  loading?(): boolean, // listing in flight — drives "Loading..." placeholders and the request-row pulse
  refresh?(): Promise<void>, // forced fetch; presence on the root = "Refresh" context-menu entry
};

// Sidebar address of a source node: "virtual:<kind>:<sourceID>:<segments...>".
// kind may also be the "loading"/"empty" placeholder markers.
export type VirtualKey = {
  kind: string,
  sourceID: string,
  segments: string[],
};

// ":" is the segment separator, so it (and the escape character) are escaped
// per segment — item keys like HTTP "GET /user/:id" survive a round trip.
export const escapeSegment = (segment: string): string =>
  segment.replace(/\\/g, "\\\\").replace(/:/g, "\\:");

export function composeVirtualKey(kind: string, sourceID: string, segments: string[]): string {
  return ["virtual", kind, sourceID, ...segments.map(escapeSegment)].join(":");
}

export function parseVirtualKey(key: string): Option<VirtualKey> {
  const prefix = "virtual:";
  if (!key.startsWith(prefix))
    return none;
  // Split on unescaped ":", unescaping as we go
  const parts: string[] = [];
  let current = "";
  let escaped = false;
  for (const ch of key.slice(prefix.length)) {
    if (escaped) {
      current += ch;
      escaped = false;
    } else if (ch === "\\") {
      escaped = true;
    } else if (ch === ":") {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  if (escaped)
    current += "\\";
  parts.push(current);
  if (parts.length < 3)
    return none;
  const [kind, sourceID, ...segments] = parts;
  return some({kind, sourceID, segments});
}
