import {EditorState} from "@codemirror/state";
import {EditorView} from "@codemirror/view";
import {json} from "@codemirror/lang-json";
import {m, signal, transform} from "../lib/utils.ts";
import {NInput} from "./input.ts";
import {NTooltip} from "./dataview.ts";
import {defaultExtensions} from "./editor.ts";

export default function(init_value: string) {
  const state = {
    value: "",
    query: ".",
  };
  const jqerror = signal<string | undefined>(undefined);

  function update(value?: string) {
    if (value !== undefined) {
      state.value = value;
      editor.dispatch({
        changes: {from: 0, to: editor.state.doc.length, insert: state.value},
      });
    }
    transform(state.value, state.query) // TODO: can't transform if body is stream of jsons
      .then(v => {
        switch (v.kind) {
        case "ok":
          editor.dispatch({
            changes: {from: 0, to: editor.state.doc.length, insert: v.value},
          });
          jqerror.value = undefined;
          break;
        case "err":
          jqerror.value = v.value;
          break;
        }
      });
  }

  const el = m("div", {style: {minHeight: "0", flexGrow: "1"}});
  const editor: EditorView = new EditorView({
    parent: el,
    state: EditorState.create({
      doc: state.value,
      extensions: [
        ...defaultExtensions,
        EditorState.readOnly.of(true),
        json(),
      ],
    }),
  });
  update(init_value);

  // TODO: put input under editor
  const el_input = NInput({
    placeholder: "JQ query",
    status: jqerror.value !== undefined ? "error" : "success", // TODO: update
    on: {update: (v: string) => {
      state.query = v;
      update(state.value);
    }},
  }).el;
  const el_tooltip = NTooltip({ // TODO: show over input
    show: jqerror.value !== undefined,
    placement: "bottom",
  }, jqerror.value ?? "");

  return {
    el: m("div", {
      class: "h100",
      style: {
        width: "100%",
        display: "flex",
        flexDirection: "column",
      },
    }, el_input, el_tooltip, el),
    update,
    unmount() {
      editor.destroy();
    },
  };
}
