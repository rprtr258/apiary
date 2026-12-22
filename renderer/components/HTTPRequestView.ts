import * as t from "@/types.ts";
import {HistoryEntry, Method as Methods, HTTPCodes} from "@/types.ts";
import {generateExampleValue} from "@/example.ts";
import {m, setDisplay, DOMNode, Signal, signal} from "../lib/utils.ts";
import notification from "../lib/notification.ts";
import NButton from "./button.ts";
import {NSelect} from "./input_select.ts";
import {NInputGroup, NInput} from "./input.ts";
import {NTabs, NSplit} from "./layout.ts";
import {NTag, NTable, NEmpty, tagColors} from "./dataview.ts";
import EditorJSON from "./EditorJSON.ts";
import {JSONSchema7} from "json-schema";
import ViewJSON from "./ViewJSON.ts";
import ParamsList, {KVRow} from "./ParamsList.ts";

type Request = t.HTTPRequest;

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

// function responseBodyLanguage(contentType: string): string {
//   for (const [key, value] of Object.entries({
//     "application/json;": "json",
//     "text/html;": "html",
//   })) {
//     if (contentType.startsWith(key)) {
//       return value;
//     }
//   }
//   return "text";
// };

function responseBadge(response: t.HTTPResponse): HTMLElement {
  const code = response.code;
  const statusName = code in HTTPCodes ? HTTPCodes[code as keyof typeof HTTPCodes] : undefined;
  const tooltip = statusName !== undefined ? `${code} ${statusName}` : `${code}`;

  const tagType =
    code < 300 ? "success" :
    code < 500 ? "warning" :
    "error";
  return NTag({
    label: `${code}`,
    color: tagColors[tagType],
    tooltip: tooltip,
  });
}

export type HTTPRequestViewResult = {
  loaded(r: {request: Request}): void,
  push_history_entry(he: HistoryEntry): void,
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
      }
    }},
  }, "Send");

  let currentRequest = initialRequest;

  const updateRequest = (patch: Partial<t.HTTPRequest>): void => {
    el_send.disabled = true;
    const newRequest = currentRequest;
    Object.assign(newRequest, patch);
    currentRequest = newRequest;

    onUpdate(currentRequest).then(() => {
      el_send.disabled = false;
    }).catch(() => {
      el_send.disabled = false;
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

  const el_response = NEmpty({description: "Send request to see the response."});
  const el_view_response_body = ViewJSON("");
  const tbody = m("tbody", {});
  const el_headers_table = NTable({
    size: "small",
    "single-column": true,
    "single-line": false,
    style: {
      borderCollapse: "collapse",
    },
  }, [
    m("colgroup", {},
      m("col", {style: {width: "30%"}}),
      m("col", {style: {width: "70%"}}),
    ),
    m("thead", {},
      m("tr", {},
        m("th", {}, "NAME"),
        m("th", {}, "VALUE"),
      ),
    ),
    tbody,
  ]);
  const unmounts: (() => void)[] = [() => el_view_response_body.unmount()];
  const badgeContainer = m("span", {});
  let tabsReplaced = false;
  const tabsElement = NTabs({
    tabs: [
      {
        name: badgeContainer,
        disabled: true,
      },
      {
        name: "Body",
        elem: el_view_response_body.el,
      },
      {
        name: "Headers",
        style: {
          flexGrow: "1",
          overflowY: "auto",
        },
        elem: el_headers_table,
      },
    ],
  });
  const update_response = (response: t.HTTPResponse | undefined) => {
    if (response === undefined)
      return;

    badgeContainer.replaceChildren(responseBadge(response));
    el_view_response_body.update(response.body);
    tbody.replaceChildren(...response.headers.map((header: t.KV) => m("tr", {},
      m("td", {style: {border: "1px solid var(--hair)"}}, header.key),
      m("td", {style: {border: "1px solid var(--hair)", wordBreak: "break-word"}}, header.value),
    )));
    if (!tabsReplaced) {
      el_response.replaceChildren(tabsElement);
      tabsReplaced = true;
    }
  };

  const push_history_entry = (he: HistoryEntry) => {
    update_response(he.response as t.HTTPResponse);
  };

  return {
    loaded(r: {request: Request}) {
      const request = r.request;
      currentRequest = request;

      const urlInput = NInput({
        placeholder: "URL",
        value: request.url,
        disabled: endpoint !== undefined,
        on: {update: (url: string) => updateRequest({url})},
      });
      if (endpoint !== undefined) {
        currentRequest.url = composeEndpointUrl(endpoint.baseUrl, endpoint.path, pathRows, queryRows);
        el_url_input = urlInput.el;
        el_url_input.value = currentRequest.url;
      }

      const el_input_group = NInputGroup(
        {style: {
          display: "grid",
          gridTemplateColumns: "1fr 10fr 1fr",
        }},
        NSelect({
          options: Object.keys(Methods).map(method => ({label: method, value: method})),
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
        el_editor_body = editor.el;
        unmounts.push(editor.destroy);
      }

      const requestTabs: {name: DOMNode, class?: string, style?: Partial<CSSStyleDeclaration>, elem: DOMNode}[] = [];
      if (el_editor_body !== null)
        requestTabs.push({name: "Body", class: "h100", elem: el_editor_body});
      if (endpoint !== undefined && endpoint.queryParams.length > 0)
        requestTabs.push({
          name: "Query",
          style: {
            display: "flex",
            flexDirection: "column",
            flexGrow: "1",
          },
          elem: ParamsList({
            value: queryRows,
            fixed: true,
            checkboxes: true,
            on: {update: () => recomposeUrl()},
          }),
        });
      if (endpoint !== undefined && endpoint.pathParams.length > 0)
        requestTabs.push({
          name: "Path",
          style: {
            display: "flex",
            flexDirection: "column",
            flexGrow: "1",
          },
          elem: ParamsList({
            value: pathRows,
            fixed: true,
            fixedKeys: true,
            on: {update: () => recomposeUrl()},
          }),
        });
      requestTabs.push({
        name: "Headers",
        style: {
          display: "flex",
          flexDirection: "column",
          flexGrow: "1",
        },
        elem: ParamsList({
          value: request.headers,
          on: {update: (value: t.KV[]): void => updateRequest({headers: value})},
        }),
      });

      const el_req_tabs = NTabs({
        class: "h100",
        tabs: requestTabs,
      });

      const split = NSplit(el_req_tabs, el_response, {direction: "horizontal", style: {minHeight: "0"}});
      unmounts.push(() => split.unmount());
      const el_container = m("div", {
        class: "h100",
        style: {
          display: "flex",
          flexDirection: "column",
          width: "100%",
        },
      }, el_input_group, split.element);
      unmounts.push(showRequest.sub(function*() {
        while (true) {
          const show_request = yield;
          split.leftVisible = show_request;
          setDisplay(el_input_group, show_request);
        }
      }()));
      el.replaceChildren(el_container);
    },
    push_history_entry,
    unmount() {
      for (const unmount of unmounts) {
        unmount();
      }
    },
  };
}
