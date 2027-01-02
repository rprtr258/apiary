import * as t from "@/types.ts";
import {glyph} from "../../components/icons.ts";
import NButton from "../../components/button.ts";
import {NInputGroup, NInput} from "../../components/input.ts";
import {NEmpty} from "../../components/dataview.ts";
import {NSplit} from "../../components/layout.ts";
import {NCopyable} from "../../components/copy.ts";
import ViewJSON, {NEmptyResponse, NResponseError} from "../../components/ViewJSON.ts";
import EditorJSON from "../../components/EditorJSON.ts";
import {useRequest} from "../../hooks/useRequest.ts";
import {m, Signal} from "../../lib/utils.ts";
import {columnFrame} from "../frames.ts";

type Request = {kind: t.Kind.REDIS} & t.RedisRequest;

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
  performError(message: string): void,
  unmount(): void,
} {
  el.append(NEmpty({description: "Loading request..."}));

  const el_send = NButton({
    primary: true,
    on: {click: on.send},
    disabled: false,
  }, glyph("play", 14), "Send");
  const requestHook = useRequest<t.RedisRequest>({initialRequest: {
    dsn: "",
    query: "",
  }, on: {update: on.update}});
  const dsnInput = NInput({
    style: {
      flexGrow: "1",
    },
    placeholder: "DSN: redis[s]://[[username][:password]@][host][:port][/db-number]",
    value: "",
    on: {update: (dsn: string) => update_request({dsn})},
  }).el;
  const el_view_response_body = ViewJSON("");
  const unmounts: (() => void)[] = [() => el_view_response_body.unmount()];
  function update_request(patch: Partial<t.RedisRequest>): void {
    el_send.disabled = true;
    requestHook.update(patch).finally(() => {
      el_send.disabled = false;
    }).catch(() => {
      dsnInput.value = requestHook.requestSignal.value.dsn;
      // TODO: query editor not re-synced on failed persist (EditorJSON exposes no update API)
    });
  }
  const el_response = m("div", {class: "h100"}, NEmptyResponse());
  const el_input_group = NInputGroup({style: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
  }}, dsnInput, el_send.el);

  return {
    loaded: (r: t.Request) => {
      const request = r as Request;
      requestHook.requestSignal.value = request;
      dsnInput.value = requestHook.requestSignal.value.dsn;

      const {el: el_editor_json, destroy} = EditorJSON({
        class: "h100",
        value: request.query,
        on: {update: (value: string) => update_request({query: value})},
      });
      unmounts.push(destroy);

      const input = NCopyable(el_editor_json, () => requestHook.requestSignal.value.query);
      const split = NSplit(input, el_response, {direction: "horizontal", style: {minHeight: "0"}});
      unmounts.push(() => split.unmount());
      columnFrame({el, inputGroup: el_input_group, split, show_request, unmounts});
    },
    push_history_entry(he: t.HistoryEntry) {
      if (he.kind !== t.Kind.REDIS)
        return;
      el_view_response_body.update(he.response.response);
      if (el_response.firstChild !== el_view_response_body.el)
        el_response.replaceChildren(el_view_response_body.el);
    },
    performError(message) {
      el_response.replaceChildren(NResponseError(message));
    },
    unmount() {
      for (const unmount of unmounts) {
        unmount();
      }
    },
  };
}
