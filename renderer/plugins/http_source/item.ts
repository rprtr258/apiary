import * as t from "@/types.ts";
import {Item, ItemBadge} from "../item.ts";
import {createSourceCache, isStale} from "../cache.ts";
import {api} from "../../api.ts";
import {store} from "../../store.ts";

const httpMethodPropsMap: Record<string, ItemBadge> = {
  "GET":     {label: "GET",     background: "color-mix(in srgb, var(--green) 25%, transparent)", color: "var(--green)"},
  "POST":    {label: "POST",    background: "color-mix(in srgb, var(--accent) 25%, transparent)", color: "var(--accent)"},
  "PUT":     {label: "PUT",     background: "color-mix(in srgb, var(--warn) 25%, transparent)", color: "var(--warn)"},
  "DELETE":  {label: "DELETE",  background: "color-mix(in srgb, var(--err) 25%, transparent)", color: "var(--err)"},
  "PATCH":   {label: "PATCH",   background: "color-mix(in srgb, var(--type) 25%, transparent)", color: "var(--type)"},
  "HEAD":    {label: "HEAD",    background: "color-mix(in srgb, var(--ok) 25%, transparent)", color: "var(--ok)"},
  "OPTIONS": {label: "OPTIONS", background: "color-mix(in srgb, var(--result) 25%, transparent)", color: "var(--result)"},
};
function httpMethodProps(method: string): ItemBadge {
  const upperMethod = method.toUpperCase();
  if (upperMethod in httpMethodPropsMap)
    return httpMethodPropsMap[upperMethod];
  return {label: method, background: "color-mix(in srgb, var(--faint) 25%, transparent)", color: "var(--faint)"};
}

function formatEndpointLabel(endpoint: t.EndpointInfo): string {
  const {path} = endpoint;
  const formattedPath = path === "" ? "/" : path.startsWith("/") ? path : `/${path}`;
  const pathWithTrailingSlash = formattedPath.endsWith("/") ? formattedPath : `${formattedPath}/`;
  return pathWithTrailingSlash;
}

export const endpointsCache = createSourceCache<t.EndpointInfo>(
  id => api.requestListEndpointsHTTPSource(id),
  "Could not fetch endpoints",
);

// Item keys keep the full "<method> <path>" form as pure identity (virtual
// keys, tab dedup) — the sidebar structure is built explicitly below, never
// derived from the key
function endpointKey(endpoint: t.EndpointInfo): string{
  return `${endpoint.method} ${endpoint.path}`;
}

export const componentType = "EndpointViewer";
export type StateHTTPSourceEndpoint = {
  sourceID: string,
  itemKey: string,
  endpointInfo: t.EndpointInfo,
};

function toEndpointNode(id: t.RequestID, endpoint: t.EndpointInfo): Item {
  const key = endpointKey(endpoint);
  return {
    key,
    itemKey: key,
    label: formatEndpointLabel(endpoint),
    badge: httpMethodProps(endpoint.method),
    onOpen: () => store.openViewer(key, componentType, {
      sourceID: id,
      itemKey: key,
      endpointInfo: endpoint,
    }),
  };
};

// Sidebar layout: endpoints without a swagger group first as a plain list,
// then one folder per group; endpoints stay flat everywhere (no method or
// path-part nesting)
function toSourceNodes(id: t.RequestID): Item[] {
  if (isStale(endpointsCache, id))
    void endpointsCache.fetch(id);
  const endpoints = endpointsCache.get(id)?.items ?? [];
  const ungrouped = endpoints.filter(ep => ep.group === undefined).map(ep => toEndpointNode(id, ep));
  const groups = new Map<string, t.EndpointInfo[]>();
  for (const ep of endpoints) {
    if (ep.group === undefined)
      continue;
    const bucket = groups.get(ep.group);
    if (bucket === undefined)
      groups.set(ep.group, [ep]);
    else
      bucket.push(ep);
  }
  return [...ungrouped, ...[...groups.entries()].map(([name, eps]) => ({
    key: name,
    label: name,
    children: () => eps.map(ep => toEndpointNode(id, ep)),
  }))];
}

export function root(id: t.RequestID): Item {
  return {
    key: "",
    label: "",
    badge: {label: "HTTP/", color: "var(--green)"},
    cached: () => (endpointsCache.get(id)?.items ?? []).map(ep => toEndpointNode(id, ep)),
    children: () => toSourceNodes(id),
    loading: () => endpointsCache.get(id)?.loading ?? false,
    refresh: () => endpointsCache.fetch(id),
  };
}
