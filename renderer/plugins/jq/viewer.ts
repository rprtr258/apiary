import * as t from "@/types.ts";
import NButton from "../../components/button.ts";
import {NInput, NInputGroup} from "../../components/input.ts";
import {NEmpty} from "../../components/dataview.ts";
import ViewJSON from "../../components/ViewJSON.ts";
import EditorJSON from "../../components/EditorJSON.ts";
import {NSplit} from "../../components/layout.ts";
import {useRequest} from "../../hooks/useRequest.ts";
import {m, Signal} from "../../lib/utils.ts";
import {columnFrame} from "../frames.ts";

type Request = {kind: t.Kind.JQ} & t.JQRequest;

export default function(
  el: HTMLElement,
  show_request: Signal<boolean>,
  on: {
    update: (patch: Partial<Request>) => Promise<void>,
    send: () => Promise<void>,
  },
): {
  loaded(r: t.Request): void,
  push_history_entry(he: t.HistoryEntry): void,
  unmount(): void,
} {
  el.append(NEmpty({description: "Loading request..."}));

  const jqerror: string | undefined = undefined as string | undefined; // TODO: remove type cast, fill sometimes with error
  const el_send = NButton({ // TODO: autosend
    primary: true,
    on: {click: on.send},
    disabled: true,
  }, "Send");
  const requestHook = useRequest<t.JQRequest>({initialRequest: {
    query: "",
    json: "",
  }, on: {update: on.update}});
  const el_query_input = NInput({
    placeholder: "JQ query",
    status: jqerror !== undefined ? "error" : "success",
    value: "",
    on: {update: (query: string) => update_request({query})},
  }).el;
  function update_request(patch: Partial<t.JQRequest>): void {
    el_send.disabled = true;
    requestHook.update(patch).finally(() => {
      el_send.disabled = false;
    }).catch(() => {
      el_query_input.value = requestHook.requestSignal.value.query;
      // TODO: json editor not re-synced (EditorJSON exposes no update API)
    });
  }

  const el_empty_response = NEmpty({description: "Send request to see the response."});
  const el_response = m("div", {class: "h100"}, el_empty_response);
  const el_view_response_body = ViewJSON("");
  const unmounts: (() => void)[] = [() => el_view_response_body.unmount()];
  function update_response(response: t.JQResponse): void {
    if (jqerror !== undefined) {
      el_response.replaceChildren(m("div", {style: {position: "fixed", color: "var(--err)", bottom: "3em"}}, jqerror));
      return;
    }

    el_response.replaceChildren(el_view_response_body.el);
    el_view_response_body.update(response.response.join("\n"));
  }

  const el_input_group = NInputGroup({style: {
    display: "grid",
    gridTemplateColumns: "11fr 1fr",
  }}, el_query_input, el_send.el);

  return {
    loaded: (r: t.Request) => {
      const request = r as Request;
      requestHook.requestSignal.value = request;
      el_query_input.value = request.query;

      const {el: el_editor_json, destroy} = EditorJSON({
        class: "h100",
        value: request.json,
        on: {update: (json: string) => update_request({json})},
      });
      unmounts.push(destroy);

      const split = NSplit(el_editor_json, el_response, {direction: "horizontal", style: {minHeight: "0"}});
      unmounts.push(() => split.unmount());
      columnFrame({el, inputGroup: el_input_group, split, show_request, unmounts});
      el_send.disabled = false;
    },
    push_history_entry(he) {
      update_response(he.response as t.JQResponse);
    },
    unmount() {
      for (const unmount of unmounts) {
        unmount();
      }
    },
  };
}
