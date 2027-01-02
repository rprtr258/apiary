import * as t from "@/types.ts";
import {HistoryEntry, Method as Methods, HTTPCodes} from "@/types.ts";
import {generateExampleValue} from "@/example.ts";
import {formatSize, m, Signal, signal} from "../lib/utils.ts";
import notification from "../lib/notification.ts";
import {glyph} from "./icons.ts";
import NButton from "./button.ts";
import {NSelect} from "./input_select.ts";
import {NInputGroup, NInput} from "./input.ts";
import {NTabs, NSplit} from "./layout.ts";
import {NTag, NEmpty, tagColors} from "./dataview.ts";
import EditorJSON from "./EditorJSON.ts";
import {JSONSchema7} from "json-schema";
import ViewJSON, {NEmptyResponse, NResponseError} from "./ViewJSON.ts";
import ParamsList, {KVRow, NKeyValues} from "./ParamsList.ts";
import {css} from "../lib/styles.ts";
import {NCopyable} from "./copy.ts";
import {columnFrame} from "../plugins/frames.ts";

type Request = t.HTTPRequest;

const stats = css("display:flex; align-items:center; gap:8px; padding:0 10px; white-space:nowrap; color:var(--faint); font-size:11.5px; overflow:auto;", {
  " span:first-child": "padding:1px 5px; border-radius:2px; font-weight:600; background:color-mix(in srgb, currentColor 10%, transparent);",
});
const pre = css("height:100%; overflow:auto; white-space:pre-wrap; overflow-wrap:anywhere; padding:10px; box-sizing:border-box; font:13px/1.55 var(--mono);");
const auth = css("display:grid; grid-template-columns:auto minmax(0, 1fr); align-items:center; gap:12px; padding:12px;");

export function httpToCurl({url, method, body, headers}: t.HTTPRequest): string {
  const quote = (s: string) => `'${s.replaceAll("'", "'\\''")}'`;
  return [
    `curl -X ${quote(method)}`,
    ...headers.map(({key, value}) => `-H ${quote(key + ": " + value)}`),
    ...(body !== "" && !["GET", "HEAD"].includes(method) ? [`--data-raw ${quote(body)}`] : []),
    `--url ${quote(url)}`,
  ].join(" \\\n  ");
}

// Endpoint mode URL: base address + spec path with path parameter rows
// substituted into their {name} placeholders + query string from the query
// parameter rows. Values interpolate as-is, without URL-encoding.
function composeEndpointUrl(baseUrl: string, path: string, pathRows: KVRow[], queryRows: KVRow[]): string {
  const base = baseUrl.endsWith("/") ? baseUrl.slice(0, -1) : baseUrl;
  const relPath = path.startsWith("/") ? path : `/${path}`;
  const values = new Map(pathRows.map(({key, value}): [string, string] => [key, value]));
  const urlPath = relPath.replace(/\{([^{}]+)\}/g, (placeholder, name: string) => values.get(name) ?? placeholder);
  const query = queryRows.filter(({key, enabled}) => (enabled ?? true) && key !== "").map(({key, value}) => `${key}=${value}`).join("&");
  return `${base}${urlPath}${query === "" ? "" : `?${query}`}`;
}

function urlParts(url: string) {
  const hash = url.indexOf("#");
  const base = hash === -1 ? url : url.slice(0, hash);
  const fragment = hash === -1 ? "" : url.slice(hash);
  const start = base.indexOf("?");
  return {path: start === -1 ? base : base.slice(0, start), query: start === -1 ? "" : base.slice(start + 1), fragment};
}

function queryEditor(readUrl: () => string, onChange: (url: string) => void): HTMLElement {
  // Preserve the wire representation of untouched parameters, including flags and %20.
  const originals = new Map<KVRow, t.KV & {raw: string}>();
  const value: KVRow[] = [];
  for (const raw of urlParts(readUrl()).query.split("&")) {
    for (const [key, decoded] of new URLSearchParams("?" + raw)) {
      const row = {key, value: decoded};
      value.push(row);
      originals.set(row, {...row, raw});
    }
  }
  return ParamsList({
    value,
    keyLabel: "Parameter",
    checkboxes: true,
    on: {update: rows => {
      const {path, fragment} = urlParts(readUrl());
      const next = rows.filter(row => row.enabled ?? true).map(row => {
        const original = originals.get(row);
        if (original?.key === row.key && original.value === row.value)
          return original.raw;
        return new URLSearchParams([[row.key, row.value]]).toString();
      });
      onChange(path + (next.length === 0 ? "" : "?" + next.join("&")) + fragment);
    }},
  });
}

function sameRequest(a: Request, b: Request): boolean {
  return a.url === b.url && a.method === b.method && a.body === b.body &&
    a.headers.length === b.headers.length &&
    a.headers.every((h, i) => h.key === b.headers[i].key && h.value === b.headers[i].value);
}

function responseBadge(response: t.HTTPResponse): HTMLElement {
  const code = response.code;
  const statusName = code in HTTPCodes ? HTTPCodes[code as keyof typeof HTTPCodes] : undefined;
  const tooltip = statusName !== undefined ? `${code} ${statusName}` : `${code}`;

  const tagType =
    code < 300 ? "success" :
    code < 500 ? "warning" :
    "error";
  return NTag({
    label: tooltip,
    color: tagColors[tagType],
    tooltip: tooltip,
  });
}

export type HTTPRequestViewResult = {
  loaded(r: {request: Request}): void,
  push_history_entry(he: HistoryEntry): void,
  performError(message: string): void,
  unmount(): void,
};

export default function HTTPRequestView(
  el: HTMLElement,
  {
    initialRequest,
    showRequest = signal(true),
    schema,
    endpoint,
    on: {
      send: onSend,
      update: onUpdate = async () => {},
    },
  }: {
    initialRequest: t.HTTPRequest,
    showRequest?: Signal<boolean>,
    schema?: JSONSchema7,
    endpoint?: {
      baseUrl: string,
      path: string,
      info: t.EndpointInfo,
      pathParams: t.ParameterInfo[],
      queryParams: t.ParameterInfo[],
    },
    on: {
      send: (request: t.HTTPRequest) => Promise<void>,
      update?: (request: t.HTTPRequest) => Promise<void>,
    },
  },
): HTTPRequestViewResult {
  el.append(NEmpty({description: "Loading request..."}));

  const el_send = NButton({
    primary: true,
    on: {click: async () => {
      try {
        await onSend(currentRequest);
      } catch (e) {
        notification("error", "Send failed", {error: e});
        el_response.replaceChildren(NResponseError(String(e)));
      }
    }},
  }, glyph("play", 14), "Send");

  let currentRequest = initialRequest;

  const curl = m("pre", {class: pre});
  const previous = NTag({label: "Previous run", color: "var(--warn)"});
  let displayedRequest: Request | undefined;
  function syncPrevious() {
    if (displayedRequest === undefined || sameRequest(displayedRequest, currentRequest))
      previous.remove();
    else if (previous.parentElement === null)
      badgeContainer.prepend(previous);
  }
  let pending = 0;
  const updateRequest = (patch: Partial<t.HTTPRequest>): void => {
    pending++;
    el_send.disabled = true;
    currentRequest = {...currentRequest, ...patch};
    if (curl.firstChild !== null) {
      if (patch.method !== undefined || patch.url !== undefined)
        curl.textContent = httpToCurl(currentRequest);
      else
        curl.replaceChildren();
    }
    syncPrevious();

    onUpdate(currentRequest).catch(() => {}).finally(() => {
      pending--;
      el_send.disabled = pending > 0;
    });
  };

  // HTTPRequest has no parameter fields; endpoint parameter rows live here
  // and recompose the URL on edit.
  const toParamRows = (params: t.ParameterInfo[]): KVRow[] =>
    params.map(p => {
      const value = generateExampleValue(p.schema);
      return {key: p.name, value: typeof value === "string" ? value : JSON.stringify(value), enabled: true};
    });
  const pathRows: KVRow[] = endpoint === undefined ? [] : toParamRows(endpoint.pathParams);
  const queryRows: KVRow[] = endpoint === undefined ? [] : toParamRows(endpoint.queryParams);

  let el_url_input: HTMLInputElement | null = null;

  const recomposeUrl = (): void => {
    if (endpoint === undefined || el_url_input === null)
      return;
    const url = composeEndpointUrl(endpoint.baseUrl, endpoint.path, pathRows, queryRows);
    el_url_input.value = url;
    updateRequest({url});
  };

  const el_response = m("div", {class: "h100"}, NEmptyResponse());
  const el_view_response_body = ViewJSON("");
  const headers = m("div", {});
  const timing = m("div", {});
  const unmounts: (() => void)[] = [() => el_view_response_body.unmount()];
  const badgeContainer = m("div", {class: stats});
  const tabsElement = NTabs({
    trailing: badgeContainer,
    tabs: [
      {name: "Body", elem: el_view_response_body.el},
      {name: "Headers", style: {overflow: "auto"}, elem: headers},
      {name: "Timing", style: {overflow: "auto"}, elem: timing},
    ],
  });
  const push_history_entry = (he: HistoryEntry) => {
    if (he.kind !== t.Kind.HTTP)
      return;
    const {response, sent_at, received_at} = he;
    const duration = `${received_at.getTime() - sent_at.getTime()} ms`;
    const size = new Blob([response.body]).size;
    badgeContainer.replaceChildren(responseBadge(response), m("span", {}, duration), m("span", {}, formatSize(size)));
    displayedRequest = he.request;
    syncPrevious();
    el_view_response_body.update(response.body);
    headers.replaceChildren(NKeyValues(response.headers));
    timing.replaceChildren(NKeyValues([
      {key: "Sent", value: sent_at.toISOString()},
      {key: "Received", value: received_at.toISOString()},
      {key: "Elapsed", value: duration},
    ]));
    if (el_response.firstChild !== tabsElement)
      el_response.replaceChildren(tabsElement);
  };

  return {
    loaded(r: {request: Request}) {
      const request = r.request;
      currentRequest = {...request};

      const params = m("div", {class: "h100"});
      const refreshParams = () => {
        params.replaceChildren(queryEditor(() => currentRequest.url, value => {
          urlInput.el.value = value;
          updateRequest({url: value});
        }));
      };
      const urlInput = NInput({
        placeholder: "URL",
        value: request.url,
        disabled: endpoint !== undefined,
        on: {update: (url: string) => {
          const previousUrl = currentRequest.url;
          updateRequest({url});
          if (params.firstChild !== null && urlParts(previousUrl).query !== urlParts(url).query)
            refreshParams();
        }},
      });
      if (endpoint !== undefined) {
        currentRequest.url = composeEndpointUrl(endpoint.baseUrl, endpoint.path, pathRows, queryRows);
        el_url_input = urlInput.el;
        el_url_input.value = currentRequest.url;
      }

      const el_input_group = NInputGroup(
        {style: {
          display: "grid",
          gridTemplateColumns: "90px minmax(0, 1fr) auto",
        }},
        NSelect({
          options: Object.keys(Methods).map(method => ({label: method, value: method})),
          label: request.method,
          placeholder: request.method,
          disabled: endpoint !== undefined,
          on: {update: (method: string) => updateRequest({method})},
        }).el,
        urlInput.el,
        el_send.el,
      );

      let el_editor_body: HTMLElement | null = null;
      if (endpoint === undefined || request.method !== "GET") {
        const editor = EditorJSON({
          class: "h100",
          value: request.body,
          schema: schema,
          on: {update: (body: string) => updateRequest({body})},
        });
        el_editor_body = NCopyable(editor.el, () => currentRequest.body);
        unmounts.push(editor.destroy);
      }

      const requestTabs: Parameters<typeof NTabs>[0]["tabs"] = [];
      if (el_editor_body !== null)
        requestTabs.push({name: "Body", elem: el_editor_body});

      if (endpoint === undefined) {
        requestTabs.push({
          name: "Params",
          elem: params,
          style: {overflow: "auto"},
          onSelect: () => {
            if (params.firstChild === null)
              refreshParams();
          },
        });
      } else {
        for (const [name, rows] of [["Query", queryRows], ["Path", pathRows]] as const) {
          if (rows.length === 0)
            continue;
          requestTabs.push({
            name,
            style: {overflow: "auto"},
            elem: ParamsList({
              value: rows,
              keyLabel: "Parameter",
              fixed: true,
              fixedKeys: name === "Path",
              checkboxes: name === "Query",
              on: {update: recomposeUrl},
            }),
          });
        }
      }

      const headerList = m("div", {});
      const isAuth = (h: t.KV) => h.key.toLowerCase() === "authorization";
      const authorization = () => currentRequest.headers.find(isAuth);
      const authInput = NInput({
        placeholder: "Bearer …",
        on: {update: value => {
          const header = authorization();
          const headers = currentRequest.headers.flatMap(h => !isAuth(h) ? [h] : h === header && value !== "" ? [{...h, value}] : []);
          if (header === undefined && value !== "")
            headers.push({key: "Authorization", value});
          updateRequest({headers});
          headerList.replaceChildren();
        }},
      }).el;
      requestTabs.push({
        name: "Headers",
        style: {overflow: "auto"},
        elem: headerList,
        onSelect: () => {
          if (headerList.firstChild === null) {
            headerList.append(ParamsList({
              value: currentRequest.headers.map(h => ({...h})),
              on: {update: headers => updateRequest({headers: headers.map(h => ({...h}))})},
            }));
          }
        },
      }, {
        name: "Auth",
        elem: m("label", {class: auth}, "Authorization", authInput),
        onSelect: () => {authInput.value = authorization()?.value ?? "";},
      }, {
        name: "cURL",
        elem: NCopyable(curl, () => curl.textContent),
        onSelect: () => {
          if (curl.firstChild === null)
            curl.textContent = httpToCurl(currentRequest);
        },
      });
      if (endpoint !== undefined) {
        const spec = m("pre", {class: pre});
        requestTabs.push({
          name: "OpenAPI",
          elem: NCopyable(spec, () => spec.textContent),
          onSelect: () => {
            if (spec.firstChild === null)
              spec.textContent = JSON.stringify(endpoint.info, null, 2);
          },
        });
      }

      const el_req_tabs = NTabs({tabs: requestTabs});
      const split = NSplit(el_req_tabs, el_response, {direction: "horizontal", style: {minHeight: "0"}});
      unmounts.push(() => split.unmount());
      columnFrame({el, inputGroup: el_input_group, split, show_request: showRequest, unmounts});
    },
    push_history_entry,
    performError(message: string) {
      el_response.replaceChildren(NResponseError(message));
    },
    unmount() {
      for (const unmount of unmounts)
        unmount();
    },
  };
}
