import {css} from "../lib/styles.ts";
import {m} from "../lib/utils.ts";
import {StatusLabel} from "./dataview.ts";

const scroll = css(`
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: auto;
  container-type: inline-size;
  background: var(--pane);
`);
const form = css(`
  --caption: clamp(86px, 16cqw, 108px);
  display: flex;
  flex-direction: column;
  flex: none;
  gap: 10px;
  width: min(100%, 880px);
  margin: auto;
  padding: clamp(12px, 2.1cqw, 22px);
  box-sizing: border-box;
`, {
  " input:not([type=checkbox])": "flex: 1 1 auto; min-width: 0; font: 12.5px/1.35 var(--mono); background: var(--bg);",
  " select": "width: min(100%, 235px); min-width: 0; font-weight: 550; background: var(--bg);",
  " :is(input:not([type=checkbox]), select)": "height: 31px; border-radius: 2px; border-color: color-mix(in srgb, var(--hair) 75%, var(--faint)); box-sizing: border-box;",
  " :is(input:not([type=checkbox]), select):focus": "border-color: var(--accent);",
});
const field = css(`
  display: flex;
  align-items: flex-start;
  min-width: 0;
  gap: 10px;
  @container (max-width: 510px) {
    flex-direction: column;
    align-items: stretch;
    gap: 3px;
  }
`, {
  " > span:first-child": "width: var(--caption); flex: none; line-height: 31px; color: var(--faint);",
  " > div": "flex: 1; min-width: 0;",
});
const status = css(`
  display: flex;
  align-items: baseline;
  gap: 12px;
  border-top: 1px solid var(--hair);
  margin-top: 5px;
  padding: 11px 0 0 calc(var(--caption) + 10px);
  overflow-wrap: anywhere;
  @container (max-width: 510px) { padding-left: 0; }
`, {
  " button": "background: transparent; padding: 0; border: 0; color: var(--accent); font: inherit; cursor: pointer;",
  " button:hover": "text-decoration: underline;",
});

export function sourceField(name: string, control: HTMLElement): HTMLElement {
  const tag = control.matches("input, select") ? "label" : "div";
  return m(tag, {class: field}, m("span", {}, name), control);
}

export function sourceForm(...fields: HTMLElement[]): HTMLElement {
  return m("div", {class: scroll}, m("div", {class: form}, fields));
}

export function sourceStatus(check: () => Promise<void>, pending = "Connecting…") {
  const label = StatusLabel();
  label.el.style.fontSize = "12.5px";
  const retry = m("button", {onclick: check}, "Retry");
  const el = m("div", {class: status, role: "status"}, label.el, retry);
  let revision = 0;
  return {
    el,
    begin() {
      const current = ++revision;
      label.el.textContent = pending;
      label.el.style.color = "var(--faint)";
      retry.hidden = true;
      return (message: string, ok: boolean, onCurrent?: () => void) => {
        if (current !== revision)
          return;
        label.setStatus(message, ok);
        retry.hidden = ok;
        onCurrent?.();
      };
    },
  };
}
