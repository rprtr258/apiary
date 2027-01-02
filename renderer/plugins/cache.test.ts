import {requireNonNull} from "@/shared.ts";
import {RequestID} from "@/types.ts";
import {describe, test, expect} from "bun:test";
import {Result} from "@/result.ts";
import {ok, err} from "@/result.ts";
import {STALE_AFTER, createSourceCache, isStale, listChildren} from "./cache.ts";

function testCache(fetcher: (id: RequestID) => Promise<Result<string[]>>) {
  return createSourceCache(fetcher, "test");
}

describe("createSourceCache", () => {
  test("fetch stores fetched items as fresh", async () => {
    const cache = testCache(id => Promise.resolve(ok([`item-${id}`])));
    expect(cache.get("a")).toBeUndefined();
    await cache.fetch("a");
    const entry = cache.get("a");
    expect(entry?.items).toEqual(["item-a"]);
    expect(entry?.loading).toBe(false);
    expect(isStale(cache, "a")).toBe(false);
  });

  test("fetch error marks the entry recently attempted and not stale", async () => {
    const cache = testCache(() => Promise.resolve(err("boom")));
    await cache.fetch("a");
    const entry = cache.get("a");
    expect(entry?.items).toEqual([]);
    expect(entry?.error).toBe("boom");
    expect(entry?.loading).toBe(false);
    expect(isStale(cache, "a")).toBe(false);
  });

  test("an old listing cannot replace the results for an edited source", async () => {
    const old = Promise.withResolvers<Result<string[]>>();
    let calls = 0;
    const cache = testCache(() => ++calls === 1 ? old.promise : Promise.resolve(ok(["new"])));
    const first = cache.fetch("a");
    await Promise.resolve();
    cache.invalidate("a");
    await cache.fetch("a");
    old.resolve(ok(["old"]));
    await first;
    expect(cache.get("a")?.items).toEqual(["new"]);
  });

  test("failed refresh keeps previously fetched items", async () => {
    let fail = false;
    const cache = testCache(() => Promise.resolve(fail ? err("boom") : ok(["x"])));
    await cache.fetch("a");
    fail = true;
    const entry = cache.get("a");
    requireNonNull(entry).lastFetch = Date.now() - STALE_AFTER - 1; // backdate past the window
    await cache.fetch("a");
    expect(cache.get("a")?.items).toEqual(["x"]);
    expect(isStale(cache, "a")).toBe(false);
  });

  test("ensureFresh skips fresh entries and refetches stale ones", async () => {
    let calls = 0;
    const cache = testCache(() => {
      calls += 1;
      return Promise.resolve(ok([String(calls)]));
    });
    await cache.ensureFresh(["a"]);
    expect(calls).toBe(1);
    await cache.ensureFresh(["a"]); // fresh -> skipped
    expect(calls).toBe(1);

    const entry = cache.get("a");
    expect(entry).toBeDefined();
    requireNonNull(entry).lastFetch = Date.now() - STALE_AFTER - 1; // backdate past the window
    await cache.ensureFresh(["a"]);
    expect(calls).toBe(2);
    expect(cache.get("a")?.items).toEqual(["2"]);
  });

  test("ensureFresh skips in-flight entries", async () => {
    let calls = 0;
    let resolveFetch: (res: Result<string[]>) => void = () => {};
    const cache = testCache(() => new Promise<Result<string[]>>(resolve => {
      calls += 1;
      resolveFetch = resolve;
    }));
    const first = cache.fetch("a"); // in flight
    await cache.ensureFresh(["a"]);
    expect(calls).toBe(1);
    resolveFetch(ok(["x"]));
    await first;
  });

  test("seed stores items on ok and resets on err", () => {
    const cache = testCache(() => Promise.resolve(ok([])));
    cache.seed("a", ok(["x"]));
    expect(cache.get("a")?.items).toEqual(["x"]);
    expect(cache.get("a")?.loading).toBe(false);
    expect(isStale(cache, "a")).toBe(false);
    cache.seed("a", err("bad"));
    expect(cache.get("a")?.items).toEqual([]);
    expect(cache.get("a")?.lastFetch).toBeGreaterThan(0);
    expect(isStale(cache, "a")).toBe(false);
  });

  test("a listing from the old connection cannot repopulate a dropped cache", async () => {
    const cache = testCache(async () => ok(["old"]));
    const pending = cache.fetch("a");
    await Promise.resolve();
    cache.drop("a");
    await pending;
    expect(cache.get("a")).toBeUndefined();
    expect(isStale(cache, "a")).toBe(true);
  });

  test("a seeded listing wins over a delayed fetch", async () => {
    const cache = testCache(async () => ok(["old"]));
    const pending = cache.fetch("a");
    await Promise.resolve();
    cache.seed("a", ok(["new"]));
    await pending;
    expect(cache.get("a")?.items).toEqual(["new"]);
  });

  test("invalidate drops items and marks the entry in-flight", () => {
    const cache = testCache(() => Promise.resolve(ok(["x"])));
    cache.seed("a", ok(["x"]));
    cache.invalidate("a");
    const entry = cache.get("a");
    expect(entry?.items).toEqual([]);
    expect(entry?.loading).toBe(true);
    expect(entry?.lastFetch).toBe(0);
  });
});

describe("listChildren", () => {
  test("maps fresh entries to nodes without refetching", () => {
    let calls = 0;
    const cache = testCache(() => {
      calls += 1;
      return Promise.resolve(ok([String(calls)]));
    });
    cache.seed("a", ok(["x", "y"]));
    const nodes = listChildren(cache, "a", entry => ({key: entry, label: entry}));
    expect(nodes).toEqual([{key: "x", label: "x"}, {key: "y", label: "y"}]);
    expect(calls).toBe(0);
  });

  test("fires a staleness-guarded fetch and serves the current items", async () => {
    let calls = 0;
    const cache = testCache(() => {
      calls += 1;
      return Promise.resolve(ok([String(calls)]));
    });
    cache.seed("a", ok(["x"]));
    const entry = cache.get("a");
    requireNonNull(entry).lastFetch = Date.now() - STALE_AFTER - 1; // backdate past the window
    const nodes = listChildren(cache, "a", entry => ({key: entry, label: entry}));
    expect(nodes).toEqual([{key: "x", label: "x"}]); // stale items served immediately
    await new Promise(resolve => setTimeout(resolve, 0)); // fetch starts on the next microtask
    expect(calls).toBe(1); // refresh fired in the background
    expect(cache.get("a")?.items).toEqual(["1"]);
  });

  test("missing entries fetch and yield no nodes", async () => {
    let calls = 0;
    const cache = testCache(() => {
      calls += 1;
      return Promise.resolve(ok(["x"]));
    });
    const nodes = listChildren(cache, "a", entry => ({key: entry, label: entry}));
    expect(nodes).toEqual([]);
    await new Promise(resolve => setTimeout(resolve, 0)); // fetch starts on the next microtask
    expect(calls).toBe(1);
    expect(cache.get("a")?.items).toEqual(["x"]);
  });

  test("failed fetch does not refetch on repeated tree materialization", async () => {
    let calls = 0;
    const cache = testCache(() => {
      calls += 1;
      return Promise.resolve(err("boom"));
    });
    listChildren(cache, "a", entry => ({key: entry, label: entry})); // first materialization fires the fetch
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(calls).toBe(1);
    listChildren(cache, "a", entry => ({key: entry, label: entry})); // failure bumps the changed signal
    listChildren(cache, "a", entry => ({key: entry, label: entry}));
    expect(calls).toBe(1); // no refetch storm
  });
});
