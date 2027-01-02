import * as t from "@/types.ts";
import {glyph} from "../../components/icons.ts";
import NButton from "../../components/button.ts";
import {NInput, NInputGroup} from "../../components/input.ts";
import {NEmpty} from "../../components/dataview.ts";
import ViewJSON, {NEmptyResponse, NResponseError} from "../../components/ViewJSON.ts";
import EditorJSON from "../../components/EditorJSON.ts";
import {NSplit} from "../../components/layout.ts";
import {useRequest} from "../../hooks/useRequest.ts";
import {m, s, signal, Signal} from "../../lib/utils.ts";
import {columnFrame} from "../frames.ts";
import {NCopyable} from "../../components/copy.ts";
import {css} from "../../lib/styles.ts";

const autoSend = css("display:grid; place-items:center; width:36px;", {
  "[aria-pressed=true]": "color:var(--accent-ink); background:var(--accent); box-shadow:inset 1px 0 color-mix(in srgb, var(--accent-ink) 35%, transparent);",
});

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
  }, glyph("play", 14), "Send");
  const el_autosend = NButton({
    class: autoSend,
    style: {paddingInline: "0"},
    on: {click: () => {
      const autosend = !(requestHook.requestSignal.value.autosend ?? false);
      if (!autosend)
        pendingQuery = undefined;
      update_request({autosend});
    }},
  }, s("svg", {width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.8},
    s("path", {d: "M14 2 4 14h7l-1 8 10-13h-7z"}),
  ));
  el_autosend.el.title = "Auto-send";
  function renderAutosend(): void {
    el_autosend.el.setAttribute("aria-pressed", String(requestHook.requestSignal.value.autosend ?? false));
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

  const el_response = m("div", {class: "h100"});
  const el_view_response_body = ViewJSON("");
  const unmounts: (() => void)[] = [() => el_view_response_body.unmount()];
  const view = signal<ViewState>({kind: "empty"});
  unmounts.push(view.sub(function*() {
    while (true) {
      const v = yield;
      el_query_input.setStatus(v.kind === "error" ? "error" : undefined);
      switch (v.kind) {
      case "empty":
        el_response.replaceChildren(NEmptyResponse("No results yet"));
        break;
      case "response":
        el_response.replaceChildren(el_view_response_body.el);
        el_view_response_body.update(v.response.response.join("\n"));
        break;
      case "error":
        el_response.replaceChildren(NResponseError(v.message));
        break;
      }
    }
  }()));

  const el_input_group = NInputGroup({style: {
    display: "grid",
    gridTemplateColumns: "1fr auto auto",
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

      const input = NCopyable(el_editor_json, () => requestHook.requestSignal.value.json);
      const split = NSplit(input, el_response, {direction: "horizontal", style: {minHeight: "0"}});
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
