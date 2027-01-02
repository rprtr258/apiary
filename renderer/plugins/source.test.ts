import {describe, test, expect, mock} from "bun:test";
import {Kind, TableInfo, MCPTool, MCPPrompt, MCPResource, MCPListItems, EndpointInfo} from "@/types.ts";
import {ok, err, Result} from "@/result.ts";
import {Item} from "./item.ts";

// Tests below drive the store-backed module chain (source.ts -> store.ts ->
// api.ts); bun runs without the Electron bridge and api.ts captures window.api
// at module load, so the api module is replaced with a recording stub before
// anything under test is imported. Results must be real ok()/err() values:
// the MCP fetchers call .map on them.
const apiCalls = {tables: [] as string[], mcp: [] as string[], endpoints: [] as string[]};
const tableInfo: TableInfo = {name: "users", rowCount: 3, sizeBytes: 128};
const mcpTool = {kind: "tool", name: "my-tool", description: "", inputSchema: {}} as unknown as MCPTool;
const mcpPrompt = {kind: "prompt", name: "my-prompt", description: "", arguments: []} as unknown as MCPPrompt;
const mcpResource = {kind: "resource", uri: "file:///r.txt", name: "my-resource", description: "", mimeType: ""} as unknown as MCPResource;
mock.module("../api.ts", () => ({
  api: {
    async requestListEndpointsHTTPSource(id: string): Promise<Result<EndpointInfo[]>> {
      apiCalls.endpoints.push(id);
      return apiCalls.endpoints.length === 1
        ? ok([{method: "GET", path: "/pets", summary: "", parameters: [], responses: {}}])
        : err("invalid spec");
    },
    async requestListTablesSQLSource(id: string): Promise<Result<TableInfo[]>> {
      apiCalls.tables.push(id);
      return ok([tableInfo]);
    },
    async mcpListItems(id: string): Promise<Result<MCPListItems>> {
      apiCalls.mcp.push(id);
      return ok({tools: [mcpTool], prompts: [mcpPrompt], resources: [mcpResource]});
    },
  },
}));

const {changed} = await import("./cache.ts");
const src = await import("./source.ts");
const {store} = await import("../store.ts");
const {default: HTTPSourceViewer} = await import("./http_source/viewer.ts");
const {composeVirtualKey, parseVirtualKey} = await import("./item.ts");
const {resolveIn, sourceTree, sourceChildren} = src;

function item(overrides: Partial<Item> & {key: string, label?: string}): Item {
  return {label: overrides.key, ...overrides};
}

describe("virtual key codec", () => {
  test("round-trips segments containing \":\" and \"/\" (HTTP endpoint keys)", () => {
    const segments = ["Pet", "GET /pet/:id"];
    const key = composeVirtualKey("HTTPSource", "src1", segments);
    const parsed = parseVirtualKey(key);
    expect(parsed.unwrap()).toEqual({kind: "HTTPSource", sourceID: "src1", segments});
  });

  test("round-trips segments with multiple colons", () => {
    const segments = [":a:b:c"];
    const parsed = parseVirtualKey(composeVirtualKey("MCP", "id1", segments));
    expect(parsed.unwrap().segments).toEqual(segments);
  });

  test("round-trips segments with backslashes", () => {
    const segments = ["back\\slash", "x:y"];
    const parsed = parseVirtualKey(composeVirtualKey("MCP", "id1", segments));
    expect(parsed.unwrap()).toEqual({kind: "MCP", sourceID: "id1", segments});
  });

  test("keeps \"/\" intact inside a single segment (MCP-style keys)", () => {
    const segments = ["Tools/fs/read_file"];
    const parsed = parseVirtualKey(composeVirtualKey("MCP", "id1", segments));
    expect(parsed.unwrap().segments).toEqual(segments);
  });

  test("parses legacy unescaped keys", () => {
    const parsed = parseVirtualKey("virtual:MCP:abc:Tools/tool-a");
    expect(parsed.unwrap()).toEqual({kind: "MCP", sourceID: "abc", segments: ["Tools/tool-a"]});
  });

  test("rejects non-virtual and truncated keys", () => {
    expect(parseVirtualKey("req-id-123").isNone()).toBe(true);
    expect(parseVirtualKey("virtual:MCP:abc").isNone()).toBe(true);
    expect(parseVirtualKey("virtual:").isNone()).toBe(true);
  });
});

describe("sourceTree materialization", () => {
  test("collapsed request row yields no children and never calls thunks", () => {
    let calls = 0;
    const root: Item = {
      key: "", label: "",
      children: () => {
        calls += 1;
        return [item({key: "a"})];
      },
    };
    const options = sourceTree("id1", "SQLSource", root, new Set(["other"]));
    expect(options).toEqual([]);
    expect(calls).toBe(0);
  });

  test("expanded request row materializes leaves with baked tag and composed keys", () => {
    const root: Item = {
      key: "", label: "",
      children: () => [item({key: "users", label: "users (3 rows)", badge: {label: "TBL", color: "white"}})],
    };
    const options = sourceTree("id1", "SQLSource", root, new Set(["id1"]));
    expect(options).toEqual([{
      key: "virtual:SQLSource:id1:users",
      label: "users (3 rows)",
      draggable: false,
      tag: {label: "TBL", color: "white"},
    }]);
  });

  test("keeps \"/\"-containing keys whole; leaves render before folders, each label-sorted", () => {
    const root: Item = {
      key: "", label: "",
      children: () => [
        item({key: "Zeta", label: "Zeta", children: () => [item({key: "z1", label: "z1"})]}),
        item({key: "GET /health", label: "/health/"}),
        item({key: "Alpha", label: "Alpha", children: () => []}),
        item({key: "GET /users/:id", label: "/users/:id/"}),
      ],
    };
    const options = sourceTree("id1", "HTTPSource", root, new Set(["id1"]));
    expect(options).toEqual([
      {
        key: "virtual:HTTPSource:id1:GET /health",
        label: "/health/",
        draggable: false,
      },
      {
        key: "virtual:HTTPSource:id1:GET /users/\\:id",
        label: "/users/:id/",
        draggable: false,
      },
      {
        key: "virtual:HTTPSource:id1:Alpha",
        label: "Alpha",
        draggable: false,
        children: [],
      },
      {
        key: "virtual:HTTPSource:id1:Zeta",
        label: "Zeta",
        draggable: false,
        children: [],
      },
    ]);
  });

  test("empty listing shows Loading... while in flight", () => {
    const loadingRoot: Item = {key: "", label: "", children: () => [], loading: () => true};
    const loadingOptions = sourceTree("id1", "MCP", loadingRoot, new Set(["id1"]));
    expect(loadingOptions).toEqual([{
      key: "virtual:loading:id1:MCP",
      label: "Loading...",
      disabled: true,
      draggable: false,
    }]);
  });

  test("empty listing shows (None) when not in flight", () => {
    const emptyRoot: Item = {key: "", label: "", children: () => []};
    const emptyOptions = sourceTree("id1", "MCP", emptyRoot, new Set(["id1"]));
    expect(emptyOptions).toEqual([{
      key: "virtual:empty:id1:MCP",
      label: "(None)",
      disabled: true,
      draggable: false,
    }]);
  });

  test("placeholder keys under nested folders include the folder path", () => {
    const root: Item = {
      key: "", label: "",
      children: () => [item({key: "Tools", label: "Tools", children: () => [], loading: () => true})],
    };
    const options = sourceTree("id1", "MCP", root, new Set(["id1", "virtual:MCP:id1:Tools"]));
    expect(options[0].children).toEqual([{
      key: "virtual:loading:id1:MCP:Tools",
      label: "Loading...",
      disabled: true,
      draggable: false,
    }]);
  });

  test("collapsed folders are expandable without calling their thunks", () => {
    let calls = 0;
    const root: Item = {
      key: "", label: "",
      children: () => [item({
        key: "Tools",
        label: "Tools",
        children: () => {
          calls += 1;
          return [item({key: "tool-a"})];
        },
      })],
    };
    const options = sourceTree("id1", "MCP", root, new Set(["id1"]));
    expect(options[0].children).toEqual([]);
    expect(calls).toBe(0);
  });
});

describe("resolveIn", () => {
  test("fires onOpen for a flat leaf", () => {
    let opened = 0;
    resolveIn([item({key: "a", onOpen: () => {
      opened += 1;
    }})], ["a"]);
    expect(opened).toBe(1);
  });

  test("walks structural folders (Tools/Prompts)", () => {
    let opened = 0;
    const items: Item[] = [item({
      key: "Tools",
      label: "Tools",
      children: () => [item({key: "tool-a", onOpen: () => {
        opened += 1;
      }})],
    })];
    resolveIn(items, ["Tools", "tool-a"]);
    expect(opened).toBe(1);
  });

  test("walks exact key segments (endpoint leaf, and leaf under a group folder)", () => {
    let opened = 0;
    const items: Item[] = [
      item({key: "GET /users/:id", onOpen: () => {
        opened += 1;
      }}),
      item({key: "Pet", children: () => [item({key: "POST /pet", onOpen: () => {
        opened += 10;
      }})]}),
    ];
    resolveIn(items, ["GET /users/:id"]);
    resolveIn(items, ["Pet", "POST /pet"]);
    expect(opened).toBe(11);
  });

  test("misses resolve silently without firing onOpen", () => {
    let opened = 0;
    const items: Item[] = [
      item({key: "GET /users/:id", onOpen: () => {
        opened += 1;
      }}),
      item({key: "Tools", children: () => [item({key: "tool-a"})]}),
    ];
    resolveIn(items, ["GET /users/nope"]);
    resolveIn(items, ["Tools", "tool-a", "deeper"]);
    resolveIn(items, ["missing"]);
    resolveIn(items, []);
    expect(opened).toBe(0);
  });
});

// Regression tests: source listings never loaded when their request row was
// expanded on app start. The sidebar (sidebar/tree.ts) materializes expanded
// rows inside its changed-signal subscriber generator; a fetch fired from
// there would notify `changed` synchronously, which calls .next() on the
// RUNNING subscriber generator - a hard JS error - aborting the fetch before
// the API call and leaving the listing stuck in loading state forever.
describe("source listing load (row expanded on start)", () => {
  const tick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

  const seedRequest = (id: string, kind: Kind): void => {
    store.requests[id] = {path: id, kind, subKind: ""};
  };

  // Mirror of sidebar/tree.ts's rebuild subscription: registered first, and
  // its registration render materializes the expanded row INSIDE the
  // subscriber generator frame.
  const withTreeMirror = (id: string, expanded: ReadonlySet<string>): (() => void) =>
    changed.sub(function*() {
      while (true) {
        yield;
        sourceChildren(id, expanded);
      }
    }());

  // Module-level caches (keyed by request id) survive --rerun-each file
  // repetitions, so fixed ids would make repetitions 2+ skip the fetch the
  // regression is about. A fresh id per file run keeps every repetition on the
  // fresh-fetch path.
  const freshID = (name: string): string => `${name}-${crypto.randomUUID()}`;

  test("HTTP source status shares the sidebar listing and refreshes only on spec edits", async () => {
    const id = freshID("test-http-source");
    seedRequest(id, Kind.HTTPSource);
    const el = document.createElement("div");
    const viewer = HTTPSourceViewer(el, {update: async () => {}});
    const expanded = new Set([id]);
    try {
      sourceChildren(id, expanded);
      viewer.loaded({
        id, path: id, kind: Kind.HTTPSource, serverUrl: "", specSource: "url",
        specData: "https://example.com/spec", auth: {type: "oauth", token: "secret"},
      });
      await tick();
      expect(el.textContent).toContain("1 endpoint.");
      expect(sourceChildren(id, expanded)?.[0].label).toBe("/pets/");
      const edit = async (placeholder: string): Promise<void> => {
        const input = el.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`);
        if (input === null)
          throw new Error(`Missing ${placeholder}`);
        input.value = "https://example.org";
        input.dispatchEvent(new Event("input"));
        await tick();
      };
      await edit("https://api.example.com");
      expect(apiCalls.endpoints).toEqual([id]);
      await edit("Spec URL");
      expect(el.textContent).toContain("Spec load failed: invalid spec");
      expect(sourceChildren(id, expanded)?.[0].label).toBe("(None)");
      expect(apiCalls.endpoints).toEqual([id, id]);
    } finally {
      viewer.unmount();
      delete store.requests[id];
    }
  });

  test("sql source subitems load when the row is expanded on start", async () => {
    const id = freshID("test-sql-source");
    seedRequest(id, Kind.SQLSource);
    const expanded = new Set([id]);
    const unmount = withTreeMirror(id, expanded);
    try {
      await tick();
      expect(apiCalls.tables).toEqual([id]);
      const options = sourceChildren(id, expanded) ?? [];
      expect(options).toHaveLength(1);
      expect(options[0]?.label).toBe("Tables");
      expanded.add(composeVirtualKey(Kind.SQLSource, id, ["Tables"]));
      const tables = sourceChildren(id, expanded)?.[0].children;
      expect(tables?.[0]?.label).toBe("users");
      expect(tables?.[0]?.children).toBeUndefined();
      expect(apiCalls.tables).toEqual([id]);
    } finally {
      unmount();
      delete store.requests[id];
    }
  });

  test("expanded mcp row eagerly loads tools, prompts and resources with one IPC call", async () => {
    const id = freshID("test-mcp-source");
    seedRequest(id, Kind.MCP);
    const expanded = new Set([
      id,
      composeVirtualKey(Kind.MCP, id, ["Tools"]),
      composeVirtualKey(Kind.MCP, id, ["Prompts"]),
      composeVirtualKey(Kind.MCP, id, ["Resources"]),
    ]);
    const unmount = withTreeMirror(id, expanded);
    try {
      await tick();
      expect(apiCalls.mcp).toEqual([id]); // tools, prompts and resources share one deduped call
      const options = sourceChildren(id, expanded) ?? [];
      const tools = options.find(option => option.label === "Tools")?.children ?? [];
      const prompts = options.find(option => option.label === "Prompts")?.children ?? [];
      const resources = options.find(option => option.label === "Resources")?.children ?? [];
      expect(tools.map(option => option.label)).toEqual(["my-tool"]);
      expect(prompts.map(option => option.label)).toEqual(["my-prompt"]);
      expect(resources.map(option => option.label)).toEqual(["my-resource"]);
    } finally {
      unmount();
      delete store.requests[id];
    }
  });
});
