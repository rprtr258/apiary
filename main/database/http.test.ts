import {describe, test, expect, mock, beforeEach, afterEach} from "bun:test";
import {mkdtemp, rm, writeFile} from "fs/promises";
import {tmpdir} from "os";
import path from "path";
import {send} from "./http.ts";
import {setSettingsPath} from "../settings.ts";
import {HTTPRequest, KV} from "@/types.ts";

const mockFetch = mock((_0: string, _1: RequestInit) => new Promise(resolve => resolve(new Response("OK", {
  status: 200,
  statusText: "OK",
  headers: {"Content-Type": "text/plain", "X-Custom": "foobar"},
}))));
globalThis.fetch = mockFetch as unknown as typeof globalThis.fetch;

function makeRequest(overrides?: Partial<HTTPRequest>): HTTPRequest {
  return {
    url: "https://example.com/api/users",
    method: "GET",
    body: "",
    headers: [],
    ...overrides,
  };
}

describe("sendHTTP", () => {
  test("sends a GET request and returns response", async () => {
    const result = await send(makeRequest());

    expect(result.code).toBe(200);
    expect(result.body).toBe("OK");
    expect(mockFetch).toHaveBeenCalledWith(
      "https://example.com/api/users",
      expect.objectContaining({method: "GET"}),
    );
  });

  test("sends custom headers", async () => {
    const headers: KV[] = [
      {key: "Authorization", value: "Bearer token123"},
      {key: "Accept", value: "application/json"},
    ];

    mockFetch.mockClear();
    await send(makeRequest({headers}));

    const calls = mockFetch.mock.calls;
    expect(calls).toHaveLength(1);
    const [url, opts] = calls[0];
    expect(url).toBe("https://example.com/api/users");
    const hdrs = opts.headers as Headers;
    expect(hdrs.get("authorization")).toBe("Bearer token123");
    expect(hdrs.get("accept")).toBe("application/json");
  });

  test("sends body for POST requests", async () => {
    const body = JSON.stringify({name: "test"});

    await send(makeRequest({
      method: "POST",
      body,
    }));

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: "POST",
        body,
      }),
    );
  });

  test("does not send body for GET requests", async () => {
    await send(makeRequest({method: "GET", body: "should-not-send"}));

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: "GET",
        body: undefined,
      }),
    );
  });

  test("does not send body for HEAD requests", async () => {
    await send(makeRequest({method: "HEAD", body: "should-not-send"}));

    expect(mockFetch).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        method: "HEAD",
        body: undefined,
      }),
    );
  });

  test("converts response headers to KV array", async () => {
    const result = await send(makeRequest());

    const contentType = result.headers.find(h => h.key === "content-type");
    expect(contentType?.value).toBe("text/plain");
    const custom = result.headers.find(h => h.key === "x-custom");
    expect(custom?.value).toBe("foobar");
  });

  test("handles error status codes", async () => {
    mockFetch.mockImplementationOnce(async (_0: string, _1: RequestInit) => new Promise(resolve => resolve(new Response("Not Found", {
      status: 404,
      statusText: "Not Found",
    }))));

    const result = await send(makeRequest());
    expect(result.code).toBe(404);
    expect(result.body).toBe("Not Found");
  });

  test("throws on network error", async () => {
    mockFetch.mockImplementationOnce(async (_0: string, _1: RequestInit) => new Promise((_resolve, reject) => {
      reject(new Error("ECONNREFUSED"));
    }));

    await expect(send(makeRequest())).rejects.toThrow("ECONNREFUSED");
  });

  // The settings path is process-wide (bun test runs all files in one
  // process): point it at a temp file so other tests' settings cannot leak
  // in, and restore the no-file default afterwards.
  describe("timeout", () => {
    let dir: string;

    beforeEach(async () => {
      dir = await mkdtemp(path.join(tmpdir(), "apiary-http-timeout-"));
      setSettingsPath(path.join(dir, "settings.json"));
    });

    afterEach(async () => {
      await rm(dir, {recursive: true, force: true});
      setSettingsPath("settings.json");
    });

    test("passes an abort signal when httpTimeoutSec is set", async () => {
      await writeFile(path.join(dir, "settings.json"), JSON.stringify({httpTimeoutSec: 30}));

      mockFetch.mockClear();
      await send(makeRequest());

      const [, opts] = mockFetch.mock.calls[0];
      expect(opts.signal).toBeInstanceOf(AbortSignal);
      expect((opts.signal as AbortSignal).aborted).toBe(false);
    });

    test("passes no signal when httpTimeoutSec is 0 (default)", async () => {
      mockFetch.mockClear();
      await send(makeRequest());

      const [, opts] = mockFetch.mock.calls[0];
      expect(opts.signal).toBeUndefined();
    });
  });
});
