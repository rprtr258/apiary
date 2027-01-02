import {glyph} from "./components/icons.ts";
import {m} from "./lib/utils.ts";
import {css} from "./lib/styles.ts";
import {createTreeView} from "./sidebar/tree.ts";
import {store} from "./store.ts";

export {globalDropdown, newRequestKind, newRequestName, renameID, renameInit, renameValue, sidebarHidden} from "./sidebar/shared.ts";

const tools = css("display:flex; align-items:center; padding:0 6px; gap:1px; background:var(--bg2); border-bottom:1px solid var(--hair); flex:none; height:33px;", {
  " button": "border:none; display:grid; place-items:center; width:29px; height:27px; color:var(--faint); cursor:pointer; background:transparent;",
  " button:hover": "background:var(--sel); color:var(--ink);",
});
const library = css("color:var(--ink); background:var(--bg); display:flex; flex-direction:column; height:100%; overflow:clip;");

export function sidebar(actions: {search: () => void, commands: () => void, create: () => void, folder: () => void}) {
  const tree = createTreeView();
  const button = (icon: Parameters<typeof glyph>[0], title: string, onclick: () => void) =>
    m("button", {title, onclick}, glyph(icon));
  const el = m("aside", {class: library},
    m("nav", {class: tools},
      button("search", "Open (Ctrl+P)", actions.search),
      button("terminal", "Commands (Ctrl+Shift+P)", actions.commands),
      button("settings", "Settings (Ctrl+,)", () => store.openSettings()),
      m("span", {style: {flex: "1"}}),
      button("newFile", "New request (Ctrl+N)", actions.create),
      button("newFolder", "New folder with request", actions.folder),
      button("collapse", "Collapse all", tree.collapse),
    ),
    tree.el,
  );
  return {el, select: tree.select};
}
