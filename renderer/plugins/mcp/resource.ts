import {EditorState} from "@codemirror/state";
import {EditorView} from "@codemirror/view";
import * as t from "@/types.ts";
import {Container} from "../../layout/manager.ts";
import {api} from "../../api.ts";
import {defaultExtensions} from "../../components/editor.ts";
import {m} from "../../lib/utils.ts";
import NButton from "../../components/button.ts";
import {NTabs} from "../../components/layout.ts";
import {NCopyable} from "../../components/copy.ts";
import {mcpFrame, mcpText} from "./frame.ts";

export const componentType = "ResourceViewer";

export type StateMCPResource = {
  sourceID: string,
  itemKey: string,
  resource: t.MCPResource,
};

// Read-only pane for a listed MCP resource: fetches the current content via
// resources/read and shows it in a non-editable editor (text entries as-is,
// blob entries as base64)
export default function ResourceViewer(
  container: Container,
  {sourceID, resource}: StateMCPResource,
): void {
  const el: HTMLElement = container.element;

  function update(doc: string): void {
    editor.dispatch({
      changes: {from: 0, to: editor.state.doc.length, insert: doc},
    });
  }

  const editorEl = m("div", {class: "h100"});
  const editor = new EditorView({
    parent: editorEl,
    state: EditorState.create({
      doc: "Loading...",
      extensions: [
        ...defaultExtensions,
        EditorState.readOnly.of(true),
      ],
    }),
  });

  let generation = 0;
  async function read() {
    const current = ++generation;
    const res = await api.mcpReadResource(sourceID, resource.uri);
    if (current !== generation)
      return;
    if (res.kind === "err") {
      update(String(res.value));
      return;
    }
    update(res.value.contents.map(c => c.text !== "" ? c.text : c.blob).join("\n"));
  }

  const refresh = NButton({primary: true, on: {click: read}}, "Read");
  const content = NTabs({tabs: [
    {name: "Content", elem: NCopyable(editorEl, () => editor.state.doc.toString())},
    ...(resource.description === "" ? [] : [{name: "Description", elem: mcpText(resource.description)}]),
  ]});
  el.replaceChildren(mcpFrame(sourceID, "resources/read", resource.uri, refresh.el, content));
  refresh.el.click();

  container.on.destroy = () => {
    generation++;
    editor.destroy();
  };
}
