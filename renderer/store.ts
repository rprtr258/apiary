import {requireNonNull} from "@/shared.ts";
import {z} from "zod";
import * as t from "@/types.ts";
import {api} from "./api.ts";
import {signal, Signal} from "./lib/utils.ts";
import layout from "./layout.ts";
import {ItemConfig, LayoutConfig, REQUEST_TAB, SETTINGS_TAB} from "./layout/types.ts";
import {ComponentItem, Stack} from "./layout/manager.ts";
import notification from "./lib/notification.ts";
import {lastConnectionSeed, recordLastConnection} from "./lastConnection.ts";


/**
 * Thrown by the persistence layer when a persist failed and it already reverted its own state;
 * carries the state it reverted to. The hook rolls back to it instead of its own pre-patch
 * state, so both layers agree even when an older in-flight persist's optimistic state sits
 * between them (that state was never persisted).
 */
export class PersistRevertedError extends Error {
  readonly revertedRequest: unknown;

  constructor(message: string, revertedRequest: unknown) {
    super(message);
    this.name = "PersistRevertedError";
    this.revertedRequest = revertedRequest;
  }
}

export type StateRequest = {
  id: t.RequestID,
};

// Identity part of persisted source-item viewer states ({sourceID, itemKey},
// see dedup in openViewer); plugin files extend it with component data.
export type ViewerState = {
  sourceID: string,
  itemKey: string,
};

const localStorageKey = "tabs";
function defaultLayoutConfig(): LayoutConfig {
  return {
    root: {
      type: "stack",
      content: [],
    },
  };
}

// Recursive item config schema: stack holds components only, row/column hold items.
// passthrough() keeps unvalidated keys (componentState, width, activeItemIndex, ...)
// intact, since the parsed config is stored and re-serialized as-is.
const componentSchema = z.object({
  type: z.literal("component"),
  title: z.string(),
  componentType: z.string(),
}).loose();
const itemSchema = z.lazy((): z.ZodType<ItemConfig> => z.union([
  componentSchema,
  z.object({
    type: z.literal("stack"),
    content: z.array(componentSchema),
  }).loose(),
  z.object({
    type: z.literal("row"),
    content: z.array(itemSchema),
  }).loose(),
  z.object({
    type: z.literal("column"),
    content: z.array(itemSchema),
  }).loose(),
]));
const layoutConfigSchema = z.object({
  root: itemSchema.optional(),
}).loose();

const layoutConfig: LayoutConfig = (() => {
  const oldTabs = localStorage.getItem(localStorageKey);
  if (oldTabs === null) {
    return defaultLayoutConfig();
  }
  try {
    return layoutConfigSchema.parse(JSON.parse(oldTabs));
  } catch {
    // Corrupt/legacy stored layout: fall through to the pristine default.
  }
  return defaultLayoutConfig();
})();
export function updateLocalstorage() {
  const dump = JSON.stringify(layout.instance?.layout);
  localStorage.setItem(localStorageKey, dump);
}

function findExistingTab<T>(
  componentType: string,
  predicate?: (state: T) => boolean,
): ComponentItem | undefined {
  return layout
    .instance
    ?.tabs()
    .filter(t => t.componentType === componentType)
    .find(t => predicate?.(t.toConfig().componentState as T) ?? true);
}

export type Store = {
  requestsTree : Signal<t.Tree>,
  requests : Record<string, t.requestPreview>,
  // id -> draft number, from ListResponse.Drafts; the source of truth for
  // draft-ness in the renderer
  drafts: Record<string, number>,
  // Requests loaded from the backend (Get), keyed by id
  loadedRequests: Record<t.RequestID, t.Request>,
  layoutConfig: LayoutConfig,
  get activeComponentID(): string | null,
  set activeComponentID(value: string | null),
  requestID(): string | null,
  isDraft(id: t.RequestID): boolean,
  selectRequest(id: t.RequestID): void,
  fetch(): Promise<void>,
  createRequest(id: t.RequestID, kind: t.RequestData["kind"]): Promise<void>,
  createDraft(kind: t.Kind, data?: t.RequestPayload): Promise<void>,
  cleanupDrafts(ids: t.RequestID[]): Promise<void>,
  duplicate(id: t.RequestID): Promise<void>,
  deleteRequest(id: t.RequestID): Promise<void>,
  deleteDir(dir: string): Promise<void>,
  rename(id: t.RequestID, newName: string): Promise<void>,
  move(drag: t.TreeChild, toDir: string, order: t.TreeChild[], renames: Record<t.RequestID, string>): Promise<void>,
  openViewer<S extends ViewerState>(titlePart: string, componentType: string, state: S): void,
  openSettings(): void,
  navigateToTab(direction: "next" | "prev"): void,
  selectTabByIndex(index: number): void,
  selectPaneByIndex(index: number): void,
  moveTab(direction: "right" | "left"): void,
  movePane(direction: "right" | "left" | "up" | "down"): void,
};

export const store = ((): Store => {
  let activeComponentID: string | null = null;
  type RequestTab = {id: t.RequestID, item: ComponentItem};
  function activateTab({id, item}: RequestTab): void {
    layout.instance?.focus(item);
    activeComponentID = id;
  }
  function getActiveComponentItem(): ComponentItem | undefined {
    const focused = layout.instance?.focusedComponentItem;
    if (focused !== undefined && focused.isSome())
      return focused.value;
    const activeID = activeComponentID;
    if (activeID === null) return undefined;

    return findExistingTab<StateRequest>(REQUEST_TAB, t => t.id === activeID);
  }
  return {
    requestsTree : signal({entries: []}),
    requests : {},
    drafts: {},
    loadedRequests: {},
    layoutConfig,
    get activeComponentID(): string | null {
      return activeComponentID;
    },
    set activeComponentID(value: string | null) {
      activeComponentID = value;
    },
    requestID(): string | null {
      const focused = layout.instance?.focusedComponentItem;
      if (focused !== undefined && focused.isSome())
        return focused.value.componentType === REQUEST_TAB ? (focused.value.state as StateRequest).id : null;
      if (this.activeComponentID !== null)
        return this.activeComponentID;

      const c = findExistingTab(REQUEST_TAB)?.toConfig().componentState;
      return (c as StateRequest | undefined)?.id ?? null;
    },
    selectRequest(id: t.RequestID): void {
      const tab = findExistingTab<StateRequest>(REQUEST_TAB, t => t.id === id);
      if (tab !== undefined) {
        activateTab({id, item: tab});
        return;
      }
      layout.instance?.addItem(id, REQUEST_TAB, {id});
      this.fetch().catch(e => notification("error", "Failed to fetch requests", {error: e}));
    },
    async fetch(): Promise<void> {
      const json = await api.collectionRequests();
      if (json.kind === "err") {
        notification("error", "Could not fetch requests", {error: json.value});
        return;
      }

      const res = json.value;

      // Delivered once by the main process (List drops it after this read),
      // so no dedupe is needed despite fetch() running on every mutation
      if (res.Notice !== undefined)
        notification("error", "Corrupt database file", {content: res.Notice});

      for (const id in res.Requests) {
        this.requests[id] = res.Requests[id];
      }
      for (const id in this.requests) {
        if (!(id in res.Requests)) {
          delete this.requests[id];
        }
      }
      this.drafts = res.Drafts;

      // paths in this.requests may change without the Tree structure changing (in-place rename),
      // so tree subscribers must be notified on every fetch
      this.requestsTree.update(() => res.Tree, true);
    },
    async createRequest(id: t.RequestID, kind: t.RequestData["kind"]): Promise<void> {
      const res = await api.requestCreate(id, kind, lastConnectionSeed(kind));
      if (res.kind === "err") {
        notification("error", "Could not create request", {error: res.value});
        return;
      }

      await this.fetch();
    },
    async createDraft(kind: t.Kind, data?: t.RequestPayload): Promise<void> {
      const res = await api.createDraft(kind, data ?? lastConnectionSeed(kind));
      if (res.kind === "err") {
        notification("error", "Could not create draft", {error: res.value});
        return;
      }

      // Previews must be populated before the tab opens: the frame factory reads
      // the request kind from this.requests
      await this.fetch();
      const id = res.value;
      const tab = findExistingTab<StateRequest>(REQUEST_TAB, t => t.id === id);
      if (tab !== undefined) {
        activateTab({id, item: tab});
        return;
      }
      layout.instance?.addItem(id, REQUEST_TAB, {id});
    },
    isDraft(id: t.RequestID): boolean {
      return id in this.drafts;
    },
    // Orphan sweep: an open draft tab is the only referent of its record, so
    // drafts without a kept tab are deleted through the regular Delete path
    // (backend drops the drafts-section entry, store evicts caches, fetch
    // refreshes previews)
    async cleanupDrafts(keepIDs: t.RequestID[]): Promise<void> {
      const kept = new Set(keepIDs);
      for (const id of Object.keys(this.drafts)) {
        if (kept.has(id))
          continue;
        await this.deleteRequest(id);
      }
    },
    async duplicate(id: t.RequestID): Promise<void> {
      const res = await api.requestDuplicate(id);
      if (res.kind === "err") {
        notification("error", "Could not duplicate", {error: res.value});
        return;
      }

      await this.fetch();
    },
    async deleteRequest(id: t.RequestID): Promise<void> {
      const res = await api.requestDelete(id);
      if (res.kind === "err") {
        notification("error", "Could not delete request", {error: res.value});
        return;
      }
      if (id in this.requests) {
        delete this.requests[id];
      }
      if (id in this.loadedRequests) {
        delete this.loadedRequests[id];
      }
      lastPersisted.delete(id); // no in-flight persist can own a deleted request's state anymore
      await this.fetch();
    },
    async deleteDir(dir: string): Promise<void> {
      const res = await api.dirDelete(dir);
      if (res.kind === "err") {
        notification("error", "Could not delete directory", {error: res.value});
        return;
      }

      // Evict the deleted subtree's cached bodies and in-flight persists;
      // fetch() only reconciles the preview map. dir is a directory key (full
      // path with a trailing "/"), so it doubles as the subtree's path prefix
      for (const id of Object.keys(this.requests)) {
        if (!this.requests[id].path.startsWith(dir))
          continue;
        delete this.requests[id];
        delete this.loadedRequests[id];
        lastPersisted.delete(id);
      }
      await this.fetch();
    },
    async rename(id: t.RequestID, newName: string): Promise<void> {
      const res = await api.rename(id, newName);
      if (res.kind === "err") {
        notification("error", "Could not rename request", {error: res.value});
        return;
      }

      const component = findExistingTab<StateRequest>(REQUEST_TAB, t => t.id === id);
      component?.tab.setTitle(newName);
      await this.fetch();
    },
    async move(drag: t.TreeChild, toDir: string, order: t.TreeChild[], renames: Record<t.RequestID, string>): Promise<void> {
      const res = await api.move(drag, toDir, order);
      if (res.kind === "err") {
        notification("error", "Could not move", {error: res.value});
        return;
      }

      for (const [id, newPath] of Object.entries(renames)) {
        const component = findExistingTab<StateRequest>(REQUEST_TAB, t => t.id === id);
        component?.tab.setTitle(newPath);
      }
      await this.fetch();
    },
    openViewer<S extends ViewerState>(titlePart: string, componentType: string, state: S): void {
      const existing = findExistingTab<S>(componentType, t => t.sourceID === state.sourceID && t.itemKey === state.itemKey);
      if (existing !== undefined) {
        layout.instance?.focus(existing);
        return;
      }
      const sourceName = state.sourceID in this.requests ? t.pathToName(this.requests[state.sourceID].path) :
        state.sourceID;
      layout.instance?.addItem(`${sourceName}/${titlePart}`, componentType, state);
    },
    openSettings(): void {
      const existing = findExistingTab(SETTINGS_TAB);
      if (existing !== undefined) {
        layout.instance?.focus(existing);
        return;
      }
      layout.instance?.addItem("Settings", SETTINGS_TAB, {});
    },
    navigateToTab(direction: "next" | "prev"): void {
      const active = layout.instance?.activeTab();
      if (active === undefined || active.isNone())
        return;

      const parent = active.value.parent;
      if (!(parent instanceof Stack))
        return;

      const tabs = parent.contentItems;
      const currentIndex = tabs.indexOf(active.value);
      if (currentIndex === -1 || tabs.length <= 1)
        return;

      const nextTabIndex = {
        "next": (currentIndex + 1) % tabs.length,
        "prev": (currentIndex - 1 + tabs.length) % tabs.length,
      }[direction];
      this.selectTabByIndex(nextTabIndex);
    },
    selectTabByIndex(index: number): void {
      const active = layout.instance?.activeTab();
      if (active === undefined || active.isNone())
        return;

      const parent = active.value.parent;
      if (!(parent instanceof Stack))
        return;

      const tabs = parent.contentItems;
      if (index < 0 || index >= tabs.length)
        return;

      const tab = tabs[index];
      layout.instance?.focus(tab);
      activeComponentID = (tab.toConfig().componentState as Partial<StateRequest>).id ?? null;
    },
    selectPaneByIndex(index: number): void {
      const stacks = [...(layout.instance?.stacks() ?? [])];
      if (index < 0 || index >= stacks.length)
        return;

      const active = stacks[index].activeComponentItem;
      if (active.isNone())
        return;

      layout.instance?.focus(active.value);
      activeComponentID = (active.value.toConfig().componentState as Partial<StateRequest>).id ?? null;
    },
    moveTab(direction: "right" | "left"): void {
      const activeItem = getActiveComponentItem();
      if (activeItem === undefined)
        return;

      ({
        "right": () => layout.instance?.move(activeItem, i => i + 1),
        "left":  () => layout.instance?.move(activeItem, i => i - 1),
      })[direction]();
      updateLocalstorage();
    },
    movePane(direction: "right" | "left" | "up" | "down"): void {
      const active = layout.instance?.activeTab();
      if (active === undefined || active.isNone())
        return;

      const changed = {
        "right": () => layout.instance?.moveToNextGroup(active.value),
        "left":  () => layout.instance?.moveToPreviousGroup(active.value),
        "up":    () => layout.instance?.moveAbove(active.value),
        "down":  () => layout.instance?.moveBelow(active.value),
      }[direction]();
      if (changed ?? false)
        updateLocalstorage();
    },
  };
})();

export async function send(id: t.RequestID): Promise<t.HistoryEntry> {
  const request = store.loadedRequests[id];
  recordLastConnection(request.kind, request);
  const res = await api.requestPerform(id);
  if (res.kind === "err") {
    throw new Error(res.value);
  }

  return res.value;
}

// Last state known to have landed on the backend, per request, with the persist seq that
// recorded it. update_request rolls failed persists back to it — never to an older in-flight
// persist's never-persisted optimistic state. One global monotonic seq is enough: comparisons
// are per-request, and a higher seq is never a smaller number.
let persistSeq = 0;
const lastPersisted = new Map<string, {seq: number, request: t.Request}>();

export async function update_request(id: t.RequestID, patch: Partial<t.Request>): Promise<void> {
  persistSeq++;
  const seq = persistSeq;
  const old_request = store.loadedRequests[id];
  if (!lastPersisted.has(id)) {
    lastPersisted.set(id, {seq: 0, request: old_request}); // the pre-branch state is by definition the last persisted one
  }
  const {id: _id, path: _path, kind: _kind, ...old_data} = old_request;
  // patch may carry id/path/kind (callers may pass a full request) — strip them from the merged
  // result too, otherwise they leak into the persisted Data and break Duplicate/Rename.
  const {id: _sid, path: _spath, kind: _skind, ...new_data} = {...old_data, ...patch} as t.Request; // Data-only, sent to backend
  const optimistic = {...old_request, ...patch} as t.Request;
  store.loadedRequests[id] = optimistic; // NOTE: optimistic update, keeps id/path/kind
  recordLastConnection(old_request.kind, new_data);
  const res = await api.requestUpdate(id, old_request.kind, new_data);
  if (res.kind === "ok") {
    // Record only successes newer than the last recorded one: an out-of-order success still
    // becomes backend truth (the newer persist may still fail and roll back to it), but never
    // regresses lastPersisted below a newer success that already landed.
    const recorded = lastPersisted.get(id);
    if (recorded === undefined || recorded.seq < seq) {
      lastPersisted.set(id, {seq, request: optimistic});
    }
    return;
  }

  if (!(id in store.loadedRequests)) {
    // Request deleted while the persist IPC was in flight: nothing to roll back.
    notification("error", "Could not save current request", {error: res.value});
    throw new PersistRevertedError(`Could not save current request: ${res.value}`, old_request);
  }

  // Revert only if no newer persist (or fetch/rename) has replaced the state since (identity
  // check) — and to the last persisted state, never to a never-persisted optimistic patch.
  const recorded = requireNonNull(lastPersisted.get(id));
  const is_current = store.loadedRequests[id] === optimistic;
  if (is_current) {
    store.loadedRequests[id] = recorded.request;
  }
  notification("error", "Could not save current request", {error: res.value});
  // Surface the failure plus the state the store reverted to, so callers roll their
  // optimistic state back to the same target instead of their own pre-patch state
  // (which can be an older in-flight persist's never-persisted optimistic state).
  throw new PersistRevertedError(
    `Could not save current request: ${res.value}`,
    is_current ? recorded.request : store.loadedRequests[id],
  );
}

export async function loadRequest(request_id: t.RequestID): Promise<t.Request | null> {
  if (request_id in store.loadedRequests) {
    return store.loadedRequests[request_id];
  }

  const res = await api.get(request_id);
  if (res.kind === "err") {
    notification("error", "load request", {id: request_id, error: res.value});
    return null;
  }

  // Get returns the shared flattened Request ({id, path, kind, ...data}) directly.
  store.loadedRequests[request_id] = res.value.Request;
  return store.loadedRequests[request_id];
}

store.requestsTree.sub(function*() {
  yield;

  while (true) {
    yield;
    const openTabIds = new Map<string, ComponentItem>();
    for (const c of (layout.instance?.tabs() ?? []).filter(c => c.componentType === REQUEST_TAB))
      openTabIds.set((c.toConfig().componentState as StateRequest).id, c);

    // Liveness is decided by the previews map, not the tree: draft requests stay
    // in previews but are excluded from the tree, so their open tabs must survive
    // tree refreshes
    const treeIds = new Set(Object.keys(store.requests));

    for (const [id, item] of openTabIds.entries()) {
      if (treeIds.has(id))
        continue;
      item.remove();
    }
  }
}());
