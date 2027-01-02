import {appKeys} from "../lib/keys.ts";
import {css} from "../lib/styles.ts";
import {m} from "../lib/utils.ts";

const bar = css("display:none; align-items:stretch; background:var(--bg2); border-top:1px solid var(--hair); min-height:26px;", {
  ":is(.shortcuts *)": "display:flex;",
  " button": "display:flex; align-items:center; gap:6px; padding:2px 9px; color:var(--ink); font:inherit; font-size:12px; background:none; border:none; cursor:pointer;",
  " button:hover": "background:var(--sel);",
  " kbd": "color:var(--accent); font:650 11.5px var(--mono);",
  " button:first-child": "background:var(--accent); color:var(--accent-ink);",
  " button:first-child kbd": "color:inherit;",
});

export function shortcutBar(
  actions: {search: () => void, create: () => void, commands: () => void},
  blocked: () => boolean,
  run: () => void,
  activePane: () => HTMLElement | undefined,
) {
  const footer = m("footer", {class: bar});
  let choosing = false;
  const focusTree = () => {
    const current = document.querySelector<HTMLElement>("aside [aria-current=true]");
    (current ?? document.querySelector<HTMLElement>("aside [role=treeitem]:not([aria-disabled=true])"))?.focus();
  };
  const focusEditor = () => {
    const pane = activePane();
    if (pane === undefined)
      return;
    const target = Array.from(pane.querySelectorAll<HTMLElement>("[contenteditable=true], input, select"))
      .find(el => el.getClientRects().length > 0 && !el.matches(":disabled"));
    target?.focus();
  };
  const cycle = () => document.activeElement?.closest("aside") === null ? focusTree() : focusEditor();
  const button = (key: string, label: string, onclick: () => void) =>
    m("button", {onclick}, m("kbd", {}, key), label);
  const runButton = button("Ctrl ↵", "Run", run);
  const items = [
    ["T", "Tree", focusTree], ["E", "Editor", focusEditor], ["N", "New", actions.create],
    ["P", "Open", actions.search], ["K", "Commands", actions.commands],
  ] as const;
  const select = (action: () => void) => {
    show(false);
    action();
  };
  function show(value: boolean) {
    choosing = value;
    footer.replaceChildren(...(choosing ? [
      button("Esc", "Back", () => show(false)),
      ...items.map(([key, label, action]) => button(key, label, () => select(action))),
    ] : [
      button("Space", "Actions", () => show(true)),
      button("F6", "Focus", cycle),
      button("Ctrl P", "Open", actions.search),
      runButton,
    ]));
  }
  show(false);

  const enabled = () => document.documentElement.classList.contains("shortcuts");
  const bind = appKeys(blocked, (target, key) => {
    if (!enabled() || blocked() || !(target instanceof HTMLElement))
      return false;
    if (key === "f6")
      return true;
    if (target.closest("input, textarea, [contenteditable], select, [role=treeitem]") !== null)
      return false;
    return key === "space" ? target.closest("button") === null : choosing;
  });
  document.addEventListener("pointerdown", e => {
    if (choosing && !footer.contains(e.target as Node))
      show(false);
  });
  bind("f6", cycle);
  bind("space", () => show(!choosing));
  bind("esc", () => show(false));
  for (const [key, , action] of items)
    bind(key.toLowerCase(), () => select(action));
  return {footer, runButton};
}
