import * as t from "@/types.ts";
import {NTree, TreeOption, treeLabelClass} from "../components/dataview.ts";
import {NScrollbar} from "../components/layout.ts";
import {store} from "../store.ts";
import {m, signal} from "../lib/utils.ts";
import {useLocalStorage} from "../lib/localStorage.ts";
import {css} from "../lib/styles.ts";
import {changed} from "../plugins/cache.ts";
import {glyph} from "../components/icons.ts";
import {parseVirtualKey} from "../plugins/item.ts";
import {sourceBadge, sourceChildren, sourceIsLoading, sourceResolve} from "../plugins/source.ts";
import {dropToMove} from "./drop.ts";
import {showContextMenu} from "./contextMenu.ts";

const expandedKeys = useLocalStorage<string[]>("expanded-keys", []);
const expandedKeysSignal = signal(expandedKeys.value);
expandedKeysSignal.sub(function*() {
  while (true) {
    const keys = yield;
    expandedKeys.value = keys;
  }
}());

function drag(drop: {
  node: TreeOption,
  dragNode: TreeOption,
  dropPosition: "before" | "inside" | "after",
}): void {
  // Virtual rows are neither draggable nor drop targets (enforced by NTree);
  // this keeps the contract explicit at the boundary
  if (parseVirtualKey(drop.dragNode.key).isSome() || parseVirtualKey(drop.node.key).isSome())
    return;
  const move = dropToMove(store.requests, store.requestsTree.value, drop);
  if (move === undefined)
    return;
  // Reveal the moved item's new location before the fetch-driven rebuild
  if (move.expand.length !== 0) {
    const keys = new Set(expandedKeysSignal.value);
    for (const dir of move.expand)
      keys.add(dir);
    expandedKeysSignal.value = [...keys];
  }
  store.move(move.drag, move.toDir, move.order, move.renames);
}

const pulseClass = css.raw(` {
  animation: pulse 1.5s infinite;
  @media (prefers-reduced-motion: reduce) {
    animation: none;
  }
}
@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.5; }
}`);

const marker = css("flex:none; width:44px; font:700 12.5px/1.1 var(--mono); letter-spacing:-.25px;");
const requestLabel = css("display:flex; align-items:center; min-width:0; gap:5px; height:100%;", {
  " > span:nth-child(2)": "white-space:nowrap; overflow:clip; text-overflow:ellipsis;",
  "::after": "font:700 12.5px/1.1 var(--mono); letter-spacing:-.25px; margin-left:-5px;",
  ":is(.extensions *)": "gap:0;",
  ":is(.extensions *)::after": "content:attr(data-extension); color:var(--marker); margin:0;",
  [`:is(.extensions *) .${marker}`]: "display:none;",
});
const method = css("font:650 11.5px var(--mono); min-width:36px;");

export function createTreeView() {
  let selected: string | undefined;
  let selectedItem: string | undefined;
  let current: HTMLElement | undefined;
  const syncSelection = (id?: string, itemKey?: string) => {
    selected = id;
    selectedItem = itemKey;
    current?.removeAttribute("aria-current");
    current = id === undefined ? undefined : Array.from(treeContainer.querySelectorAll<HTMLElement>("[role=treeitem]")).find(el => {
      if (itemKey === undefined)
        return el.dataset["key"] === id;
      return el.dataset["itemKey"] === itemKey && parseVirtualKey(el.dataset["key"] ?? "").map(v => v.sourceID === id).getOr(false);
    });
    current?.setAttribute("aria-current", "true");
  };
  // flexGrow fills the pane with the (NTree-owned) root drop zone even when
  // the tree is short; minHeight 0 keeps the scrollbar shrinking in flex
  const treeContainer = m("div", {style: {minHeight: "0", flexGrow: "1"}});
  const scrollContainer = NScrollbar();
  treeContainer.replaceChildren(scrollContainer);

  function updateTree() {
    const requestsTree = store.requestsTree.value;
    const expandedSet = new Set(expandedKeysSignal.value);

    const data = (() => {
      // Children render in the order List() emitted (manual order plus
      // name-sorted fallback); dir keys are full paths, so same-named dirs in
      // different parents keep distinct expanded keys
      const mapper = (tree: t.Tree, prefix: string): TreeOption[] => tree.entries.map((entry): TreeOption => {
        if (entry.kind === "dir") {
          const key = prefix === "" ? entry.name : prefix + "/" + entry.name;
          return {
            key,
            label: entry.name,
            children: mapper(entry.tree, key),
          };
        }
        // Children of source requests materialize lazily along expanded
        // paths (their listing thunks fetch when stale); kinds without
        // source items keep children unset
        const id = entry.id;
        const children = sourceChildren(id, expandedSet);

        return {
          key: id,
          source: children !== undefined,
          label: t.pathToName(store.requests[id].path),
          ...(children !== undefined ? {children} : {}),
          loading: sourceIsLoading(id),
        };
      });
      return mapper(requestsTree, "");
    })();

    const focused = document.activeElement;
    const focusKey = focused instanceof HTMLElement && treeContainer.contains(focused) ? focused.dataset["key"] : undefined;
    scrollContainer.replaceChildren(NTree({
      defaultExpandedKeys: expandedKeysSignal.value,
      data,
      on: {
        "update:expanded-keys": (keys: string[]) => {
          // Rebuilding happens in the expandedKeysSignal subscription below;
          // materializing the newly expanded paths fires their listing fetches
          expandedKeysSignal.value = keys;
        },
        drop: drag,
        context_menu: (option: TreeOption, event: MouseEvent) => {
          showContextMenu(option.key, event);
        },
        click: (v: TreeOption) => {
          const id = v.key;

          if (v.disabled ?? false) return;

          const virtual = parseVirtualKey(id);
          if (virtual.isSome()) {
            const {kind, sourceID, segments} = virtual.value;
            if (kind === "loading" || kind === "empty")
              return;
            sourceResolve(sourceID, segments);
          } else {
            store.selectRequest(id);
          }
        },
      },
      render: option => {
        const label = m("span", {class: treeLabelClass}, option.label);
        const virtual = parseVirtualKey(option.key);
        if (virtual.isSome()) {
          if (virtual.value.kind === "loading")
            label.classList.add(pulseClass);
          return [
            option.section !== undefined && option.itemKey === undefined ? glyph(option.section) : null,
            option.tag === undefined ? null : m("span", {class: method, style: {color: option.tag.color}}, option.tag.label),
            label,
          ];
        }
        if (!(option.key in store.requests))
          return label;
        const tag = sourceBadge(option.key);
        const style = {color: tag.color};
        const result = m("span", {class: [requestLabel, option.loading === true ? pulseClass : null]},
          m("span", {class: marker, style}, tag.label),
          m("span", {}, option.label),
        );
        result.dataset["extension"] = "." + tag.label.toLowerCase();
        result.style.setProperty("--marker", tag.color);
        return result;
      },
    }));
    syncSelection(selected, selectedItem);
    if (focusKey !== undefined)
      Array.from(scrollContainer.querySelectorAll<HTMLElement>("[role=treeitem]")).find(el => el.dataset["key"] === focusKey)?.focus({preventScroll: true});
  }

  changed.sub(function*() {while (true) { yield; updateTree(); }}());

  store.requestsTree.sub(function*() {
    while (true) {
      yield;
      // Rebuilding also refreshes expanded source listings: their listing
      // thunks fetch when stale during materialization (e.g. on app startup)
      updateTree();
    }
  }());
  expandedKeysSignal.sub(function*() {while (true) { yield; updateTree(); }}());

  return {
    el: treeContainer,
    collapse: () => {expandedKeysSignal.value = [];},
    select: (id?: string, itemKey?: string) => {
      if (selected !== id || selectedItem !== itemKey)
        syncSelection(id, itemKey);
    },
  };
}
