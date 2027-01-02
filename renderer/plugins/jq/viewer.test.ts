import {describe, test, expect, mock} from "bun:test";
import * as t from "@/types.ts";
import {signal} from "../../lib/utils.ts";
import RequestJQ from "./viewer.ts";

describe("RequestJQ", () => {
  test(`editing the query must preserve the loaded json`, async () => {
    const el = document.createElement("div");
    const show_request = signal(true);
    const updates: Partial<t.JQRequest>[] = [];
    const on = {
      update: mock((patch: Partial<t.JQRequest>) => {
        updates.push(patch);
        return Promise.resolve();
      }),
      send: mock(() => Promise.resolve()),
    };

    const component = RequestJQ(el, show_request, on);
    component.loaded({
      id: "test-id", path: "", kind: t.Kind.JQ, query: ".foo", json: `{"a": 1}`,
    });

    const el_query = el.querySelector(`input[placeholder="JQ query"]`) as HTMLInputElement;
    expect(el_query).not.toBeNull();

    el_query.value = ".bar";
    el_query.dispatchEvent(new Event("input", {bubbles: true}));
    await Promise.resolve(); // let the update chain settle

    expect(updates.length).toBe(1);
    expect(updates[0]).toMatchObject({query: ".bar", json: `{"a": 1}`});
  });

  function setup() {
    const el = document.createElement("div");
    const updates: (() => void)[] = [];
    const send = mock(() => Promise.resolve());
    const component = RequestJQ(el, signal(true), {
      update: () => new Promise<void>(resolve => updates.push(resolve)),
      send,
    });
    component.loaded({id: "test-id", path: "", kind: t.Kind.JQ, query: ".", json: "{}", autosend: true});
    const input = el.querySelector(`input[placeholder="JQ query"]`) as HTMLInputElement;
    const button = el.querySelector("button") as HTMLButtonElement;
    const toggle = el.querySelector(`button[title="Auto-send"]`) as HTMLButtonElement;
    return {el, component, updates, send, button, toggle, edit: (query: string) => {
      input.value = query;
      input.dispatchEvent(new Event("input", {bubbles: true}));
    }};
  }

  test("coalesces overlapping persists and keeps Send disabled until all settle", async () => {
    const {component, edit, updates, send, button} = setup();
    try {
      edit(".a");
      edit(".ab");
      expect(button.disabled).toBe(true);
      updates[0]();
      await Bun.sleep(0);
      expect(button.disabled).toBe(true);
      expect(send).toHaveBeenCalledTimes(0);
      updates[1]();
      await Bun.sleep(0);
      expect(button.disabled).toBe(false);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      component.unmount();
    }
  });

  test("disabling autosend cancels a queued send", async () => {
    const {component, edit, updates, send, toggle} = setup();
    try {
      expect(toggle.getAttribute("aria-pressed")).toBe("true");
      edit(".a");
      toggle.click();
      expect(toggle.getAttribute("aria-pressed")).toBe("false");
      updates[0]();
      updates[1]();
      await Bun.sleep(0);
      expect(send).toHaveBeenCalledTimes(0);
    } finally {
      component.unmount();
    }
  });

  test("closing the viewer cancels a queued send", async () => {
    const {component, edit, updates, send} = setup();
    edit(".a");
    component.unmount();
    updates[0]();
    await Bun.sleep(0);
    expect(send).toHaveBeenCalledTimes(0);
  });

  test("shows perform errors and replaces them with the next response", () => {
    const {component, el} = setup();
    try {
      component.performError("jq failure");
      expect(el.textContent).toContain("jq failure");
      component.push_history_entry({kind: t.Kind.JQ, sent_at: new Date(), received_at: new Date(), request: {query: ".", json: "{}"}, response: {response: ["{}"]}});
      expect(el.textContent).not.toContain("jq failure");
    } finally {
      component.unmount();
    }
  });
});
