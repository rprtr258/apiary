import * as t from "@/types.ts";
import NButton from "../../components/button.ts";
import {NInput, NInputGroup} from "../../components/input.ts";
import {NEmpty} from "../../components/dataview.ts";
import ViewJSON from "../../components/ViewJSON.ts";
import EditorJSON from "../../components/EditorJSON.ts";
import {NSplit} from "../../components/layout.ts";
import {useRequest} from "../../hooks/useRequest.ts";
import {m, signal, Signal} from "../../lib/utils.ts";
import {columnFrame} from "../frames.ts";
import {css, setClass} from "../../lib/styles.ts";

// Active autosend toggle: accent border marks the mode; the quiet base look
// means query changes only persist and Send performs manually.
const autosendActive = css("border-color: var(--accent); background: var(--sel);");

type Request = {kind: t.Kind.JQ} & t.JQRequest;

type ViewState =
  | {kind: "empty"}
  | {kind: "response", response: t.JQResponse}
  | {kind: "error", message: string};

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

  const requestHook = useRequest<t.JQRequest>({initialRequest: {query: "", json: ""}, on: {update: on.update}});
  let pendingQuery: string | undefined;
  let sending = false;
  let unmounted = false;
  const el_send = NButton({
    primary: true,
    on: {click: perform},
    disabled: true,
  }, "Send");
  const el_autosend = NButton({
    on: {click: () => {
      const autosend = !(requestHook.requestSignal.value.autosend ?? false);
      if (!autosend)
        pendingQuery = undefined;
      update_request({autosend});
    }},
  }, "autosend");
  function renderAutosend(): void {
    setClass(el_autosend.el, requestHook.requestSignal.value.autosend ?? false, autosendActive);
  }
  const el_query_input = NInput({
    placeholder: "JQ query",
    value: "",
    on: {update: (query: string) => {
      if (query === requestHook.requestSignal.value.query)
        return;
      if (requestHook.requestSignal.value.autosend ?? false)
        pendingQuery = query;
      update_request({query});
    }},
  });

  function syncSend(): void {
    el_send.disabled = sending || requestHook.loadingSignal.value;
  }

  async function perform(): Promise<void> {
    if (unmounted || sending || requestHook.loadingSignal.value)
      return;
    pendingQuery = undefined;
    sending = true;
    syncSend();
    try {
      await on.send();
    } finally {
      sending = false;
      syncSend();
      await flushAutosend();
    }
  }

  async function flushAutosend(): Promise<void> {
    if (pendingQuery === undefined || unmounted || sending || requestHook.loadingSignal.value)
      return;
    const request = requestHook.requestSignal.value;
    if (!(request.autosend ?? false) || request.query !== pendingQuery) {
      pendingQuery = undefined;
      return;
    }
    await perform();
  }

  async function update_request(patch: Partial<t.JQRequest>): Promise<void> {
    const persist = requestHook.update(patch);
    syncSend();
    renderAutosend();
    try {
      await persist;
    } catch {
      el_query_input.el.value = requestHook.requestSignal.value.query;
      renderAutosend();
    } finally {
      syncSend();
    }
    await flushAutosend();
  }

  const el_empty_response = NEmpty({description: "Send request to see the response."});
  const el_response = m("div", {class: "h100"}, el_empty_response);
  const el_view_response_body = ViewJSON("");
  const unmounts: (() => void)[] = [() => el_view_response_body.unmount()];
  const view = signal<ViewState>({kind: "empty"});
  unmounts.push(view.sub(function*() {
    while (true) {
      const v = yield;
      el_query_input.setStatus(v.kind === "error" ? "error" : "success");
      switch (v.kind) {
      case "empty":
        el_response.replaceChildren(el_empty_response);
        break;
      case "response":
        el_response.replaceChildren(el_view_response_body.el);
        el_view_response_body.update(v.response.response.join("\n"));
        break;
      case "error":
        el_response.replaceChildren(m("div", {class: "h100", style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "8px",
          color: "var(--err)",
          whiteSpace: "pre-wrap",
          overflow: "auto",
        }}, v.message));
        break;
      }
    }
  }()));

  const el_input_group = NInputGroup({style: {
    display: "grid",
    gridTemplateColumns: "1fr auto auto",
    columnGap: "4px",
  }}, el_query_input.el, el_send.el, el_autosend.el);

  return {
    loaded: (r: t.Request) => {
      const request = r as Request;
      requestHook.requestSignal.value = request;
      renderAutosend();
      el_query_input.el.value = request.query;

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
      view.value = {kind: "response", response: he.response as t.JQResponse};
    },
    performError(message) {
      view.value = {kind: "error", message};
    },
    unmount() {
      unmounted = true;
      pendingQuery = undefined;
      for (const unmount of unmounts) {
        unmount();
      }
    },
  };
}
