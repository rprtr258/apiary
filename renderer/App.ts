import {appKeys, localKeys} from "./lib/keys.ts";
import {requireNonNull} from "@/shared.ts";
import {LayoutConfig, REQUEST_TAB, SETTINGS_TAB} from "./layout/types.ts";
import {Container, Tab} from "./layout/manager.ts";
import * as t from "@/types.ts";
import {Kinds, Request} from "@/types.ts";
import {clamp, m, setDisplay, signal} from "./lib/utils.ts";
import notification from "./lib/notification.ts";
import {
  loadRequest, updateLocalstorage, update_request, send,
  StateRequest, Store, store, ViewerState,
} from "./store.ts";
import layout from "./layout.ts";
import {css} from "./lib/styles.ts";
import {cls} from "./layout/styles.ts";
import {NInput} from "./components/input.ts";
import {NModal, NSplit} from "./components/layout.ts";
import {glyph} from "./components/icons.ts";
import NButton from "./components/button.ts";
import {renderOption} from "./sidebar/contextMenu.ts";
import {shortcutBar} from "./components/shortcuts.ts";
import {CommandPalette, Item} from "./components/CommandPalette.ts";
import {sidebar, globalDropdown, newRequestKind, newRequestName, renameID, renameInit, renameValue, sidebarHidden} from "./Sidebar.ts";
import {plugins, pluginsByKind} from "./plugins/index.ts";
import {sourceBadge, sourceRefresh, sourceRefreshable} from "./plugins/source.ts";
import {loadSettings, settingsView} from "./settings.ts";

function create() {
  const kind = requireNonNull(newRequestKind.value);
  const name = requireNonNull(newRequestName.value);
  store.createRequest(name, kind);
  createCancel();
  // TODO: show new request in list
}
function createCancel() {
  newRequestKind.value = undefined;
  newRequestName.value = undefined;
}

function renameCancel() {
  renameID.value = undefined;
  renameValue.value = undefined;
}
function rename() {
  const fromID = renameID.value;
  const newName = renameValue.value;
  switch (true) {
  case fromID === undefined && newName === undefined:
    notification("error", "Invalid request", {content: "No request to rename"});
    return;
  case newName === undefined:
    notification("error", "Invalid request", {content: "No new name"});
    return;
  case fromID === undefined:
    notification("error", "Invalid request", {content: `No request to rename to ${newName}`});
    return;
  }

  store.rename(fromID, newName);
  renameCancel();
}

const command_bar_new_request_kind_visible = signal(false);
let draftsFirst = false;
let newFolder = "";
const folderVisible = signal(false);
const actions = {
  search: () => {command_bar_open_visible.value = true;},
  commands: () => {commandBarVisible.value = true;},
  create: () => {command_bar_new_request_kind_visible.value = true;},
  folder: () => {folderVisible.value = true;},
};
const commandBarVisible = signal(false);
const command_bar_open_visible = signal(false);

const anyModalIsOpen = () =>
  newRequestName.value !== undefined ||
  renameID.value !== undefined ||
  commandBarVisible.value ||
  command_bar_new_request_kind_visible.value ||
  folderVisible.value ||
  command_bar_open_visible.value;

// Pale-gray tab title while the tab's request is a draft; applied to the tab
// element with a descendant selector so eye/close buttons keep their normal colors
const draftTabClass = css.raw(` .${cls.tabTitle} { color: var(--faint); }`);

function canRun(id: string | null): boolean {
  return id !== null && id in store.requests && t.DraftableKinds.has(store.requests[id].kind);
}

function closeFocused() {
  // Same contract as the tab close button: closing a focused draft deletes it
  const focused = layout.instance?.focusedComponentItem;
  if (focused !== undefined && focused.isSome() && focused.value.componentType === REQUEST_TAB) {
    const {id} = focused.value.toConfig().componentState as StateRequest;
    if (store.isDraft(id)) {
      store.deleteRequest(id).catch(err => console.error(`Failed to delete draft ${id}`, err));
      return;
    }
  }
  layout.instance?.closeFocused();
}

function runFocused() {
  if (canRun(store.requestID()))
    activeFrameSend?.();
}

export function getCommandPaletteItems(): Item[] {
  const currentID = store.requestID();
  const hasTab = currentID !== null || (layout.instance?.focusedComponentItem.isSome() ?? false);
  return [
    {
      label: "Requests",
      items: [
        {
          label: "Create new",
          shortcut: ["Ctrl", "N"],
          perform: () => {command_bar_new_request_kind_visible.value = true;},
        },
        {
          label: "Create new directory",
          perform: actions.folder,
        },
        {
          label: "New draft",
          perform: () => {draftsFirst = true; actions.create();},
        },
        {
          label: "Open",
          shortcut: ["Ctrl", "P"],
          perform: () => {command_bar_open_visible.value = true;},
        },
        ...(currentID !== null ? (() => {
          const name = t.pathToName(store.requests[currentID].path);
          const isDraft = store.isDraft(currentID);
          return [
            ...(canRun(currentID) ? [{
              label: "Run",
              shortcut: ["Ctrl", "Enter"],
              perform: runFocused,
            }] : []),
            {
              label: isDraft ? `Save current (${name})` : `Rename current (${name})`,
              shortcut: isDraft ? ["Ctrl", "S"] : ["Ctrl", "R"],
              perform: () => renameInit(currentID),
            },
            isDraft ? {
              label: "Duplicate current draft",
              perform: () => {
                if (!(currentID in store.loadedRequests)) {
                  notification("error", "Duplicate failed", {content: "Draft data is not loaded"});
                  return;
                }
                const req = store.loadedRequests[currentID];
                const {id: _id, path: _path, kind: _kind, ...data} = req;
                store.createDraft(req.kind, data);
              },
            } : {
              label: `Duplicate current (${name})`,
              perform: () => store.duplicate(currentID),
            },
            {
              label: isDraft ? "Delete current draft" : `Delete current (${name})`,
              perform: () => store.deleteRequest(currentID),
            },
          ];
        })() : []),
      ],
    },
    ...(hasTab ? [{
      label: "Tabs",
      items: [
        {
          label: "Next tab",
          shortcut: ["Ctrl", "PgDown"],
          perform: () => store.navigateToTab("next"),
        },
        {
          label: "Previous tab",
          shortcut: ["Ctrl", "PgUp"],
          perform: () => store.navigateToTab("prev"),
        },
        {
          label: "Close tab",
          shortcut: ["Ctrl", "W"],
          perform: closeFocused,
        },
        {
          label: "Move tab right",
          shortcut: ["Ctrl", "Shift", "PgDown"],
          perform: () => store.moveTab("right"),
        },
        {
          label: "Move tab left",
          shortcut: ["Ctrl", "Shift", "PgUp"],
          perform: () => store.moveTab("left"),
        },
      ],
    }] : []),
    ...(hasTab ? [{
      label: "Layout",
      items: [
        {
          label: "Move pane to next group",
          shortcut: ["Alt", "→"],
          perform: () => store.movePane("right"),
        },
        {
          label: "Move pane to previous group",
          shortcut: ["Alt", "←"],
          perform: () => store.movePane("left"),
        },
        {
          label: "Move pane to group above",
          shortcut: ["Alt", "↑"],
          perform: () => store.movePane("up"),
        },
        {
          label: "Move pane to group below",
          shortcut: ["Alt", "↓"],
          perform: () => store.movePane("down"),
        },
      ],
    }] : []),
    {
      label: "App",
      items: [
        {
          label: `${sidebarHidden.value ? "Show" : "Hide"} sidebar`,
          shortcut: ["Ctrl", "B"],
          perform: () => sidebarHidden.update(v => !v),
        },
        {
          label: "Command Palette",
          shortcut: ["Ctrl", "Shift", "P"],
          perform: actions.commands,
        },
        {
          label: "Settings",
          shortcut: ["Ctrl", ","],
          perform: () => store.openSettings(),
        },
      ],
    },
  ].flatMap(group => group.items
    .map(item => ({
      label: item.label,
      shortcut: item.shortcut,
      perform: item.perform,
      group: group.label,
    })),
  );
}

const mainCommandPalette = CommandPalette({
  items: getCommandPaletteItems,
  placeholder: "Type a command or search...",
  on: {close: () => {commandBarVisible.value = false;}},
});
commandBarVisible.sub(function*() {
  while (true) mainCommandPalette.visible = yield;
}());

const kindLabel: Record<t.Kind, string> = {
  http: "HTTP request", "http-source": "HTTP source", sql: "SQL query", "sql-source": "SQL source",
  grpc: "gRPC request", redis: "Redis command", jq: "JQ filter", diff: "Diff", md: "Markdown", mcp: "MCP server",
};
const mark = css("flex:none; font:700 12px var(--mono); width:43px;");
const pair = css("display:grid; grid-template-columns:37px 38px; align-items:center; flex:none;", {
  " > :nth-child(2)": "justify-self:center; font:700 11px var(--mono);",
});
function kindMark(kind: t.Kind) {
  const root = pluginsByKind[kind].root("");
  const name = root.badge?.label ?? kind;
  return m("span", {class: mark, style: {color: root.badge?.color}}, name);
}
const newRequestKindPalette = CommandPalette({
  initialSearch: () => draftsFirst ? "Draft " : "",
  items: () => {
    const folder = newFolder;
    newFolder = "";
    return [
      ...Kinds.map(kind => ({
        label: kindLabel[kind],
        keywords: kind,
        prefix: kindMark(kind),
        perform: () => {
          newFolder = folder;
          newRequestKind.value = kind;
        },
      })),
      ...(folder === "" ? [...t.DraftableKinds].map(kind => ({
        label: "Draft " + kindLabel[kind],
        keywords: kind,
        prefix: kindMark(kind),
        perform: () => store.createDraft(kind),
      })) : []),
    ];
  },
  placeholder: "Choose a request type…",
  on: {close: () => {
    command_bar_new_request_kind_visible.value = false;
    draftsFirst = false;
  }},
});
command_bar_new_request_kind_visible.sub(function*() {
  while (true) newRequestKindPalette.visible = yield;
}());

export const getOpenRequestItems = (): Item[] => Object.entries(store.requests)
  .filter(([id]) => !store.isDraft(id))
  .flatMap(([id, preview]) => {
    const {path, kind} = preview;
    const prefix = (child?: HTMLElement | SVGSVGElement) =>
      m("span", {class: pair}, kindMark(kind), child ?? null);
    const parent: Item = {
      label: path,
      name: t.pathToName(path),
      path: path.split("/").slice(0, -1).filter(Boolean).join(" / "),
      keywords: kind,
      prefix: prefix(),
      perform: () => store.selectRequest(id),
    };
    const children = pluginsByKind[kind].root(id).cached?.() ?? [];
    return [parent, ...children.flatMap((item): Item[] => {
      if (item.onOpen === undefined)
        return [];
      const badge = item.badge;
      return [{
        label: item.label,
        path,
        keywords: [kind, item.itemKey, badge?.label].join(" "),
        prefix: prefix(item.section !== undefined ? glyph(item.section, 15) :
        m("span", {style: {color: badge?.color}}, badge?.label ?? "")),
        perform: () => item.onOpen?.(),
      }];
    })];
  });

const openRequestPalette = CommandPalette({
  items: getOpenRequestItems,
  placeholder: "Find a request, table or endpoint…",
  on: {close: () => {command_bar_open_visible.value = false;}},
});
command_bar_open_visible.sub(function*() {
  while (true)
    openRequestPalette.visible = yield;
}());

type Panelka = {
  el: HTMLElement,
};

// Track send handler for the active frame so keyboard shortcuts (Ctrl+Enter) also render results
let activeFrameSend: (() => Promise<void>) | undefined;

const panelkaFactory = (
  container: Container,
  {id}: StateRequest,
): Panelka => {
  const el = container.element;
  const plugin = pluginsByKind[store.requests[id].kind];
  const show_request = signal(true);

  let activeTab: Tab | undefined;
  let closed = false;
  // Send wrapper shared by the frame's Perform button, Ctrl+Enter and the
  // command palette "Run" item: performs and renders the result.
  const onSend = (): Promise<void> => send(id).then(he => {
    if (!closed)
      frame.push_history_entry?.(he);
  }).catch((e: Error) => {
    notification("error", "Could not perform request", {id, error: e});
    if (!closed)
      frame.performError?.(e.message);
  });
  const tab_cleanups: (() => void)[] = [];
  // Layout fires "tab" right after the factory returns, before any "show"/"destroy"
  // on this container, so all three can be assigned here rather than nested.
  let draftStyle_unsub: (() => void) | undefined;
  container.on.tab = (tab: Tab): void => {
    activeTab = tab;
    const tag = sourceBadge(id);
    tab.element.prepend(m("span", {class: tabMark, style: {color: tag.color}}, tag.label));
    for (const modifier of plugin.tabModifiers ?? []) {
      tab_cleanups.push(modifier(tab, {show_request}));
    }

    // Draft tabs carry a pale-gray title and delete their record when closed via
    // the close button. The previews watcher re-styles on every refresh so the
    // title returns to normal color once the draft is saved (renamed to a real
    // path). Deletion is bound to the close button, not the destroy event, so
    // programmatic closes (stale-request cleanup, app teardown) keep the record.
    const syncDraftStyle = () => tab.element.classList.toggle(draftTabClass, store.isDraft(id));
    syncDraftStyle();
    draftStyle_unsub = store.requestsTree.sub(function*() {
      while (true) {
        yield;
        syncDraftStyle();
      }
    }());
    tab.componentItem.tab.closeEl.addEventListener("click", () => {
      if (!store.isDraft(id))
        return;
      store.deleteRequest(id).catch(e => console.error(`Failed to delete draft ${id}`, e));
    });
  };
  container.on.show = () => {
    store.activeComponentID = id;
    activeFrameSend = onSend;
  };
  container.on.destroy = () => {
    closed = true;
    draftStyle_unsub?.();
    for (const cleanup of tab_cleanups)
      cleanup();
    frame_unsub();
    if (store.activeComponentID === id) {
      store.activeComponentID = null;
      activeFrameSend = undefined;
    }
  };
  const frame = plugin.frame({
    el,
    show_request,
    on: {
      update: (patch: Partial<Request>) => update_request(id, patch),
      send: onSend,
    },
  });
  const frame_unsub = () => frame.unmount();
  loadRequest(id).then(r => {
    if (closed)
      return;
    if (r === null) {
      activeTab?.componentItem.close();
      return;
    }
    activeTab?.setTitle(r.path); // TODO: remove, create with ready title straightaway
    frame.loaded(r);
  });
  return {el};
};

// Local type for layout config items with mutable content.
type LayoutConfigNode = {
  type: string,
  content?: LayoutConfigNode[], // TODO: remove this kostyl and do filtering before giving shit to the layout
  componentType?: string,
  componentState?: Record<string, unknown>,
  activeItemIndex?: number,
};

// Remove tabs from layout config whose underlying request/source is missing from the DB,
// and clamp stack activeItemIndex so the layout does not crash on load with an out-of-range index.
function stripStaleTabs(config: LayoutConfig, validIds: Set<string>): void {
  const root = config.root as LayoutConfigNode | undefined;
  if (root === undefined)
    return;
  if (!filterNode(root, validIds))
    config.root = undefined;
}

// Keep a component tab only if the request/source it references still exists.
// Request panes reference their request by id; item viewers (and any other
// component) reference their source request by sourceID.
function isComponentValid(node: LayoutConfigNode, validIds: Set<string>): boolean {
  if (node.componentType === SETTINGS_TAB)
    return true;
  const state = node.componentState;
  if (node.componentType === REQUEST_TAB)
    return state === undefined || validIds.has(String(state["id"]));
  return state !== undefined && validIds.has(String(state["sourceID"]));
}

// Recursively drop stale component tabs and the containers left empty by dropping.
// Returns false when the node itself should be dropped from its parent.
function filterNode(node: LayoutConfigNode, validIds: Set<string>): boolean {
  if (node.type === "component")
    return isComponentValid(node, validIds);

  if (node.content !== undefined) {
    node.content = node.content.filter(child => filterNode(child, validIds));
  }
  if (node.type === "stack") {
    if (node.content === undefined || node.content.length === 0) {
      node.content = undefined;
      return false;
    }
    const idx = node.activeItemIndex ?? 0;
    node.activeItemIndex = clamp(idx, 0, node.content.length - 1);
  }
  return true;
}

export default function(root: HTMLElement) {
  void loadSettings();
  store.fetch().then(() => preApp(root, store));
}

const workspace = css("height:100%; display:grid; grid-template-rows:minmax(0, 1fr) auto;");
const mainArea = css("height:100%; overflow:clip; background:var(--bg); color:var(--ink);");
const emptyState = css("display:flex; height:100%; flex-direction:column; align-items:center; justify-content:center; gap:14px; color:var(--faint);", {
  " button": "display:flex; align-items:center; gap:6px; padding:7px 12px;",
});
const tabMark = css("font:700 10.5px var(--mono); flex:none;");

function preApp(root: HTMLElement, store: Store) {
  const el_empty_state = m("div", {class: emptyState},
    glyph("newFile", 32),
    m("span", {}, "Create a request or open one from the sidebar."),
    NButton({primary: true, on: {click: actions.create}}, glyph("plus", 15), "New request").el,
  );
  const el_layout = m("div", {id: "layoutContainer", class: "h100"});
  const el_main = m("div", {class: mainArea}, el_empty_state, el_layout);
  const explorer = sidebar(actions);
  const split = NSplit(explorer.el, el_main, {direction: "horizontal", sizes: ["260px", "1fr"], snap: 100});
  const app_container = split.element;

  sidebarHidden.sub(function*() {
    while (true) {
      const sidebarHidden = yield;
      split.leftVisible = !sidebarHidden;
    }
  }());

  stripStaleTabs(store.layoutConfig, new Set(Object.keys(store.requests)));

  layout.init(el_layout, store.layoutConfig, {
    [REQUEST_TAB]: (container, state) => panelkaFactory(container, state as StateRequest),
    [SETTINGS_TAB]: container => {
      container.on.tab = tab => tab.element.prepend(glyph("settings", 14));
      settingsView(container);
    },
    ...Object.fromEntries(plugins.flatMap(plugin => Object.entries(plugin.viewers))),
  }, () => {
    update_empty_state();
    updateLocalstorage();
  });

  // Draft tabs that survived restore; live drafts without one are orphans,
  // swept by store.cleanupDrafts right below
  const restoredDraftIDs = Array
    .from(layout.instance?.tabs() ?? [])
    .filter(item => item.componentType === REQUEST_TAB)
    .map(item => (item.toConfig().componentState as StateRequest).id)
    .filter(id => store.isDraft(id));
  store.cleanupDrafts(restoredDraftIDs);
  const shortcuts = shortcutBar(actions, anyModalIsOpen, runFocused, () => {
    const focused = layout.instance?.focusedComponentItem;
    return focused !== undefined && focused.isSome() ? focused.value.element : undefined;
  });
  const update_empty_state = () => {
    const empty = layout.instance?.isEmpty ?? false;
    setDisplay(el_empty_state, empty);
    setDisplay(el_layout, !empty);
    const focused = layout.instance?.focusedComponentItem;
    const tab = focused !== undefined && focused.isSome() ? focused.value : undefined;
    const state = tab?.state as Partial<StateRequest & ViewerState> | undefined;
    explorer.select(state?.id ?? state?.sourceID, state?.itemKey);
    setDisplay(shortcuts.runButton, canRun(state?.id ?? null));
  };
  update_empty_state();

  const inputCreate = NInput({
    on: {
      update: (value: string) => {newRequestName.value = value;},
    },
    style: {width: "100%", boxSizing: "border-box", padding: "0.5em"},
  }).el;
  localKeys(inputCreate).bind("enter", () => {create();});
  const modalCreate = NModal({
    title: "Create request",
    text: {positive: "Create", negative: "Cancel"},
    on: {
      close: createCancel,
      positive_click: create,
      negative_click: createCancel,
      show: () => {
        inputCreate.focus();
        inputCreate.setSelectionRange(newFolder.length, inputCreate.value.length);
        newFolder = "";
      },
    },
  }, inputCreate);
  const inputFolder = NInput({placeholder: "Folder path", style: {width: "100%"}}).el;
  const next = () => {
    const name = inputFolder.value.trim().replace(/\/+$/, "");
    if (name === "") {
      folderVisible.value = false;
      return;
    }
    newFolder = name + "/";
    folderVisible.value = false;
    actions.create();
  };
  const cancel = () => {folderVisible.value = false;};
  const folderModal = NModal({
    title: "New folder",
    text: {positive: "Choose request type", negative: "Cancel"},
    on: {close: cancel, positive_click: next, negative_click: cancel, show: () => inputFolder.focus()},
  }, inputFolder, m("p", {style: {marginTop: "8px", color: "var(--faint)"}}, "The folder appears with its first request."));
  localKeys(inputFolder).bind("enter", next);
  folderVisible.sub(function*() {
    while (true) {
      const value = yield;
      inputFolder.value = "";
      folderModal.display = value;
    }
  }());
  const inputRename = NInput({
    on: {update: (value: string) => {renameValue.value = value;}},
    style: {width: "100%", boxSizing: "border-box", padding: "0.5em"},
  }).el;
  const modalRename = NModal({
    title: "Rename request",
    text: {positive: "Rename", negative: "Cancel"},
    on: {
      close: renameCancel,
      positive_click: rename,
      negative_click: renameCancel,
      show: () => {
        inputRename.value = store.requests[requireNonNull(renameID.value)].path;
        inputRename.focus();
      },
    },
  }, inputRename);
  newRequestKind.sub(function*() {
    while (true) {
      const newRequestKind = yield;
      if (newRequestKind === undefined) {
        modalCreate.display = false;
        continue;
      }

      if (!modalCreate.display) {
        const paths = new Set(Object.values(store.requests).map(request => request.path));
        const base = newFolder + "Untitled";
        let newName = base;
        for (let n = 2; paths.has(newName); n++)
          newName = base + " " + String(n);
        inputCreate.value = newName;
        newRequestName.value = newName;
        modalCreate.display = true;
      }
    }
  }());
  renameID.sub(function*() {
    while (true) {
      const renameID = yield;
      if (renameID === undefined) {
        modalRename.display = false;
        continue;
      }

      inputRename.value = store.requests[renameID].path;
      modalRename.display = true;
    }
  }());

  document.body.appendChild(globalDropdown.el);
  el_layout.addEventListener("contextmenu", event => {
    const el = (event.target as Element).closest(".lm_tab");
    if (el === null)
      return;
    const item = Array.from(layout.instance?.tabs() ?? []).find(c => c.tab.element === el);
    if (item === undefined)
      return;
    event.preventDefault();
    const id = (item.state as Partial<StateRequest> | undefined)?.id;
    const menu = (label: string, icon: Parameters<typeof glyph>[0], click: () => void) =>
      renderOption({key: label, label, icon: glyph(icon, 14), on: {click}});
    const eye = el.querySelector<HTMLElement>("[title='Hide request'], [title='Show request']");
    const peers = item.parent?.children.filter(c => c !== item && c.componentType === REQUEST_TAB && !store.isDraft((c.state as StateRequest).id)) ?? [];
    globalDropdown.show([event.clientX, event.clientY], [
      ...(eye === null ? [] : [menu(eye.title, "sidebar", () => eye.click())]),
      ...(id !== undefined && sourceRefreshable(id) ? [menu("Refresh", "refresh", () => sourceRefresh(id))] : []),
      menu("Close tab", "x", () => item.tab.closeEl.click()),
      ...(peers.length > 0 ? [menu("Close other saved tabs", "collapse", () => {
        for (const other of peers)
          other.tab.closeEl.click();
      })] : []),
    ]);
  });

  const bind = appKeys(anyModalIsOpen);
  bind("ctrl+k", actions.commands);
  bind("ctrl+shift+p", () => commandBarVisible.update(v => !v));
  bind("ctrl+p", () => command_bar_open_visible.update(v => !v));
  bind("ctrl+n", () => {command_bar_new_request_kind_visible.value = true;});
  bind("ctrl+b", () => sidebarHidden.update(v => !v));
  bind("ctrl+,", () => store.openSettings());
  bind("ctrl+r", () => {
    const currentID = store.requestID();
    if (currentID === null)
      return;
    renameInit(currentID);
  });
  bind("ctrl+s", () => {
    const currentID = store.requestID();
    if (currentID === null || !(currentID in store.requests) || !store.isDraft(currentID))
      return;
    // Saving a draft is a rename: the backend demotes it to a stored request
    renameInit(currentID);
  });
  bind("esc", () => {
    if (folderVisible.value) {cancel(); return;}
    if (commandBarVisible.value || command_bar_new_request_kind_visible.value || command_bar_open_visible.value)
      return;
    if (newRequestName.value === undefined && renameID.value === undefined)
      return;
    renameCancel();
    createCancel();
  }, () => false);
  bind("ctrl+enter", runFocused);
  bind("ctrl+w", closeFocused);
  bind("ctrl+pagedown", () => store.navigateToTab("next"));
  bind("ctrl+pageup", () => store.navigateToTab("prev"));
  bind("ctrl+shift+pagedown", () => store.moveTab("right"));
  bind("ctrl+shift+pageup", () => store.moveTab("left"));
  for (let i = 0; i < 9; i++) {
    bind(`ctrl+${i+1}`, () => store.selectPaneByIndex(i));
    bind(`alt+${i+1}`, () => store.selectTabByIndex(i));
  }
  for (const direction of ["right", "left", "up", "down"] as const)
    bind(`alt+${direction}`, () => store.movePane(direction));

  root.append(m("div",
    {
      class: workspace,
    },
    modalCreate.element,
    modalRename.element,
    mainCommandPalette.el,
    newRequestKindPalette.el,
    folderModal.element,
    openRequestPalette.el,
    app_container,
    shortcuts.footer,
  ));
};
