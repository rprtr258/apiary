import {describe, expect, spyOn, test} from "bun:test";
import {EditorView} from "@codemirror/view";
import {ok} from "@/result.ts";
import {api} from "../../api.ts";
import {Kind} from "@/types.ts";
import {signal} from "../../lib/utils.ts";
import viewer from "./viewer.ts";

describe("gRPC viewer", () => {
  test("retries reflection after leaving a target mid-flight and returning to it", async () => {
    const host = document.createElement("div");
    const component = viewer(host, signal(true), {
      update: () => Promise.resolve(),
      send: () => Promise.resolve(),
    });
    const methods = spyOn(api, "grpcMethods").mockResolvedValue(ok({Service: ["Get"]}));
    try {
      component.loaded({kind: Kind.GRPC, id: "request", path: "Get", method: "", payload: "", metadata: [], target: "first"});
      const input = host.querySelector("input[placeholder='Server address']") as HTMLInputElement;
      input.value = "second";
      input.dispatchEvent(new Event("input"));
      await Promise.resolve();
      input.value = "first";
      input.dispatchEvent(new Event("input"));
      input.dispatchEvent(new Event("blur"));
      await new Promise(resolve => setTimeout(resolve, 0));
      expect(methods).toHaveBeenCalledTimes(2);
      expect(host.querySelector("select")?.disabled).toBe(false);
    } finally {
      component.unmount();
      methods.mockRestore();
    }
  });

  test("restores the saved method and payload without reflection and renders response metadata", () => {
    const host = document.createElement("div");
    const component = viewer(host, signal(true), {
      update: () => Promise.resolve(),
      send: () => Promise.resolve(),
    });
    try {
      const request = {target: "", method: "orders.Service/Get", payload: "{\"id\":12}", metadata: []};
      component.loaded({...request, id: "request", path: "Get", kind: Kind.GRPC});
      const method = host.querySelector("select") as HTMLSelectElement;
      expect(method.options[method.selectedIndex].textContent).toBe(request.method);
      const body = EditorView.findFromDOM(host.querySelector(".cm-editor") as HTMLElement);
      expect(body?.state.doc.toString()).toBe(request.payload);
      expect(host.textContent).toContain("No response yet");
      const sent_at = new Date(500);
      const received_at = new Date(524);
      component.push_history_entry({
        kind: Kind.GRPC, request, sent_at, received_at,
        response: {code: 0, response: "{}", metadata: [{key: "x-source", value: "response"}]},
      });
      expect(host.textContent).toContain("0 OK");
      expect(host.textContent).toContain("24 ms");
      expect(host.textContent).toContain("x-source");
      component.push_history_entry({
        kind: Kind.GRPC, request, sent_at, received_at,
        response: {code: 14, response: "Unavailable", metadata: []},
      });
      expect(host.textContent).toContain("14 UNAVAILABLE");
      expect(host.textContent).not.toContain("x-source");
      expect(host.querySelector("[role=alert]")?.textContent).toBe("Unavailable");
    } finally {
      component.unmount();
    }
  });
});
