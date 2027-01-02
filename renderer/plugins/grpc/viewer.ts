import * as t from "@/types.ts";
import {m, Signal} from "../../lib/utils.ts";
import {columnFrame} from "../frames.ts";
import ParamsList, {NKeyValues} from "../../components/ParamsList.ts";
import {glyph} from "../../components/icons.ts";
import NButton from "../../components/button.ts";
import {NSelect} from "../../components/input_select.ts";
import {NInput, NInputGroup} from "../../components/input.ts";
import {useRequest} from "../../hooks/useRequest.ts";
import {NTabs, NSplit} from "../../components/layout.ts";
import {NTag, NEmpty, tagColors} from "../../components/dataview.ts";
import ViewJSON, {NEmptyResponse, NResponseError} from "../../components/ViewJSON.ts";
import EditorJSON from "../../components/EditorJSON.ts";
import {NCopyable} from "../../components/copy.ts";
import {css} from "../../lib/styles.ts";
import {api} from "../../api.ts";
import notification from "../../lib/notification.ts";

type Request = {kind: t.Kind.GRPC} & t.GRPCRequest;

const responseClass = css("display:flex; flex-direction:column; min-height:0;", {
  " > header": "display:flex; flex:none; height:32px; align-items:center; justify-content:space-between; padding-inline:12px; font:12px var(--mono); color:var(--faint); border-bottom:1px solid var(--hair); background:var(--bg2);",
  " > section": "overflow:auto; max-height:35%; flex:none;",
  " > section:empty": "display:none;",
  " > section h3": "font:12px var(--mono); color:var(--faint); padding:6px 12px;",
  " > div": "min-height:0;",
});

function responseBadge(response: {code: number}) {
  const code = response.code;
  const tooltip = code in t.GRPCCodes ? `${code} ${t.GRPCCodes[code as keyof typeof t.GRPCCodes]}` : `${code}`;

  return NTag({
    label: tooltip,
    color: tagColors[code === 0 ? "success" : "error"],
    tooltip,
  });
}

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
  const el_response = m("div", {class: ["h100", responseClass]}, NEmptyResponse());
  const body = ViewJSON("");
  const unmounts: (() => void)[] = [() => body.unmount()];
  const requestHook = useRequest<t.GRPCRequest>({initialRequest: {
    target: "",
    method: "",
    payload: "",
    metadata: [],
  }, on: {update: on.update}});
  let generation = 0;
  let options: {label: string, value: string}[] = [];
  let loadedTarget: string | undefined;
  let loadingTarget: string | undefined;
  let id: string;
  let targetSave: Promise<void> | undefined;
  const el_send = NButton({
    primary: true,
    on: {click: on.send},
  }, glyph("play", 14), "Send");
  const targetInput = NInput({
    placeholder: "Server address",
    value: "",
    on: {
      update: target => {targetSave = update_request({target});},
      blur: () => {targetSave?.then(loadMethods);},
    },
  }).el;
  const methodSelect = NSelect<string>({
    options: [],
    placeholder: "Method",
    disabled: true,
    on: {update: method => update_request({method})},
  });
  const el_input_group = NInputGroup({style: {
    display: "grid",
    gridTemplateColumns: "fit-content(45%) minmax(0, 1fr) auto",
  }}, methodSelect.el, targetInput, el_send.el);

  function showMethods(methods: Record<string, string[]>): void {
    const {method} = requestHook.requestSignal.value;
    options = Object.entries(methods).sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([service, names]) => names.map(name => ({
        label: `${service} / ${name}`,
        value: `${service}/${name}`,
      })));
    methodSelect.el.disabled = options.length === 0;
    if (method !== "" && !options.some(o => o.value === method))
      options.unshift({label: method, value: method});
    methodSelect.setOptions(options);
    if (method !== "")
      methodSelect.set(method);
    else
      methodSelect.reset();
    methodSelect.el.title = method;
  }

  async function loadMethods(): Promise<void> {
    const {target} = requestHook.requestSignal.value;
    if (target === loadedTarget || target === loadingTarget || generation < 0)
      return;
    loadedTarget = undefined;
    loadingTarget = undefined;
    const current = ++generation;
    showMethods({});
    if (target.trim() === "")
      return;
    loadingTarget = target;
    const res = await api.grpcMethods(id);
    if (current !== generation)
      return;
    loadingTarget = undefined;
    if (requestHook.requestSignal.value.target !== target)
      return;
    if (res.kind === "err") {
      notification("error", "Error fetching gRPC methods", {content: res.value});
      return;
    }
    loadedTarget = target;
    showMethods(res.value);
  }

  async function update_request(patch: Partial<t.GRPCRequest>): Promise<void> {
    el_send.disabled = true;
    try {
      await requestHook.update(patch);
      if (patch.method !== undefined)
        methodSelect.el.title = patch.method;
    } catch {
      const {target, method} = requestHook.requestSignal.value;
      targetInput.value = target;
      if (method === "")
        methodSelect.reset();
      else if (options.some(option => option.value === method))
        methodSelect.set(method);
    } finally {
      el_send.disabled = requestHook.loadingSignal.value;
    }
  }

  return {
    loaded: (r: t.Request): void => {
      const request = r as Request;
      id = r.id;
      requestHook.requestSignal.value = request;
      targetInput.value = request.target;
      loadMethods();
      const editor = EditorJSON({
        class: "h100",
        value: request.payload,
        on: {update: payload => update_request({payload})},
      });
      unmounts.push(editor.destroy);
      const el_req_tabs = NTabs({
        tabs: [
          {name: "Request", elem: NCopyable(editor.el, () => requestHook.requestSignal.value.payload)},
          {
            name: "Metadata",
            style: {overflow: "auto"},
            elem: ParamsList({
              keyLabel: "Key",
              value: request.metadata.map(h => ({...h})),
              on: {update: rows => update_request({metadata: rows.map(h => ({...h}))})},
            }),
          },
        ],
      });
      const split = NSplit(el_req_tabs, el_response, {direction: "horizontal", style: {minHeight: "0"}});
      unmounts.push(() => split.unmount());
      columnFrame({el, inputGroup: el_input_group, split, show_request, unmounts});
    },
    push_history_entry(he) {
      if (he.kind !== t.Kind.GRPC)
        return;
      const {response, sent_at, received_at} = he;
      const status = m("header", {}, responseBadge(response), `${received_at.getTime() - sent_at.getTime()} ms`);
      const metadata = response.metadata.length === 0 ? [] : [
        m("section", {}, m("h3", {}, "Metadata"), NKeyValues(response.metadata)),
      ];
      if (response.code === 0) {
        body.update(response.response);
        el_response.replaceChildren(status, ...metadata, body.el);
      } else {
        el_response.replaceChildren(status, ...metadata, NResponseError(response.response));
      }
    },
    performError(message) {
      el_response.replaceChildren(NResponseError(message));
    },
    unmount() {
      generation = -1;
      for (const unmount of unmounts)
        unmount();
    },
  };
}
