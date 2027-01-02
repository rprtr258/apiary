import {css} from "../lib/styles.ts";
import {m} from "../lib/utils.ts";
import {glyph} from "./icons.ts";
import notification from "../lib/notification.ts";

const wrapper = css({
  position: "relative",
  height: "100%",
  minHeight: "0",
  minWidth: "0",
  boxSizing: "border-box",
  background: "var(--pane)",
});
const copy = css({
  position: "absolute",
  top: "4px",
  right: "var(--scrollbar-size)",
  zIndex: "2",
  width: "26px",
  height: "26px",
  border: "none",
  display: "grid",
  placeItems: "center",
  background: "transparent",
  color: "var(--faint)",
  cursor: "pointer",
}, {":hover": {color: "var(--accent)"}});

export function NCopyable(content: HTMLElement, read: () => string): HTMLElement {
  const icon = glyph("copy", 15);
  const button = m("button", {
    class: copy,
    title: "Copy",
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(read());
        if (button.matches(":hover, :focus"))
          button.replaceChildren(glyph("check", 15));
      } catch (error) {
        notification("error", "Could not copy", {error});
      }
    },
    onmouseleave: reset,
    onblur: reset,
  }, icon);
  function reset(): void {
    if (button.firstChild !== icon)
      button.replaceChildren(icon);
  }
  return m("div", {class: wrapper}, content, button);
}
