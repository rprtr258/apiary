import {EditorState} from "@codemirror/state";
import {EditorView, ViewPlugin, ViewUpdate} from "@codemirror/view";
import {markdown} from "@codemirror/lang-markdown";
import * as t from "@/types.ts";
import {NSplit} from "../../components/layout.ts";
import {defaultEditorExtensions, defaultExtensions} from "../../components/editor.ts";
import {api} from "../../api.ts";
import {m} from "../../lib/utils.ts";
import {errorBanner, requestViewer} from "../frames.ts";


type Props = {
  value: string | null,
  on: {
    update: (value: string) => void,
  },
  class?: string,
  style?: Partial<CSSStyleDeclaration>,
};
function EditorMD(props: Props) {
  const el = m("div", {
    class: props.class,
    style: props.style ?? {},
  });

  const updateListener = ViewPlugin.fromClass(class {
    update(update: ViewUpdate) {
      if (update.docChanged) {
        props.on.update(update.state.doc.toString());
      }
    }
  });

  const editor = new EditorView({
    parent: el,
    state: EditorState.create({
      doc: props.value ?? "",
      extensions: [
        ...defaultExtensions,
        ...defaultEditorExtensions(() => {}), // empty function because updateListener handles changes
        markdown(),
        updateListener,
      ],
    }),
  });

  return {el, editor};
}

export default requestViewer(({el, show_request, update, unmounts}) => {
  const el_error = errorBanner();

  let id: t.RequestID | undefined = undefined;
  const el_response = m("div", {
    class: "h100 markdown-body",
    style: {
      overflowY: "auto",
    },
  });

  const update_response = () => {
    if (id === undefined)
      return; // Guard: id not set yet
    api.requestPerform(id).then(res => {
      if (res.kind === "err") {
        el_error.textContent = `Could not render document: ${res.value}`;
        el_error.style.display = "block";
      } else {
        el_error.style.display = "none";
        const response = res.value.response as t.MDResponse;

        const lastScrollTop = el_response.scrollTop;

        el_response.innerHTML = response.data;

        requestAnimationFrame(() => {
          el_response.scrollTop = lastScrollTop;
        });
      }
    }).catch(alert);
  };

  return {
    loaded: (r: t.Request) => {
      const request = r as t.MDRequest;
      id = r.id;

      update_response();

      const {el: el_editor_md, editor} = EditorMD({
        value: request.data,
        on: {
          update: async (data: string) => {
            await update({data});
            update_response();
          },
        },
        class: "h100",
        style: {
          minHeight: "0",
        },
      });
      unmounts.push(() => editor.destroy());

      const right_div = m("div",
        {
          class: "h100",
          style: {
            display: "flex",
            flexDirection: "column",
            minHeight: "0",
          },
        },
        el_error,
        el_response,
      );

      const split = NSplit(el_editor_md, right_div, {direction: "horizontal"});
      unmounts.push(() => split.unmount());
      unmounts.push(show_request.sub(function*() {
        while (true) {
          const show_request = yield;
          split.leftVisible = show_request;
        }
      }()));
      el.replaceChildren(split.element);
    },
    push_history_entry(_he) {
      if (id === undefined)
        return; // Guard: id not set yet
      update_response();
    },
  };
});
