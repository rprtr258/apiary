import * as t from "@/types.ts";
import {NSelect} from "./components/input_select.ts";
import {NTabs} from "./components/layout.ts";
import {NIcon} from "./components/dataview.ts";
import {SettingOutlined} from "./components/icons.ts";
import {m} from "./lib/utils.ts";
import {css} from "./lib/styles.ts";
import {createTreeView} from "./sidebar/tree.ts";
import {newRequestKind} from "./sidebar/shared.ts";
import {store} from "./store.ts";

export {globalDropdown, newRequestKind, newRequestName, renameID, renameInit, renameValue, sidebarHidden} from "./sidebar/shared.ts";

const gearBtn = css(`
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  aspect-ratio: 1;
  font: inherit;
  color: var(--faint);
  background: transparent;
  border: 1px solid var(--hair);
  cursor: pointer;
`, {
  ":hover": "color: var(--ink); background: var(--sel);",
  // NIcon's inline-block wrapper sizes from the line box, and an inline svg
  // sits on the text baseline - the descender space below the glyph inflates
  // the wrapper and throws off flex centering; block makes the wrapper
  // exactly the svg's height
  " svg": "display: block;",
});

export const sidebar = function() {
  const tree = createTreeView();

  const new_select = NSelect<t.Kind>({
    on: {update: (value: t.Kind) => {
      newRequestKind.value = value;
      new_select.reset();
    }},
    placeholder: "New",
    options: t.Kinds.map((kind: t.Kind) => ({label: kind.toUpperCase(), value: kind})),
  });
  new_select.el.style.flex = "1";
  new_select.el.style.minWidth = "0";

  const settings_button = m("button", {
    class: gearBtn,
    title: "Settings (Ctrl+,)",
    onclick: () => store.openSettings(),
  }, NIcon({component: SettingOutlined, size: 14}));

  const el = m("aside",
    {style: {
      color: "var(--ink)",
      backgroundColor: "var(--bg2)",
      display: "flex",
      flexDirection: "column",
      height: "100vh",
    }},
    NTabs({
      style: {minHeight: "0"},
      tabs: [
        {
          name: "Collection",
          class: "h100",
          style: {
            display: "flex",
            flexDirection: "column",
          },
          elem: [
            m("div",
              {style: {
                display: "flex",
                flexShrink: "0",
              }},
              new_select.el,
              settings_button,
            ),
            tree.el,
          ],
        },
      ],
    }),
  );

  return el;
}();
