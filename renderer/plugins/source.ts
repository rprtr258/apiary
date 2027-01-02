import * as t from "@/types.ts";
import {store} from "../store.ts";
import {pluginsByKind} from "./index.ts";
import {TreeOption} from "../components/dataview.ts";
import {Plugin} from "./types.ts";
import {Item, ItemBadge, composeVirtualKey, escapeSegment} from "./item.ts";

const byLabel = (a: TreeOption, b: TreeOption): number => a.label.localeCompare(b.label);

// "Loading..."/"(None)" placeholder row: keyed after the placeholder
// convention "virtual:<state>:<sourceID>:<kind>:<path...>" and disabled so it
// is not clickable. The node stays a folder in the tree (its parent keeps it
// as the only child), matching the pre-facade behavior.
function placeholderOption(id: t.RequestID, kind: string, path: string[], item: Item): TreeOption {
  const isLoading = item.loading?.() ?? false;
  return {
    key: ["virtual", isLoading ? "loading" : "empty", id, kind, ...path.map(escapeSegment)].join(":"),
    label: isLoading ? "Loading..." : "(None)",
    disabled: true,
    draggable: false,
  };
}

function materializeNode(id: t.RequestID, kind: string, path: string[], item: Item, expanded: ReadonlySet<string>): TreeOption {
  const key = composeVirtualKey(kind, id, path);
  const option: TreeOption = {
    key,
    label: item.label,
    ...(item.section !== undefined ? {section: item.section} : {}),
    ...(item.tooltip !== undefined ? {tooltip: item.tooltip} : {}),
    ...(item.itemKey !== undefined ? {itemKey: item.itemKey} : {}),
    // Virtual items have no backing db record to rename
    draggable: false,
    ...(item.badge !== undefined ? {tag: item.badge} : {}),
  };
  if (item.empty === true)
    return {...option, disabled: true};
  if (item.children === undefined)
    return option;
  // Folder: thunks run only along expanded paths — collapsed folders keep an
  // empty children array (still expandable in NTree) and are never fetched
  if (!expanded.has(key))
    return {...option, children: []};
  const children = item.children();
  return {
    ...option,
    children: children.length === 0 ? [placeholderOption(id, kind, path, item)] : nestItems(id, kind, path, children, expanded),
  };
}

// Project a materialized item level into tree options. Keys are pure identity
// (never parsed for structure — folders are explicit via children): items
// without children render first as a flat label-sorted list, folders follow,
// also label-sorted. HTTPSource leans on this ordering to keep ungrouped
// endpoints above the swagger-group folders.
function nestItems(id: t.RequestID, kind: string, path: string[], items: Item[], expanded: ReadonlySet<string>): TreeOption[] {
  const leaves: TreeOption[] = [];
  const folders: TreeOption[] = [];
  for (const item of items) {
    const option = materializeNode(id, kind, [...path, item.key], item, expanded);
    (item.children === undefined ? leaves : folders).push(option);
  }
  return [...leaves.sort(byLabel), ...folders.sort(byLabel)];
}

// Children of a source request row: lazily materialized from the plugin's
// invisible root. Nothing is fetched while the row is collapsed.
export function sourceTree(id: t.RequestID, kind: string, root: Item, expanded: ReadonlySet<t.RequestID>): TreeOption[] {
  if (!expanded.has(id))
    return [];
  const children = root.children?.() ?? [];
  if (children.length === 0)
    return [placeholderOption(id, kind, [], root)];
  return nestItems(id, kind, [], children, expanded);
}

// Click resolution for virtual items: walk items level by level, matching
// segments against item keys exactly (descending into folders via their
// children thunks), then fire the leaf's onOpen. Unmatched paths are no-ops.
export function resolveIn(items: Item[], segments: string[]): void {
  if (segments.length === 0)
    return;
  const [head, ...rest] = segments;
  const exact = items.find(item => item.key === head);
  if (exact === undefined)
    return;
  if (rest.length === 0) {
    exact.onOpen?.();
    return;
  }
  if (exact.children !== undefined)
    resolveIn(exact.children(), rest);
}

// Facade over the per-kind source items: the single seam the sidebar (tree,
// context menu) consumes. Kinds expose an invisible root Item via
// Plugin.root(id); this module materializes it into TreeOptions gated by the
// tree's expanded keys, so thunks (and their fetches) only run along expanded
// paths.

function pluginFor(id: t.RequestID): Plugin | undefined {
  if (!(id in store.requests))
    return undefined;
  return pluginsByKind[store.requests[id].kind];
}

// Children of the source request row with the given id; undefined for kinds
// without source items (the row keeps children unset). Collapsed rows get an
// empty array (still expandable, nothing fetched).
export function sourceChildren(id: t.RequestID, expanded: ReadonlySet<t.RequestID>): TreeOption[] | undefined {
  const root = pluginFor(id)?.root(id);
  if (root === undefined || root.children === undefined)
    return undefined;
  return sourceTree(id, store.requests[id].kind, root, expanded);
}

// Resolve a parsed virtual key against the root's items and fire the matched
// leaf's onOpen. Unmatched paths are no-ops.
export function sourceResolve(sourceID: string, segments: string[]): void {
  const root = pluginFor(sourceID)?.root(sourceID);
  if (root?.children === undefined)
    return;
  resolveIn(root.children(), segments);
}

export function sourceRefreshable(id: t.RequestID): boolean {
  return pluginFor(id)?.root(id).refresh !== undefined;
}

export function sourceRefresh(id: t.RequestID): Promise<void> {
  return pluginFor(id)?.root(id).refresh?.() ?? Promise.resolve();
}

export function sourceIsLoading(id: t.RequestID): boolean {
  return pluginFor(id)?.root(id).loading?.() ?? false;
}

// Kind badge of a request: carried by the kind's root item; the sidebar
// request rows and the command palette consume it through this facade.
export function sourceBadge(id: t.RequestID): ItemBadge {
  return pluginFor(id)?.root(id).badge ?? {label: "", color: ""};
}
