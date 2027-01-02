import {EditorState} from "@codemirror/state";
import {EditorView, lineNumbers} from "@codemirror/view";
import {json} from "@codemirror/lang-json";
import {m, s, transform} from "../lib/utils.ts";
import {css} from "../lib/styles.ts";
import {NInput} from "./input.ts";
import {NTooltip} from "./dataview.ts";
import {defaultExtensions} from "./editor.ts";
import {glyph} from "./icons.ts";
import {NCopyable} from "./copy.ts";

const empty = css({
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexDirection: "column",
  gap: "8px",
  color: "var(--faint)",
  background: "var(--pane)",
});

export function NEmptyResponse(label = "No response yet"): HTMLElement {
  return m("div", {class: ["h100", empty]},
    s("svg", {width: "24", height: "24", fill: "none", viewBox: "0 0 24 24", stroke: "currentColor", "stroke-width": 1.5},
      s("path", {d: "M2 13l4-9h12l4 9v7H2zM2 13h5l2 3h6l2-3h5"}),
    ),
    label,
  );
}

const responseError = css("padding:12px; color:var(--err); overflow:auto; overflow-wrap:anywhere; white-space:pre-wrap; font:12px/1.5 var(--mono); box-sizing:border-box;");
export function NResponseError(message: string): HTMLElement {
  return m("div", {role: "alert", class: ["h100", responseError]}, message);
}

const viewClass = css({
  display: "grid",
  gridTemplateRows: "minmax(0, 1fr) auto",
  gridTemplateColumns: "minmax(0, 1fr)",
});
const filter = css(`
  display: flex;
  align-items: stretch;
  position: relative;
  height: 30px;
  background: var(--bg2);
  border-top: 1px solid var(--hair);
`, {
  "::before": "content: 'JQ'; font: 600 11px monospace; padding: 0 12px; display: grid; align-items: center; border-right: 1px solid var(--hair);",
  ":focus-within::before": "color: var(--accent);",
  " input": "flex: 1; min-width: 0; border: 0; padding-right: 30px; background: var(--pane); font: 12px monospace;",
  " input[aria-invalid=true]": "box-shadow: inset 0 -1px var(--err);",
  " button": "position: absolute; inset: 0 0 0 auto; width: 30px; border: 0; background: none; color: var(--faint); cursor: pointer;",
  " button:hover": "color: var(--ink);",
  " input:placeholder-shown ~ button": "display: none;",
});

export default function(init_value: string) {
  let body = init_value;
  let revision = 0;
  function update(value?: string) {
    const current = ++revision;
    if (value !== undefined)
      body = value;
    transform(body, el_input.value === "" ? "." : el_input.value).then(result => {
      if (current !== revision)
        return;

      const error = result.kind === "err";
      const text = error ? body : result.value;
      if (editor.state.doc.toString() !== text)
        editor.dispatch({changes: {from: 0, to: editor.state.doc.length, insert: text}});
      el_input.setAttribute("aria-invalid", String(error));
      el_tooltip.textContent = error ? result.value : "";
      el_tooltip.style.display = error ? "block" : "none";
    });
  }

  const el = m("div", {class: "h100"});
  const editor = new EditorView({
    parent: el,
    state: EditorState.create({
      extensions: [
        ...defaultExtensions,
        lineNumbers(),
        EditorState.readOnly.of(true),
        json(),
      ],
    }),
  });
  const el_input = NInput({
    placeholder: "Filter JSON…",
    on: {update: () => update()},
  }).el;
  el_input.setAttribute("aria-label", "JQ filter");
  const el_tooltip = NTooltip({style: {
    position: "absolute",
    bottom: "calc(100% + 4px)",
    left: "0",
    maxWidth: "100%",
    width: "max-content",
    background: "var(--bg2)",
    color: "var(--err)",
    border: "1px solid var(--err)",
    padding: "4px 8px",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    zIndex: "10",
  }}, "");
  const clear = m("button", {
    title: "Clear filter",
    onclick: () => {
      el_input.value = "";
      el_input.focus();
      update();
    },
  }, glyph("x", 14));
  const el_input_area = m("div", {class: filter}, el_input, el_tooltip, clear);

  if (init_value !== "")
    update();
  return {
    el: m("div", {class: ["h100", viewClass]},
      NCopyable(el, () => editor.state.doc.toString()),
      el_input_area,
    ),
    update,
    unmount() {
      revision++;
      editor.destroy();
    },
  };
}
