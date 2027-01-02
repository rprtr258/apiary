import {EditorState, StateEffect, StateField} from "@codemirror/state";
import {EditorView, Decoration, DecorationSet, lineNumbers} from "@codemirror/view";
import {json} from "@codemirror/lang-json";
import {diffLines} from "diff";
import * as t from "@/types.ts";
import {NSplit} from "../../components/layout.ts";
import {defaultEditorExtensions, defaultExtensions} from "../../components/editor.ts";
import {NCopyable} from "../../components/copy.ts";
import {api} from "../../api.ts";
import {m, s} from "../../lib/utils.ts";
import {errorBanner, requestViewer} from "../frames.ts";
import {css} from "../../lib/styles.ts";

const toolbar = css("display:flex; align-items:center; flex:none; height:31px; border-bottom:1px solid var(--hair); background:var(--bg2);", {
  " button": "height:100%; width:35px; display:grid; place-items:center; border:none; border-right:1px solid var(--hair); background:none; cursor:pointer; color:var(--ink);",
  " button:hover": "background:var(--sel);",
  " output": "margin-left:auto; display:flex; gap:10px; padding:0 12px; color:var(--faint); font:600 12px var(--mono);",
});
const pane = css("min-height:0; flex:1;");
const container = css("display:flex; flex-direction:column; min-height:0;");
const changes = {
  "+": {color: "var(--ok)", label: "Added"},
  "-": {color: "var(--err)", label: "Removed"},
  "~": {color: "var(--warn)", label: "Changed"},
};
type Change = keyof typeof changes;
const mark = (op: Change) => Decoration.line({class: css(`
  background: color-mix(in srgb, ${changes[op].color} 12%, transparent);
  box-shadow: inset 2px 0 ${changes[op].color};
`)});
const markers = {"+": mark("+"), "-": mark("-"), "~": mark("~")};
const highlight = StateEffect.define<DecorationSet>();
const highlights = StateField.define<DecorationSet>({
  create: () => Decoration.none,
  update: (value, tr) => {
    for (const effect of tr.effects) {
      if (effect.is(highlight))
        return effect.value;
    }
    return tr.docChanged ? Decoration.none : value;
  },
  provide: field => EditorView.decorations.from(field),
});

function decorate(editor: EditorView, lines: Map<number, Change>): void {
  const ranges = Array.from(lines, ([number, op]) => markers[op].range(editor.state.doc.line(number).from));
  editor.dispatch({effects: highlight.of(Decoration.set(ranges))});
}

function showCounts(stats: HTMLElement, added: number, removed: number, changed: number): void {
  const counter = (op: Change, count: number) => count === 0 ? [] : [
    m("span", {title: changes[op].label, style: {color: changes[op].color}}, `${op}${count}`),
  ];
  stats.replaceChildren(...counter("-", removed), ...counter("+", added), ...counter("~", changed));
  if (stats.firstChild === null)
    stats.textContent = "Identical";
}

function markLines(lines: Map<number, Change>, start: number, count: number, symbol: Change): void {
  for (let k = 0; k < count; k++)
    lines.set(start + k, symbol);
}

// The structured result does not carry source positions. Compare the original lines
// only in side-by-side mode so each mark refers to an actual editable line.
function compareLines(left: EditorView, right: EditorView, stats: HTMLElement): void {
  const chunks = diffLines(left.state.doc.toString(), right.state.doc.toString(), {timeout: 80});
  const before = new Map<number, Change>();
  const after = new Map<number, Change>();
  if (chunks === undefined) {
    stats.textContent = "Use result pane for large changes";
    decorate(left, before);
    decorate(right, after);
    return;
  }
  let i = 1, j = 1, changed = 0, paired = 0;
  for (const [n, chunk] of chunks.entries()) {
    if (chunk.removed) {
      const next = chunks.at(n + 1);
      paired = next !== undefined && next.added ? Math.min(next.count, chunk.count) : 0;
      changed += paired;
      markLines(before, i, paired, "~");
      markLines(before, i + paired, chunk.count - paired, "-");
      markLines(after, j, paired, "~");
      i += chunk.count;
    } else if (chunk.added) {
      markLines(after, j + paired, chunk.count - paired, "+");
      paired = 0;
      j += chunk.count;
    } else {
      i += chunk.count;
      j += chunk.count;
    }
  }
  showCounts(stats, after.size - changed, before.size - changed, changed);
  decorate(left, before);
  decorate(right, after);
}

function showResult(editor: EditorView, response: t.DiffResponse, stats: HTMLElement): void {
  const lines = new Map<number, Change>();
  for (const [index, line] of response.diff.split("\n").entries()) {
    const symbol = line.trimStart()[0];
    if (symbol === "+" || symbol === "-" || symbol === "~")
      lines.set(index + 1, symbol);
  }
  editor.dispatch({changes: {from: 0, to: editor.state.doc.length, insert: response.diff}});
  decorate(editor, lines);
  const [added, removed, changed] = response.stats.split(", ").map(n => parseInt(n, 10));
  showCounts(stats, added, removed, changed);
}

export default requestViewer(({el, show_request, update, unmounts}) => ({
  loaded(request) {
    if (request.kind !== t.Kind.DIFF)
      return;
    const error = errorBanner();
    const stats = m("output");
    const editors = m("div", {class: pane});
    let resultMode = true;
    let revision = 0;
    let timer: number | undefined;
    let closed = false;
    const input = (side: "left" | "right") => {
      const host = m("div", {class: "h100"});
      const editor = new EditorView({
        parent: host,
        state: EditorState.create({
          doc: request[side],
          extensions: [
            ...defaultExtensions,
            ...defaultEditorExtensions(async value => {
              await update({[side]: value});
              if (!closed)
                schedule();
            }),
            highlights, json(),
          ],
        }),
      });
      unmounts.push(() => editor.destroy());
      return {editor, element: NCopyable(host, () => editor.state.doc.toString())};
    };
    const left = input("left"), right = input("right");
    const out = m("div", {class: "h100"});
    const result = new EditorView({
      parent: out,
      state: EditorState.create({
        extensions: [...defaultExtensions, lineNumbers(), EditorState.readOnly.of(true), highlights],
      }),
    });
    const output = NCopyable(out, () => result.state.doc.toString());
    const toggleIcon = s("path", {});
    const toggle = m("button", {
      onclick: () => {
        resultMode = !resultMode;
        layout();
      },
    }, s("svg", {width: "17", height: "17", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.8}, toggleIcon));
    const inputHost = m("div", {class: "h100"});
    const main = NSplit(inputHost, output, {direction: "horizontal"});
    editors.append(main.element);
    let pair: ReturnType<typeof NSplit> | undefined;
    let lastComparison: boolean | undefined;
    let lastLayout: boolean | undefined;

    async function compare(token: number): Promise<void> {
      if (!resultMode && show_request.value) {
        compareLines(left.editor, right.editor, stats);
        return;
      }
      const response = await api.requestPerform(request.id);
      if (token !== revision || closed)
        return;
      if (response.kind === "err") {
        error.textContent = `Could not compute diff: ${response.value}`;
        error.style.display = "block";
      } else if (response.value.kind === t.Kind.DIFF) {
        error.style.display = "none";
        showResult(result, response.value.response, stats);
      }
    }

    function schedule(): void {
      const token = ++revision;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => compare(token), 500);
    }

    function layout(): void {
      toggle.disabled = !show_request.value;
      if (lastLayout !== resultMode) {
        toggle.title = resultMode ? "Compare side by side" : "Show result pane";
        toggle.setAttribute("aria-pressed", String(resultMode));
        toggleIcon.setAttribute("d", resultMode ? "M3 4h18v16H3zM12 4v16" : "M3 4h18v16H3zM12 4v16M3 12h9");
        pair?.unmount();
        pair = NSplit(left.element, right.element, {direction: resultMode ? "vertical" : "horizontal"});
        inputHost.replaceChildren(pair.element);
        lastLayout = resultMode;
      }

      // Never hide both sides, including the transition from side-by-side to result only.
      if (show_request.value) {
        main.leftVisible = true;
        main.rightVisible = resultMode;
      } else {
        main.rightVisible = true;
        main.leftVisible = false;
      }
      const showResult = resultMode || !show_request.value;
      if (lastComparison === showResult)
        return;
      if (lastComparison === false && resultMode) {
        decorate(left.editor, new Map());
        decorate(right.editor, new Map());
      }
      lastComparison = showResult;
      error.style.display = "none";
      schedule();
    }

    unmounts.push(show_request.sub(function*() {
      while (true) {
        yield;
        layout();
      }
    }()));
    unmounts.push(() => {
      closed = true;
      window.clearTimeout(timer);
      pair?.unmount();
      main.unmount();
      result.destroy();
    });
    el.replaceChildren(m("div", {class: ["h100", container]},
      m("div", {class: toolbar}, toggle, stats), error, editors,
    ));
  },
  push_history_entry() {},
}));
