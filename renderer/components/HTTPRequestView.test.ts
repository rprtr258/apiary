import {describe, expect, test} from "bun:test";
import {EditorView} from "@codemirror/view";
import {HTTPRequest, Kind} from "@/types.ts";
import HTTPRequestView, {httpToCurl} from "./HTTPRequestView.ts";
import {signal} from "../lib/utils.ts";

function setup(headers: HTTPRequest["headers"] = [{key: "X-Test", value: "kept"}]) {
  const request: HTTPRequest = {
    method: "POST",
    url: "https://example.test/items?tag=one&tag=two#anchor",
    body: "{\"value\":1}",
    headers,
  };
  const host = document.createElement("div");
  const showRequest = signal(true);
  let latest = request;
  const view = HTTPRequestView(host, {
    initialRequest: request,
    showRequest,
    on: {
      send: () => Promise.resolve(),
      update: r => {
        latest = r;
        return Promise.resolve();
      },
    },
  });
  view.loaded({request});
  return {
    view, host, showRequest,
    current: () => latest,
    select: (name: string) => {
      const button = Array.from(host.querySelectorAll("button")).find(el => el.textContent === name);
      expect(button).toBeDefined();
      button?.click();
    },
  };
}

function edit(input: HTMLInputElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event("input", {bubbles: true}));
}

describe("HTTP request", () => {
  test("method changes preserve the body and editor", () => {
    const {view, host, current, showRequest} = setup();
    try {
      const method = host.querySelector("select") as HTMLSelectElement;
      const body = host.querySelector(".cm-editor") as HTMLElement;
      method.selectedIndex = 1;
      method.dispatchEvent(new Event("change"));
      expect(current().method).toBe("GET");
      expect(current().body).toBe("{\"value\":1}");
      expect(host.querySelector(".cm-editor")).toBe(body);
      expect(EditorView.findFromDOM(body)?.state.doc.toString()).toBe(current().body);
      showRequest.value = false;
      expect(method.parentElement?.style.display).toBe("none");
      showRequest.value = true;
      expect(method.parentElement?.style.display).toBe("grid");
    } finally {
      view.unmount();
    }
  });

  test("params preserve repeated keys and fragments, and follow direct URL edits", () => {
    const {view, select, current, host} = setup();
    try {
      select("Params");
      const values = () => Array.from(host.querySelectorAll<HTMLInputElement>(`input[placeholder="Value"]`));
      expect(values().map(el => el.value)).toEqual(["one", "two"]);
      edit(values()[1], "x&y");
      expect(current().url).toBe("https://example.test/items?tag=one&tag=x%26y#anchor");
      const toggle = host.querySelector(`input[type="checkbox"]`) as HTMLInputElement;
      toggle.checked = false;
      toggle.dispatchEvent(new Event("change"));
      expect(current().url).toBe("https://example.test/items?tag=x%26y#anchor");
      edit(host.querySelector(`input[placeholder="URL"]`) as HTMLInputElement, "/?name=Alice");
      expect(values().map(el => el.value)).toEqual(["Alice"]);
    } finally {
      view.unmount();
    }
  });

  test("path changes retain disabled rows and edits preserve untouched query bytes", () => {
    const {view, select, current, host} = setup();
    try {
      const url = host.querySelector("input[placeholder='URL']") as HTMLInputElement;
      edit(url, "/?sig=a%20b&flag&x=1");
      select("Params");
      const toggle = host.querySelector("input[type='checkbox']") as HTMLInputElement;
      toggle.checked = false;
      toggle.dispatchEvent(new Event("change"));
      expect(current().url).toBe("/?flag&x=1");
      edit(url, "/new?flag&x=1#end");
      toggle.checked = true;
      toggle.dispatchEvent(new Event("change"));
      edit(host.querySelectorAll<HTMLInputElement>("input[placeholder='Value']")[2], "3");
      expect(current().url).toBe("/new?sig=a%20b&flag&x=3#end");
    } finally {
      view.unmount();
    }
  });

  test("clearing Auth removes duplicate headers regardless of case", () => {
    const {view, select, current, host} = setup([{key: "Authorization", value: "a"}, {key: "authorization", value: "b"}]);
    try {
      select("Auth");
      edit(host.querySelector("input[placeholder='Bearer …']") as HTMLInputElement, "");
      expect(current().headers).toEqual([]);
    } finally {
      view.unmount();
    }
  });

  test("a late response belongs to the request that was sent", () => {
    const {view, current, host} = setup();
    try {
      const sent = current();
      const url = host.querySelector("input[placeholder='URL']") as HTMLInputElement;
      edit(url, "/new");
      view.push_history_entry({
        kind: Kind.HTTP, sent_at: new Date(500), received_at: new Date(642),
        request: sent, response: {body: "{}", headers: [], code: 200},
      });
      expect(host.textContent).toContain("Previous run");
      edit(url, sent.url);
      expect(host.textContent).not.toContain("Previous run");
    } finally {
      view.unmount();
    }
  });

  test("Auth edits the Authorization header and cURL quotes the latest values", () => {
    const {view, select, current, host} = setup();
    try {
      select("Headers");
      select("Auth");
      edit(host.querySelector(`input[placeholder="Bearer …"]`) as HTMLInputElement, "Bearer one's");
      select("Headers");
      const values = host.querySelectorAll<HTMLInputElement>(`input[placeholder="Value"]`);
      expect(values[0].value).toBe("kept");
      expect(values[1].value).toBe("Bearer one's");
      select("cURL");
      expect(host.querySelector("pre")?.textContent).toBe(httpToCurl(current()));
      expect(httpToCurl(current())).toContain("Bearer one'\\''s");
      edit(host.querySelector(`input[placeholder="URL"]`) as HTMLInputElement, "https://example.test/changed");
      expect(host.querySelector("pre")?.textContent).toContain("https://example.test/changed");
    } finally {
      view.unmount();
    }
  });

  test("uses response status and timestamps and recovers after failure", () => {
    const {view, host, current, select} = setup();
    try {
      expect(host.textContent).toContain("No response yet");
      view.performError("Connection failed");
      expect(host.textContent).toContain("Connection failed");
      view.push_history_entry({
        kind: Kind.HTTP, sent_at: new Date(500), received_at: new Date(642),
        request: current(), response: {body: "{}", headers: [], code: 201},
      });
      expect(host.textContent).not.toContain("Connection failed");
      expect(host.textContent).toContain("201 Created");
      select("Timing");
      expect(host.textContent).toContain("142 ms");
      edit(host.querySelector(`input[placeholder="URL"]`) as HTMLInputElement, "https://example.test/changed");
      expect(host.textContent).toContain("Previous run");
    } finally {
      view.unmount();
    }
  });
});
