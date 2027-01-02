import {none, Option, some} from "@/option.ts";
import {clamp, m, setDisplay} from "../lib/utils.ts";
import {JSONValue} from "@/types.ts";
import {ItemConfig, REQUEST_TAB} from "./types.ts";
import {glyph} from "../components/icons.ts";
import {cls} from "./styles.ts";

// Manager contract the item classes are built against. Declared here rather
// than imported from manager.ts because the import-cycle gate counts
// type-only imports as edges; LayoutManager satisfies it structurally.
export interface ManagerOps {
  registerHit(el: HTMLElement, hit: Hit): void,
  unregisterHit(el: HTMLElement): void,
  placeTab(item: ComponentItem, stack: Stack, index: number): void,
  invokeFactory(item: ComponentItem): void,
  notifyChanged(): void,
  removeEmpty(item: Stack | RowCol): void,
  collapse(rc: RowCol): void,
  removeItem(item: ComponentItem): void,
  startSplitterDrag(rc: RowCol, index: number, e: MouseEvent, el: HTMLElement): void,
  focusedComponentItem: Option<ComponentItem>,
}

// Manager contract consumed by pane factories and plugins (renderer/plugins/types.ts).
// Lives here rather than in types.ts: Tab.componentItem references the
// ComponentItem class declared below, and types.ts is imported by this
// module, so it cannot import the class back without a cycle.
export type Container = {
  readonly element: HTMLElement,
  on: {
    tab: (tab: Tab) => void,
    show: () => void,
    destroy: () => void,
  },
};

export type Tab = {
  readonly element: HTMLElement,
  readonly componentItem: ComponentItem,
  setTitle(title: string): void,
};

export type Hit =
  | {kind: "stack", stack: Stack}
  | {kind: "rowcol", rc: RowCol}
  | {kind: "tab", stack: Stack, tabEl: HTMLElement | undefined}
;

export class TabImpl implements Tab {
  readonly element: HTMLElement;
  readonly componentItem: ComponentItem;
  private readonly titleEl: HTMLElement;
  basename = "";
  readonly closeEl: HTMLElement;

  constructor(item: ComponentItem, title: string) {
    this.componentItem = item;
    this.titleEl = m("div", {class: cls.tabTitle});
    this.closeEl = m("div", {class: cls.tabClose, title: "Close tab"}, "×");
    this.element = m("div", {class: `${cls.tab} ${cls.tabHover}`}, this.titleEl, this.closeEl);
    this.setTitle(title);
    this.element.addEventListener("auxclick", e => {
      if (e.button === 1) {
        e.preventDefault();
        this.closeEl.click();
      }
    });
  }

  setTitle(title: string): void {
    const slash = this.componentItem.componentType === REQUEST_TAB ? title.lastIndexOf("/") : title.indexOf("/");
    this.basename = title.slice(slash + 1);
    this.element.title = title;
    if (slash > 0 && slash < title.length - 1)
      this.titleEl.replaceChildren(m("span", {class: cls.tabPath}, title.slice(0, slash + 1)), title.slice(slash + 1));
    else
      this.titleEl.textContent = title;
    this.componentItem.title = title;
    if (this.componentItem.hasTab)
      this.componentItem.parent?.updatePaths();
  }
}

export class ComponentItem {
  readonly componentType: string;
  title: string;
  readonly state: JSONValue | undefined;
  parent: Stack | undefined;
  readonly element: HTMLElement;
  readonly container: Container;
  tab!: TabImpl; // set once on first placement
  hasTab = false;
  readonly manager: ManagerOps;
  readonly contentItems: readonly ComponentItem[] = [];
  factoryInvoked = false;

  constructor(
    manager: ManagerOps,
    parent: Stack,
    type: string,
    title: string,
    state: JSONValue | undefined,
  ) {
    this.manager = manager;
    this.parent = parent;
    this.componentType = type;
    this.title = title;
    this.state = state;
    this.element = m("div", {class: cls.item});
    setDisplay(this.element, false);
    this.container = {
      element: this.element,
      on: {tab: () => {}, show: () => {}, destroy: () => {}},
    };
  }

  toConfig(): ItemConfig & {type: "component"} {
    return {
      type: "component",
      title: this.title,
      componentType: this.componentType,
      componentState: this.state,
    };
  }

  remove(): void {
    this.manager.removeItem(this);
  }

  close(): void {
    this.remove();
  }
}

export class Stack {
  parent: RowCol | null;
  readonly element: HTMLElement;
  readonly header: HTMLElement;
  private readonly resize: ResizeObserver;
  private readonly updateJumps: () => void;
  readonly itemsEl: HTMLElement;
  children: ComponentItem[] = [];
  activeIndex = 0;
  readonly manager: ManagerOps;

  constructor(manager: ManagerOps) {
    this.manager = manager;
    this.parent = null;
    this.element = m("div", {class: cls.stack});
    this.header = m("div", {class: cls.header});
    this.itemsEl = m("div", {class: cls.items});
    const jump = (first: boolean) => m("button", {
      class: cls.jump, title: first ? "First tab" : "Last tab",
      style: first ? {left: "0"} : {right: "0"},
      onclick: () => {this.header.scrollLeft = first ? 0 : this.header.scrollWidth;},
    }, glyph(first ? "left" : "right"));
    const left = jump(true);
    const right = jump(false);
    this.updateJumps = () => {
      const {scrollLeft, scrollWidth, clientWidth} = this.header;
      left.hidden = scrollLeft < 1;
      right.hidden = scrollLeft + clientWidth >= scrollWidth - 1;
    };
    this.header.addEventListener("scroll", this.updateJumps);
    this.resize = new window.ResizeObserver(this.updateJumps);
    this.resize.observe(this.header);
    this.element.append(m("div", {class: cls.tabRow}, this.header, left, right), this.itemsEl);
    this.manager.registerHit(this.element, {kind: "stack", stack: this});
    this.manager.registerHit(this.header, {kind: "tab", stack: this, tabEl: undefined});
  }

  get contentItems(): ComponentItem[] {
    return this.children;
  }

  addChild(item: ComponentItem, index: number = this.children.length): void {
    const clamped = clamp(index, 0, this.children.length);
    this.children.splice(clamped, 0, item);
    item.parent = this;
    this.manager.placeTab(item, this, clamped);
    this.itemsEl.append(item.element);
    this.manager.invokeFactory(item);
    if (this.children.length === 1) {
      this.activeComponentItem = item;
    }
    this.manager.notifyChanged();
  }

  removeChild(item: ComponentItem): void {
    const idx = this.children.indexOf(item);
    if (idx === -1) {
      return;
    }
    this.children.splice(idx, 1);
    this.manager.unregisterHit(item.tab.element);
    item.tab.element.remove();
    item.element.remove();
    item.container.on.destroy();

    if (this.children.length === 0) {
      this.manager.removeEmpty(this);
      return;
    }
    if (idx <= this.activeIndex) {
      this.activeIndex = Math.max(0, this.activeIndex - 1);
    }
    this.renderActive();
    this.manager.notifyChanged();
  }

  set activeComponentItem(item: ComponentItem) {
    const idx = this.children.indexOf(item);
    if (idx === -1) {
      return;
    }
    this.activeIndex = idx;
    this.renderActive();
    this.manager.focusedComponentItem = some(item);
    item.container.on.show();
    this.manager.notifyChanged();
  }

  get activeComponentItem(): Option<ComponentItem> {
    return this.activeIndex >= 0 && this.activeIndex < this.children.length ? some(this.children[this.activeIndex]) : none;
  }

  updatePaths(): void {
    const names = this.children.map(c => c.tab.basename);
    const seen = new Set<string>();
    const duplicate = new Set<string>();
    for (const name of names) {
      if (seen.has(name))
        duplicate.add(name);
      seen.add(name);
    }
    for (const [index, child] of this.children.entries())
      child.tab.element.toggleAttribute("data-duplicate", duplicate.has(names[index]));
  }

  renderActive(): void {
    this.updatePaths();
    for (let i = 0; i < this.children.length; i++) {
      const c = this.children[i];
      const active = i === this.activeIndex;
      setDisplay(c.element, active);
      c.tab.element.classList.toggle(cls.tabActive, active);
    }
    const current = this.children.at(this.activeIndex);
    if (current !== undefined && this.header.scrollWidth > this.header.clientWidth)
      current.tab.element.scrollIntoView({block: "nearest", inline: "nearest"});
    this.updateJumps();
  }

  toConfig(): ItemConfig {
    return {
      type: "stack",
      content: this.children.map(c => c.toConfig()),
      activeItemIndex: this.activeIndex,
    };
  }

  destroy(): void {
    this.resize.disconnect();
    this.manager.unregisterHit(this.element);
    this.manager.unregisterHit(this.header);
    for (const c of [...this.children]) {
      this.manager.unregisterHit(c.tab.element);
      c.container.on.destroy();
    }
    this.children = [];
    this.element.remove();
  }
}

export class RowCol {
  parent: RowCol | null;
  readonly element: HTMLElement;
  children: ContentItem[] = [];
  readonly horizontal: boolean;
  weights: number[] = [];
  readonly manager: ManagerOps;

  constructor(manager: ManagerOps, horizontal: boolean) {
    this.manager = manager;
    this.parent = null;
    this.horizontal = horizontal;
    this.element = m("div", {class: horizontal ? cls.row : cls.column});
    this.manager.registerHit(this.element, {kind: "rowcol", rc: this});
  }

  get contentItems(): ContentItem[] {
    return this.children;
  }

  addChild(item: ContentItem, index: number = this.children.length, weight?: number): void {
    const clamped = clamp(index, 0, this.children.length);
    this.children.splice(clamped, 0, item);
    this.weights.splice(clamped, 0, weight ?? 1);
    (item as {parent: RowCol | null}).parent = this;
    this.render();
    this.manager.notifyChanged();
  }

  removeChild(item: ContentItem): void {
    const idx = this.children.indexOf(item);
    if (idx === -1) {
      return;
    }
    this.children.splice(idx, 1);
    this.weights.splice(idx, 1);
    this.manager.unregisterHit(item.element);
    if (this.children.length === 0) {
      this.manager.removeEmpty(this);
      return;
    }
    if (this.children.length === 1) {
      this.manager.collapse(this);
      return;
    }
    this.render();
    this.manager.notifyChanged();
  }

  render(): void {
    this.element.replaceChildren();
    for (let i = 0; i < this.children.length; i++) {
      const child = this.children[i] as {element: HTMLElement};
      this.element.append(child.element);
      if (i < this.children.length - 1) {
        this.element.append(this.makeSplitter(i));
      }
    }
    this.applyFlex();
  }

  // Update children flex sizes without rebuilding the DOM. Used in the
  // splitter drag hot path, where a rebuild would discard the dragged
  // splitter element (losing its active class) and recreate all children.
  applyFlex(): void {
    const sum = this.weights.reduce((a, b) => a + b, 0);
    const total = sum === 0 ? 1 : sum;
    for (let i = 0; i < this.children.length; i++) {
      this.children[i].element.style.flex = `${this.weights[i] / total} 1 0`;
    }
  }

  private makeSplitter(index: number): HTMLElement {
    const splitter = m("div", {class: this.horizontal ? cls.splitter.v : cls.splitter.h});
    splitter.addEventListener("mousedown", e => {
      e.preventDefault();
      this.manager.startSplitterDrag(this, index, e, splitter);
    });
    return splitter;
  }

  toConfig(): ItemConfig {
    const sum = this.weights.reduce((a, b) => a + b, 0);
    const total = sum === 0 ? 1 : sum;
    const content: ItemConfig[] = this.children.map((child, i) => {
      const cfg = child.toConfig();
      const pct = (this.weights[i] / total) * 100;
      if (this.horizontal) {
        cfg.width = pct;
      } else {
        cfg.height = pct;
      }
      return cfg;
    });
    return {type: this.horizontal ? "row" : "column", content};
  }

  destroy(): void {
    this.manager.unregisterHit(this.element);
    for (const child of [...this.children]) {
      (child as {destroy?: () => void}).destroy?.();
    }
    this.children = [];
    this.element.remove();
  }
}

export type ContentItem = Stack | RowCol | ComponentItem;
