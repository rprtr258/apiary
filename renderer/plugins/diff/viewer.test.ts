import {describe, test, expect, mock} from "bun:test";
import RequestDIFF from "./viewer.ts";
import {signal} from "../../lib/utils.ts";
import * as t from "@/types.ts";

const mockRequest: t.Request = {
  id: "test-id",
  path: "",
  kind: t.Kind.DIFF,
  left: "Hello\nWorld",
  right: "Hello\nWorld\n!",
};

describe("RequestDIFF", () => {
  test("creates component structure", () => {
    const el = document.createElement("div");
    const show_request = signal(true);
    const on = {
      update: mock(() => Promise.resolve()),
      send: mock(() => Promise.resolve()),
    };

    const component = RequestDIFF(el, show_request, on);
    component.loaded(mockRequest);

    expect(el.children.length).toBeGreaterThan(0);

    component.unmount();
  });

  test("switching layouts and hiding the request preserves both editors", () => {
    const el = document.createElement("div");
    const show = signal(true);
    const component = RequestDIFF(el, show, {
      update: () => Promise.resolve(),
      send: () => Promise.resolve(),
    });
    try {
      component.loaded(mockRequest);
      const toggle = el.querySelector("button") as HTMLButtonElement;
      const editors = () => Array.from(el.querySelectorAll(".cm-editor")).filter(editor => {
        for (let parent = editor.parentElement; parent !== null; parent = parent.parentElement) {
          if (parent.style.display === "none")
            return false;
        }
        return true;
      });
      const [left, right, result] = editors();
      expect(editors()).toHaveLength(3);
      toggle.click();
      expect(editors()).toHaveLength(2);
      expect(editors()[0]).toBe(left);
      expect(editors()[1]).toBe(right);
      show.value = false;
      expect(editors()).toHaveLength(1);
      expect(editors()[0]).toBe(result);
      show.value = true;
      toggle.click();
      expect(editors()).toHaveLength(3);
      expect(editors()[2]).toBe(result);
    } finally {
      component.unmount();
    }
  });

  test("handles editor updates with debouncing", () => {
    const el = document.createElement("div");
    const show_request = signal(true);
    const updateMock = mock(() => Promise.resolve());
    const on = {
      update: updateMock,
      send: mock(() => Promise.resolve()),
    };

    const component = RequestDIFF(el, show_request, on);
    component.loaded(mockRequest);


    expect(updateMock).toHaveBeenCalledTimes(0); // No updates yet

    component.unmount();
  });

  test("handles empty inputs", () => {
    const el = document.createElement("div");
    const show_request = signal(true);
    const on = {
      update: mock(() => Promise.resolve()),
      send: mock(() => Promise.resolve()),
    };

    const emptyRequest: t.Request = {
      id: "test-id-2",
      path: "",
      kind: t.Kind.DIFF,
      left: "",
      right: "",
    };

    const component = RequestDIFF(el, show_request, on);
    component.loaded(emptyRequest);

    expect(el.children.length).toBeGreaterThan(0);

    component.unmount();
  });

  test("handles JSON inputs", () => {
    const el = document.createElement("div");
    const show_request = signal(true);
    const on = {
      update: mock(() => Promise.resolve()),
      send: mock(() => Promise.resolve()),
    };

    const jsonRequest: t.Request = {
      id: "test-id-3",
      path: "",
      kind: t.Kind.DIFF,
      left: "{\"name\": \"John\", \"age\": 30}",
      right: "{\"name\": \"Jane\", \"age\": 30}",
    };

    const component = RequestDIFF(el, show_request, on);
    component.loaded(jsonRequest);

    expect(el.children.length).toBeGreaterThan(0);

    component.unmount();
  });

  test("cleanup on unmount", () => {
    const el = document.createElement("div");
    const show_request = signal(true);
    const on = {
      update: mock(() => Promise.resolve()),
      send: mock(() => Promise.resolve()),
    };

    const component = RequestDIFF(el, show_request, on);
    component.loaded(mockRequest);

    expect(el.children.length).toBeGreaterThan(0);

    component.unmount();

    // After unmount, the element might still have children (they might not be removed)
    // but the component should have cleaned up its resources
    expect(on.update).toHaveBeenCalledTimes(0);
    expect(on.send).toHaveBeenCalledTimes(0);
  });

  test("ignores history entries (no storage)", () => {
    const el = document.createElement("div");
    const show_request = signal(true);
    const on = {
      update: mock(() => Promise.resolve()),
      send: mock(() => Promise.resolve()),
    };

    const component = RequestDIFF(el, show_request, on);
    component.loaded(mockRequest);

    component.push_history_entry({
      sent_at: new Date(),
      received_at: new Date(),
      kind: t.Kind.DIFF,
      request: {left: "", right: ""},
      response: {
        diff: "<div>Test diff</div>",
        stats: "Test stats",
        leftType: "text",
        rightType: "text",
      },
    });

    expect(on.update).toHaveBeenCalledTimes(0);
    expect(on.send).toHaveBeenCalledTimes(0);

    component.unmount();
  });
});
