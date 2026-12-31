import {expect} from "@playwright/test";
import {test} from "./launch.ts";

// Regression test: creating a new MD request must seed raw markdown.
test("new MD request is seeded with raw markdown content", async ({page, createRequest}) => {
  await createRequest("MD", "test-md-request");

  // The MD editor shows what api.Create() seeded. CodeMirror virtualizes the
  // DOM below the fold, so assert the distinctive start of default.md rather
  // than the whole file — a seeded data URI would fail the first assertion, and
  // the second guards the old base64-inlining bug directly.
  await expect(page.locator(".cm-content")).toContainText("# Welcome to apiary!");
  await expect(page.locator(".cm-content")).not.toContainText("data:text/markdown;base64");
});

test("app shortcuts reach CodeMirror while the palette handles its own Escape", async ({page, createRequest}) => {
  await createRequest("MD", "editor-shortcuts");
  const editor = page.locator(".cm-content");
  await editor.press("Control+Shift+p");
  const palette = page.getByPlaceholder("Type a command or search...");
  await expect(palette).toBeVisible();
  await palette.press("Escape");
  await expect(palette).toBeHidden();
});
