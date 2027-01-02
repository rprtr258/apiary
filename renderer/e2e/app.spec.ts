import {expect} from "@playwright/test";
import {Page} from "@playwright/test";
import {pressWith, test} from "./launch.ts";

function useErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", msg => {
    if (["error", "warning", "info"].includes(msg.type())) {
      const text = msg.text();
      if (text === "Autofocus processing was blocked because a document already has a focused element.")
        return; // benign Chromium notice when the create-modal input autofocuses while the sidebar select is focused
      errors.push(text);
    }
  });
  return errors;
}

test("creates HTTP request via sidebar button", async ({page}) => {
  const errors = useErrors(page);

  await page.getByTitle("New request (Ctrl+N)").click();
  await page.getByText("HTTP request", {exact: true}).click();

  await page.waitForSelector("input");

  const input = page.locator("input").first();
  await input.fill("test-request-dropdown");

  const createButton = page.getByRole("button", {name: "Create", exact: true});
  await createButton.click();

  await page.waitForSelector("text=test-request-dropdown");

  await page.click("text=test-request-dropdown");

  const urlInput = page.locator("input[placeholder='URL']");
  await urlInput.fill("https://httpbin.org/get");

  const sendButton = page.getByRole("button", {name: "Send", disabled: false});
  await sendButton.click();

  await page.waitForSelector("text=200", {timeout: 10000});

  const responseText = await page.textContent("body");
  expect(responseText).toContain("200");

  expect(errors).toEqual([]);
});

test("accepting default names creates distinct requests", async ({page}) => {
  for (const name of ["Untitled", "Untitled 2"]) {
    await page.getByTitle("New request (Ctrl+N)").click();
    await page.getByText("HTTP request", {exact: true}).click();
    await page.getByRole("button", {name: "Create", exact: true}).click();
    await expect(page.locator("aside").getByText(name, {exact: true})).toBeVisible();
  }
});

test("creates HTTP request via command palette", async ({page}) => {
  const errors = useErrors(page);

  await pressWith(page, ["Control"], "KeyN");

  expect(errors).toEqual([]);

  await page.waitForSelector("text=HTTP");

  await page.getByText("HTTP request", {exact: true}).click();

  await page.waitForSelector("input");

  const input = page.locator("input").first();
  await input.fill("test-request");
  await page.keyboard.press("Enter");

  await page.waitForSelector("text=test-request");

  await page.click("text=test-request");

  const urlInput = page.locator("input[placeholder='URL']");
  await urlInput.fill("https://httpbin.org/get");

  const sendButton = page.getByRole("button", {name: "Send", disabled: false});
  await sendButton.click();

  await page.waitForSelector("text=200", {timeout: 10000});

  const responseText = await page.textContent("body");
  expect(responseText).toContain("200");
});

test("handles invalid URL error", async ({page, createRequest}) => {
  const errors = useErrors(page);

  await createRequest("HTTP", "error-request");

  const urlInput = page.locator("input[placeholder='URL']");
  await urlInput.fill("://invalid-url");

  const sendButton = page.getByRole("button", {name: "Send"});
  await sendButton.click();

  await page.waitForSelector("text=Could not perform request");

  expect(errors).toEqual([]);
});

test("tab closes when request is deleted via sidebar menu", async ({page, createRequest, deleteRequest}) => {
  const errors = useErrors(page);

  await createRequest("HTTP", "test-delete-request");

  await deleteRequest("HTTP", "test-delete-request");
  await page.locator(".lm_tab").filter({hasText: "test-delete-request"}).waitFor({state: "detached"});

  expect(errors).toEqual([]);
});

test("appearance changes persist with the settings tab", async ({page}) => {
  await page.getByTitle("Settings (Ctrl+,)").click();
  await page.getByRole("checkbox", {name: "Show shortcut bar"}).check();
  await page.getByRole("radio", {name: "Extensions"}).check();
  await page.getByRole("radio", {name: "Lilac"}).check();
  await expect(page.locator("footer")).toBeVisible();
  await page.reload();
  await expect(page.locator(".lm_tab")).toHaveCount(1);
  await expect(page.getByRole("radio", {name: "Extensions"})).toBeChecked();
  await expect(page.getByRole("radio", {name: "Lilac"})).toBeChecked();
  await expect(page.getByRole("checkbox", {name: "Show shortcut bar"})).toBeChecked();
  await page.getByRole("checkbox", {name: "Show shortcut bar"}).uncheck();
  await expect(page.locator("footer")).toBeHidden();
  await expect(page.locator("aside nav")).toBeVisible();
  await page.locator(".lm_tab").click({button: "middle"});
  await expect(page.locator(".lm_header")).toHaveCount(0);
  await expect(page.getByRole("button", {name: "New request", exact: true})).toBeVisible();
});
