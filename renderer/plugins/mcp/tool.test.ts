import {describe, test, expect, spyOn} from "bun:test";
import {EditorState} from "@codemirror/state";
import {json} from "@codemirror/lang-json";
import {ensureSyntaxTree} from "@codemirror/language";
import {none} from "@/option.ts";
import {ok} from "@/result.ts";
import {api} from "../../api.ts";
import ToolViewer, {promptArgAt, toolContent} from "./tool.ts";

describe("toolContent", () => {
  test("preserves block order and renders untrusted text and URIs literally", () => {
    const el = toolContent({content: [
      {type: "text", text: "<script>bad()</script>\nline 2"},
      {type: "resource", resource: {uri: "file:///notes", text: "notes"}},
      {type: "resource_link", uri: "javascript:bad()", name: "reference", description: "details"},
    ]});
    expect([...el.children].map(node => node.textContent)).toEqual([
      "<script>bad()</script>\nline 2", "file:///notesnotes", "referencejavascript:bad()details",
    ]);
    expect(el.querySelector("script, a, [role=alert]")).toBeNull();
  });

  test("renders media and leaves other binary data in the raw view", () => {
    const el = toolContent({content: [
      {type: "image", data: "YWJj", mimeType: "image/png"},
      {type: "audio", data: "ZGVm", mimeType: "audio/wav"},
      {type: "resource", resource: {uri: "file:///binary", blob: "aGlq"}},
    ]});
    expect(el.querySelector("img")?.getAttribute("src")).toBe("data:image/png;base64,YWJj");
    expect(el.querySelector("audio[controls]")?.getAttribute("src")).toBe("data:audio/wav;base64,ZGVm");
    expect(el.textContent).toContain("file:///binary");
    expect(el.textContent).not.toContain("aGlq");
  });

  test("marks tool errors and retains their details", () => {
    const el = toolContent({isError: true, content: [{type: "text", text: "Invalid city"}]});
    expect(el.querySelector("[role=alert]")?.textContent).toBe("Tool error");
    expect(el.querySelector("pre")?.textContent).toBe("Invalid city");
  });

  test("distinguishes structured-only and empty responses", () => {
    const el = toolContent({content: [], structuredContent: {count: 2}});
    expect(el.querySelector("pre")?.textContent).toBe("{\n  \"count\": 2\n}");
    expect(toolContent({content: []}).textContent).toBe("No content returned");
  });
});

test("MCP tool errors keep the returned content and do not report success", async () => {
  const element = document.createElement("div");
  const container = {element, on: {show: () => {}, tab: () => {}, destroy: () => {}}};
  const call = spyOn(api, "mcpCallTool").mockResolvedValue(ok({isError: true, content: [{type: "text", text: "Unknown order"}]}));
  try {
    ToolViewer(container, {
      sourceID: "source", itemKey: "Tools/find",
      item: {kind: "tool", name: "find", description: "", inputSchema: {type: "object", properties: {}}},
    });
    const buttons = Array.from(element.querySelectorAll("button"));
    expect(buttons.some(el => el.textContent === "Result")).toBe(false);
    expect(element.querySelector("hr")?.style.cursor).toBe("col-resize");
    const button = buttons.find(el => el.textContent.endsWith("Call tool"));
    const rendered = new Promise<void>(resolve => {
      const observer = new MutationObserver(() => {
        if (element.textContent.includes("Unknown order")) {
          observer.disconnect();
          resolve();
        }
      });
      observer.observe(element, {childList: true, subtree: true});
    });
    button?.click();
    await rendered;
    expect(element.textContent).toContain("Error");
    expect(element.textContent).not.toContain("Success");
  } finally {
    container.on.destroy();
    call.mockRestore();
  }
});

function argAt(text: string, pos: number): ReturnType<typeof promptArgAt> {
  // The initial parse of a fresh EditorState has a small wall-clock budget and
  // may be cut mid-document under load (visible under the flaky-test clock
  // drift shim). Wait out the parse to completion, as a live editor would
  // have by typing time, so the test exercises promptArgAt's logic rather
  // than parse scheduling.
  const state = EditorState.create({doc: text, extensions: [json()]});
  ensureSyntaxTree(state, text.length, 1000);
  return promptArgAt(state, pos);
}

const ARGS = `{"department": "Eng", "name": "Al"}`;

describe("promptArgAt", () => {
  test("finds the argument under the caret with its partial value", () => {
    expect(argAt(ARGS, 32).unwrap()).toEqual({
      name: "name",
      value: "A",
      args: {department: "Eng"},
      from: 31,
      to: 33,
    });
  });

  test("excludes the completed argument from the context", () => {
    expect(argAt(ARGS, 17).unwrap().args).toEqual({name: "Al"});
  });

  test("accepts the caret right before the closing quote", () => {
    expect(argAt(ARGS, 33).unwrap().value).toEqual("Al");
  });

  test.each([
    ["rejects the caret inside a property name", ARGS, 24],
    ["rejects the caret outside string values (1)", ARGS, 20],
    ["rejects the caret outside string values (2)", ARGS, 34],
    ["rejects non-string values", `{"n": 1}`, 6],
    ["rejects an unparseable property name", `{"a\\": "b"}`, 8],
  ] as [name: string, text: string, pos: number][])("%s", (_name, text, pos) =>
    expect(argAt(text, pos)).toEqual(none));
});
