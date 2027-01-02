import {css} from "../lib/styles.ts";

// Layout styling. Each element gets a generated class via the project css() utility.
// Literal "lm_header"/"lm_tab" classes are also added for e2e selector compatibility.

const fullSize = css({width: "100%", height: "100%"});
const noSelect = css({userSelect: "none"});

export const cls = {
  root: [css("position:relative; width:100%; height:100%; overflow:clip;"), fullSize].join(" "),
  row: [css("display:flex; flex-direction:row; min-width:0; min-height:0;"), fullSize].join(" "),
  column: [css("display:flex; flex-direction:column; min-width:0; min-height:0;"), fullSize].join(" "),
  stack: [css("display:flex; flex-direction:column; min-width:0; min-height:0; overflow:clip; position:relative;"), fullSize].join(" "),

  tabRow: css("position:relative; flex:none; height:33px; border-bottom:1px solid var(--hair); background:var(--bg2);"),
  jump: css("position:absolute; top:0; bottom:0; width:24px; z-index:2; color:var(--ink); cursor:pointer; border:0; background:var(--bg2);", {
    ":hover": "background:var(--sel);",
  }),
  header: [css("display:flex; align-items:stretch; height:100%; overflow-x:auto; scrollbar-width:none; scroll-padding-inline:24px;"), noSelect, "lm_header"].join(" "),

  tab: [css("display:flex; align-items:center; position:relative; gap:5px; padding:0 6px; flex:0 0 138px; box-sizing:border-box; font-size:12.5px; cursor:pointer; white-space:nowrap; color:var(--faint); border-right:1px solid var(--hair); min-width:0;"), noSelect, "lm_tab"].join(" "),
  tabActive: css("background:var(--sel); color:var(--ink); font-weight:600;"),
  tabCurrent: css("box-shadow: inset 0 -2px 0 var(--accent);"),
  tabHover: css.raw(":hover{background:var(--sel); color:var(--ink);}"),

  tabTitle: css("flex:1; min-width:0; overflow:clip; text-overflow:ellipsis; white-space:nowrap;"),
  tabPath: css("display:none; max-width:42%; vertical-align:bottom; overflow:clip; white-space:nowrap; text-overflow:ellipsis; color:var(--faint); font-size:11.5px; font-weight:400;", {":is([data-duplicate] *)": "display:inline-block;"}),
  tabClose: [css("cursor:pointer; padding:0 2px; opacity:0.6; font-size:14px; line-height:1;"), css.raw(":hover{opacity:1;}")].join(" "),

  items: css("flex:1 1 auto; position:relative; min-width:0; min-height:0; overflow:clip;"),
  item: css("position:absolute; inset:0; overflow:clip;"),

  splitter: {
    v: [css("flex:0 0 1px; position:relative; cursor:col-resize; background:var(--hair); z-index:5;"), css.raw("::after{content:\"\";position:absolute;inset:-2px;}")].join(" "),
    h: [css("flex:0 0 1px; position:relative; cursor:row-resize; background:var(--hair); z-index:5;"), css.raw("::after{content:\"\";position:absolute;inset:-2px;}")].join(" "),
    active: css("background:var(--accent);"),
  },

  drop: css("position:absolute; background:color-mix(in srgb, var(--accent) 18%, transparent); border:2px solid color-mix(in srgb, var(--accent) 80%, transparent); pointer-events:none; z-index:50; box-sizing:border-box;"),
  proxy: [css("position:fixed; z-index:99999; pointer-events:none; opacity:0.85; background:var(--pane); color:var(--ink); padding:4px 12px; border:1px solid var(--hair); border-radius:3px; font-size:13px; white-space:nowrap; box-shadow:0 4px 12px rgba(0,0,0,0.6);"), noSelect].join(" "),
};
