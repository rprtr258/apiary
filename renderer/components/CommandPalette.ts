import {localKeys} from "../lib/keys.ts";
import {m, DOMNode, setDisplay, clone} from "../lib/utils.ts";
import {css} from "../lib/styles.ts";
import {glyph, KeyESC, KeyDown, KeyUp, KeyEnter} from "./icons.ts";

export const styles = {
  overlay: css(`
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background-color: color-mix(in srgb, var(--bg) 40%, transparent);
    backdrop-filter: blur(3px);
    z-index: 1000;
    display: flex;
    flex-direction: column;
    box-sizing: border-box;
    align-items: center;
    padding-top: clamp(16px,11vh,100px);
  `),
  modal: css(`
    width: 600px;
    max-width: 90vw;
    max-height: 84dvh;
    overflow: clip;
    background-color: var(--pane);
    border: 1px solid var(--hair);
    border-radius: 5px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.25);
    display: flex;
    flex-direction: column;
  `),
  header: css(`
    display: flex;
    flex: none;
    align-items:center;
    color:var(--faint);
    padding-left:14px;
    border-bottom: 1px solid var(--hair);
  `),
  input: css(`
    width: 100%;
    font: inherit;
    padding: 0 10px;
    height:44px;
    font-size:14px;
    background: transparent;
    border: none;
    border-radius: 0;
    color: var(--ink);
    outline: none;
  `),
  body: css(`
    flex: 1 1 auto;
    overflow-y: auto;
    min-height: 0;
  `),
  item: css(`
    padding: 0 14px;
    min-height:33px;
    cursor: pointer;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;

    &:hover {
      background-color: var(--sel);
    }
  `),
  itemSelected: css(`
    background-color: var(--sel);
  `),
  itemContent: css(`
    flex: 1;
    display: flex;
    align-items: center;
    gap: 12px;
    overflow: clip;
    white-space: nowrap;
  `),
  itemGroup: css("flex:none; min-width:5em; color:var(--faint); font-size:12px; font-weight:550;"),
  itemLabel: css(`
    color: var(--ink);
    font-size: 13px;
    overflow:clip;
    text-overflow:ellipsis;
    flex-grow: 1;
  `),
  itemShortcut: css(`
    display: flex;
    align-items: center;
    gap: 2px;
  `),
  shortcutSeparator: css(`
    color: var(--faint);
    font-size: 12px;
  `),
  shortcutKey: css(`
    padding: 1px 4px;
    background-color: var(--bg2);
    border: 1px solid var(--hair);
    border-radius: 3px;
    color: var(--ink);
    font-size: 11px;
    font-family: monospace;
  `),
  footer: css(`
    padding: 7px 14px;
    display: flex;
    flex:none;
    gap: 16px;
    border-top: 1px solid var(--hair);
    & > :last-child {margin-left:auto;}
  `),
  footerItem: css(`
    display: flex;
    align-items: center;
    gap: 6px;
  `),
  footerKey: css(`
    padding: 1px 4px;
    background-color: var(--bg);
    border: 1px solid var(--hair);
    border-radius: 3px;
    color: var(--ink);
    font-size: 11px;
    font-family: monospace;
  `),
  footerLabel: css(`
    color: var(--faint);
    font-size: 12px;
  `),
};

export type Item = {
  label: string,
  name?: string,
  path?: string,
  keywords?: string,
  shortcut?: string[],
  group?: string,
  prefix?: DOMNode,
  perform: () => void,
};

const itemPath = css("color:var(--faint); font-size:11.5px; overflow:clip; text-overflow:ellipsis; max-width:42%; flex:none;");

type ItemProps = {
  item: Item,
  on: {select?: () => void},
};

type ItemComponent = ReturnType<typeof Item>;

function Item({item, on}: ItemProps) {
  const group = item.group === undefined ? null : m("span", {class: styles.itemGroup}, item.group + ":");
  const shortcut =
    item.shortcut !== undefined && item.shortcut.length > 0 ?
        m("div",
          {class: styles.itemShortcut},
          item.shortcut.flatMap((key, i) => [
            i > 0 ?  m("span", {class: styles.shortcutSeparator}, "+") : null,
            m("kbd", {class: styles.shortcutKey}, key),
          ]),
        ) : null;
  const el = m("div",
    {
      class: styles.item,
      tabIndex: 0,
      onclick: on.select,
    },
    m("div",
      {class: styles.itemContent},
      item.prefix ?? null,
      group,
      m("div", {class: styles.itemLabel, title: item.label}, item.name ?? item.label),
      item.path === undefined ? null : m("small", {class: itemPath, title: item.path}, item.path),
      shortcut,
    ),
  );
  return {
    el,
    set selected(value: boolean) {
      el.classList.toggle(styles.itemSelected, value);
    },
  };
}

const styleEmpty = css(`
  padding: 32px;
  text-align: center;
  color: var(--faint);
  font-style: italic;
`);

function Empty() {
  return m("div", {class: styleEmpty}, "No results found.");
}

export function Footer() {
  return m("div", {class: styles.footer},
    m("div", {class: styles.footerItem},
      m("kbd", {class: styles.footerKey}, clone(KeyEnter)),
      m("span", {class: styles.footerLabel}, "Select"),
    ),
    m("div", {class: styles.footerItem},
      m("kbd", {class: styles.footerKey}, clone(KeyDown)),
      m("kbd", {class: styles.footerKey}, clone(KeyUp)),
      m("span", {class: styles.footerLabel}, "Navigate"),
    ),
    m("div", {class: styles.footerItem},
      m("kbd", {class: styles.footerKey}, clone(KeyESC)),
      m("span", {class: styles.footerLabel}, "Close"),
    ),
  );
}

type Props = {
  initialSearch?: () => string,
  placeholder?: string,
  items: () => Item[],
  on: {
    close: () => void,
  },
};

export function CommandPalette(props: Props) {
  let searchValue = "";
  let selectedIndex = 0;

  let items: Item[] = [];
  let filteredIndexes: number[] = [];
  let itemElements: ItemComponent[] = [];
  const elEmpty = Empty();

  const input = m("input", {
    type: "text",
    class: styles.input,
    placeholder: props.placeholder ?? "Type a command or search...",
    autofocus: true,
    value: searchValue,
    oninput: (e: Event) => {
      searchValue = (e.target as HTMLInputElement).value;
      selectedIndex = 0;
      updateFilter();
      updateSelection();
    },
    onblur: (e: FocusEvent) => {
      if (!document.hasFocus())
        return;

      const relatedTarget = e.relatedTarget as HTMLElement | null;
      if (relatedTarget !== null && modalContent.contains(relatedTarget)) {
        return;
      }

      props.on.close();
    },
  });
  const listContainer = m("div", {class: styles.body});
  const modalContent = m("div",
    {
      class: styles.modal,
    },
    m("div", {class: styles.header}, glyph("search", 17), input),
    elEmpty,
    listContainer,
    Footer(),
  );

  const el = m("div", {
    class: styles.overlay,
    onclick: (e: MouseEvent) => {
      if (e.target === el) {
        props.on.close();
      }
    },
  }, modalContent);

  function updateFilter(): void {
    const words = searchValue.toLowerCase().trim().split(/\s+/);
    filteredIndexes = [];
    for (const [i, item] of items.entries()) {
      const text = [item.label, item.group === undefined ? "" : item.group + ":", item.path, item.keywords].join(" ").toLowerCase();
      const matches = words.every(word => text.includes(word));
      if (matches)
        filteredIndexes.push(i);
      setDisplay(itemElements[i].el, matches);
    }

    setDisplay(elEmpty, filteredIndexes.length === 0);
  }
  function updateSelection(): void {
    if (filteredIndexes.length === 0)
      return;

    selectedIndex = selectedIndex % filteredIndexes.length;

    for (const [i, element] of itemElements.entries()) {
      element.selected = i === filteredIndexes[selectedIndex];
    }

    const selectedElement = itemElements[filteredIndexes[selectedIndex]].el;
    selectedElement.scrollIntoView({block: "nearest", behavior: "smooth"});
  }

  const keys = localKeys(modalContent);
  keys.bind("esc", e => {
    e.preventDefault();
    props.on.close();
  });
  keys.bind(["down", "up"], (e, key) => {
    e.preventDefault();
    const count = filteredIndexes.length;
    if (count > 0) {
      selectedIndex = (selectedIndex + (key === "down" ? 1 : -1) + count) % count;
      updateSelection();
    }
  });
  keys.bind("enter", e => {
    e.preventDefault();
    if (filteredIndexes.length > 0)
      selectItem(items[filteredIndexes[selectedIndex]]);
  });

  function selectItem(item: Item): void {
    props.on.close();
    item.perform();
  }

  return {
    el,
    set visible(value: boolean) {
      setDisplay(el, value);
      if (value) {
        searchValue = props.initialSearch?.() ?? "";
        input.value = searchValue;
        selectedIndex = 0;
        input.focus();

        items = props.items();
        itemElements = items.map(item => Item({
          item,
          on: {select: () => selectItem(item)},
        }));
        listContainer.replaceChildren(...itemElements.map(item => item.el));
        updateFilter();
        updateSelection();
      }
    },
  };
}
