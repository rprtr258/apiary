import * as t from "@/types.ts";
import {api} from "../api.ts";
import HTTPRequestView, {HTTPRequestViewResult} from "./HTTPRequestView.ts";
import {JSONSchema7} from "json-schema";
import {m, signal} from "../lib/utils.ts";
import {NEmpty} from "./dataview.ts";
import {Container} from "../layout/manager.ts";

export type EndpointViewerProps = {
  sourceID: string,
  endpointInfo: t.EndpointInfo,
};

export default function EndpointViewer(
  container: Container,
  {sourceID, endpointInfo}: EndpointViewerProps,
): HTTPRequestViewResult {
  const el: HTMLElement = container.element;

  const loadEndpointData = async (): Promise<{
    exampleRequest: t.HTTPRequest,
    schema?: JSONSchema7,
    serverUrl: string,
  }> => {
    const sourceRes = await api.get(sourceID);
    if (sourceRes.kind === "err") {
      throw new Error(`Could not load source: ${sourceRes.value}`);
    }
    const source = sourceRes.value.Request;
    if (source.kind !== t.Kind.HTTPSource) {
      throw new Error(`Request ${sourceID} is not an HTTP source`);
    }

    const content = endpointInfo.requestBody?.content;
    const schema: JSONSchema7 | undefined =
      content !== undefined && "application/json" in content ?
        content["application/json"].schema :
        undefined;

    const exampleRes = await api.requestGenerateExampleRequestHTTPSource(sourceID, {method: endpointInfo.method, path: endpointInfo.path});
    if (exampleRes.kind === "err") {
      throw new Error(`Could not generate example request: ${exampleRes.value}`);
    }

    return {
      exampleRequest: exampleRes.value,
      schema,
      serverUrl: source.serverUrl,
    };
  };

  el.replaceChildren(NEmpty({description: "Loading endpoint..."}));

  let httpRequestView: HTTPRequestViewResult | null = null;

  loadEndpointData().then(({exampleRequest, schema, serverUrl}) => {
    httpRequestView = HTTPRequestView(el, {
      initialRequest: exampleRequest,
      showRequest: signal(true),
      schema,
      endpoint: {
        baseUrl: serverUrl,
        path: endpointInfo.path,
        pathParams: endpointInfo.parameters.filter(p => p.in === "path"),
        queryParams: endpointInfo.parameters.filter(p => p.in === "query"),
      },
      on: {send: async (request: t.HTTPRequest) => {
        const res = await api.requestPerformVirtualEndpointHTTPSource(sourceID, {method: endpointInfo.method, path: endpointInfo.path}, request);
        if (res.kind === "err")
          throw new Error(`Could not perform request: ${res.value}`);
        httpRequestView?.push_history_entry(res.value);
      }},
    });

    httpRequestView.loaded({
      request: exampleRequest,
    });
  }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    el.replaceChildren(m("div", {class: "h100", style: {color: "var(--err)"}}, `Error: ${message}`));
  });

  return {
    loaded(r: {request: t.HTTPRequest}) {
      httpRequestView?.loaded(r);
    },
    push_history_entry(he: t.HistoryEntry) {
      httpRequestView?.push_history_entry(he);
    },
    unmount() {
      httpRequestView?.unmount();
    },
  };
}
