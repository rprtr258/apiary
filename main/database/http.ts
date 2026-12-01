import {KV, HTTPRequest, HTTPResponse} from "@/types.ts";
import {get as getSettings} from "../settings.ts";

export const EmptyRequest: HTTPRequest = {
  url: "",
  method: "GET",
  body: "",
  headers: [],
};

export async function send(request: HTTPRequest): Promise<HTTPResponse> {
  const {httpTimeoutSec} = await getSettings();
  const response = await fetch(request.url, {
    method: request.method,
    headers: new Headers(request.headers.map(({key, value}): [string, string] => [key, value])),
    body: !["GET", "HEAD"].includes(request.method) ? request.body : undefined,
    signal: httpTimeoutSec > 0 ? AbortSignal.timeout(httpTimeoutSec * 1000) : undefined,
  });

  const body = await response.text();
  return {
    code: response.status,
    body,
    headers: Array.from(response.headers.entries().map(([key, value]): KV => ({key, value}))),
  };
}
