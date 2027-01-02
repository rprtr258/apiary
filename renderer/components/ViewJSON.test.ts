import {describe, test, expect} from "bun:test";
import ViewJSON from "./ViewJSON.ts";
import {jq} from "@/jq.ts";
import {EditorView} from "@codemirror/view";

async function waitFor(check: () => boolean): Promise<void> {
  for (let i = 0; i < 100; i++) {
    if (check())
      return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  throw new Error("condition not met");
}

describe("ViewJSON", () => {
  test("shows jq errors in the tooltip and clears them on fix", async () => {
    const view = ViewJSON("{}");
    document.body.append(view.el);
    try {
      const el_input = view.el.querySelector("input") as HTMLInputElement;
      const el_tooltip = (view.el.children[1] as HTMLElement).children[1] as HTMLElement;
      expect(el_tooltip.style.display).toBe("none");

      el_input.value = "badfilter";
      el_input.dispatchEvent(new Event("input", {bubbles: true}));
      await waitFor(() => el_tooltip.style.display === "block");
      expect(el_tooltip.textContent).toContain("error");

      el_input.value = ".";
      el_input.dispatchEvent(new Event("input", {bubbles: true}));
      await waitFor(() => el_tooltip.style.display === "none");
      expect(el_tooltip.textContent).toBe("");
    } finally {
      view.unmount();
      view.el.remove();
    }
  });

  test("clearing the filter restores the latest response", async () => {
    const view = ViewJSON("[]");
    document.body.append(view.el);
    try {
      const field = view.el.querySelector("input") as HTMLInputElement;
      const editor = EditorView.findFromDOM(view.el.querySelector(".cm-editor") as HTMLElement);
      field.value = "length";
      field.dispatchEvent(new Event("input"));
      view.update("[1,2]");
      await waitFor(() => editor?.state.doc.toString() === "2");
      (view.el.querySelector(`button[title="Clear filter"]`) as HTMLButtonElement).click();
      await waitFor(() => editor?.state.doc.toString() === "[\n  1,\n  2\n]");
      expect(field.value).toBe("");
      expect(document.activeElement).toBe(field);
    } finally {
      view.unmount();
      view.el.remove();
    }
  });

  test("filters a stream returned by jq and reports errors", async () => {
    const response = await jq(JSON.stringify(["foo", "", "a\nb", "null"]), ".[]");
    const view = ViewJSON(response.join("\n"));
    document.body.append(view.el);
    try {
      const el_input = view.el.querySelector("input") as HTMLInputElement;
      const el_tooltip = (view.el.children[1] as HTMLElement).children[1] as HTMLElement;
      const editor = EditorView.findFromDOM(view.el.querySelector(".cm-editor") as HTMLElement);

      el_input.value = "badfilter";
      el_input.dispatchEvent(new Event("input", {bubbles: true}));
      await waitFor(() => el_tooltip.style.display === "block");
      expect(el_tooltip.textContent).toContain("badfilter");

      el_input.value = "length";
      el_input.dispatchEvent(new Event("input", {bubbles: true}));
      await waitFor(() => el_tooltip.style.display === "none");
      expect(editor?.state.doc.toString()).toBe("3\n0\n3\n4");
    } finally {
      view.unmount();
      view.el.remove();
    }
  });
});
