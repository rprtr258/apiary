import {expect} from "@playwright/test";
import {Page} from "@playwright/test";
import http from "node:http";
import {AddressInfo} from "node:net";
import {pressWith, test as base} from "./launch.ts";

type Fixtures = {
  // Local target for the requests under test: the HTTP request is performed by
  // the main process, so Playwright routing cannot intercept it, and an
  // external host would make these tests flaky.
  url: string,
  received: http.IncomingHttpHeaders[],
  responseGate: {wait?: Promise<void>},
  // HTTP request pointed at the local server, opened with focus back on the
  // tab header so global shortcuts reach App.ts (they are ignored when
  // targeted at an input).
  openRequest: (name: string) => Promise<void>,
};

const test = base.extend<Fixtures>({
  received: async ({}, use) => {await use([]);},
  responseGate: async ({}, use) => {await use({});},
  url: async ({received, responseGate}, use) => {
    const server = http.createServer(async (req, res) => {
      received.push(req.headers);
      await responseGate.wait;
      res.writeHead(200, {"content-type": "application/json"});
      res.end(JSON.stringify({ok: true}));
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    await use(`http://127.0.0.1:${(server.address() as AddressInfo).port}/`);
    await new Promise<void>(resolve => server.close(() => resolve()));
  },
  openRequest: async ({page, url, createRequest}, use) => {
    await use(async (name: string) => {
      await createRequest("HTTP", name);
      await page.locator("input[placeholder='URL']:visible").fill(url);
      await page.locator(".lm_header .lm_tab", {hasText: name}).click();
    });
  },
});

function useErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", msg => {
    if (["error", "warning", "info"].includes(msg.type())) {
      errors.push(msg.text());
    }
  });
  return errors;
}

test("HTTP auth switches on the wire and preserves the API key name on reopen", async ({page, openRequest, received}) => {
  await openRequest("http-auth");
  const authTab = page.getByRole("button", {name: "Auth", exact: true});
  const method = page.getByLabel("Authentication");
  const send = async () => {
    const index = received.length;
    await page.getByRole("button", {name: /Send/}).click();
    await expect.poll(() => received.length).toBe(index + 1);
    return received[index];
  };
  await authTab.click();
  await expect(method.locator("option:not([hidden])")).toHaveText(["None", "Bearer token", "Basic", "API key"]);
  await method.selectOption({label: "Bearer token"});
  await page.getByLabel("Token", {exact: true}).fill("example");
  expect((await send()).authorization).toBe("Bearer example");
  await method.selectOption({label: "Basic"});
  await page.getByLabel("Username").fill("user");
  await page.getByLabel("Password").fill("pass");
  expect((await send()).authorization).toBe("Basic dXNlcjpwYXNz");
  await method.selectOption({label: "API key"});
  await page.getByLabel("Key name").fill("X-Example");
  await page.getByLabel("Key value").fill("example");
  const apiKey = await send();
  expect(apiKey.authorization).toBeUndefined();
  expect(apiKey["x-example"]).toBe("example");
  await page.reload();
  await authTab.click();
  await expect(page.getByLabel("Key name")).toHaveValue("X-Example");
  await method.selectOption({label: "None"});
  const empty = await send();
  expect(empty.authorization).toBeUndefined();
  expect(empty["x-example"]).toBeUndefined();
});

test("Send and the URL field retain their bounds while loading", async ({page, openRequest, responseGate}) => {
  await openRequest("send-size");
  const send = page.getByRole("button", {name: "Send", exact: true});
  const url = page.getByPlaceholder("URL", {exact: true});
  const bounds = () => Promise.all([send.boundingBox(), url.boundingBox()]);
  const before = await bounds();
  const gate = Promise.withResolvers<void>();
  responseGate.wait = gate.promise;
  try {
    await send.click();
    await expect(send).toHaveAttribute("aria-busy", "true");
    expect(await bounds()).toEqual(before);
  } finally {
    gate.resolve();
  }
  await expect(send).toHaveAttribute("aria-busy", "false");
  expect(await bounds()).toEqual(before);
});

test("copy buttons overlay both HTTP editors without reserving a column", async ({page, openRequest}) => {
  await openRequest("copy-overlay");
  await page.getByRole("button", {name: "Send"}).click();
  const buttons = page.getByRole("button", {name: "Copy", exact: true});
  await expect(buttons).toHaveCount(2);
  for (const button of await buttons.all()) {
    const pane = button.locator("..");
    const editor = pane.locator(".cm-scroller");
    const bounds = await pane.boundingBox();
    const scroller = await editor.boundingBox();
    expect(scroller?.width).toBe(bounds?.width);
    await button.click({trial: true});
  }
});

test("ctrl+enter performs the current request", async ({page, openRequest}) => {
  const errors = useErrors(page);

  await openRequest("ctrl-enter-request");

  await pressWith(page, ["Control"], "Enter");

  await page.waitForSelector("text=200", {timeout: 10*1000});
  expect(errors).toEqual([]);
});

test("Ctrl+Enter from the tree keeps the active request", async ({page, openRequest}) => {
  await openRequest("first-request");
  await openRequest("second-request");
  const first = page.getByRole("treeitem").filter({hasText: "first-request"});
  await first.press("Control+Enter");
  await page.waitForSelector("text=200", {timeout: 10*1000});
  await expect(page.getByRole("treeitem").filter({hasText: "second-request"})).toHaveAttribute("aria-current", "true");
});

test("command palette Run performs the current request", async ({page, openRequest}) => {
  const errors = useErrors(page);

  await openRequest("palette-run-request");

  await pressWith(page, ["Control", "Shift"], "KeyP");

  const paletteInput = page.locator("input[placeholder='Type a command or search...']");
  await expect(paletteInput).toBeVisible();
  await paletteInput.click();
  await page.keyboard.type("run");
  await page.keyboard.press("Enter");

  await page.waitForSelector("text=200", {timeout: 10*1000});
  expect(errors).toEqual([]);
});

test("app shortcuts skip plain text inputs", async ({page, openRequest}) => {
  await openRequest("input-shortcuts");
  await page.getByPlaceholder("URL", {exact: true}).press("Control+Shift+p");
  await expect(page.getByPlaceholder("Type a command or search...")).toBeHidden();
});

test("settings keeps tab commands without targeting a background request", async ({page, openRequest}) => {
  await openRequest("background");
  await page.getByTitle("Settings (Ctrl+,)").click();
  await page.getByRole("checkbox", {name: "Show shortcut bar"}).check();
  const run = page.locator("footer").getByRole("button", {name: /Run/});
  await expect(run).toBeHidden();
  await page.locator(".lm_tab", {hasText: "Settings"}).click();
  await pressWith(page, ["Control", "Shift"], "KeyP");
  await expect(page.getByText("Close tab", {exact: true})).toBeVisible();
  await expect(page.getByText("Run", {exact: true})).toBeHidden();
  await page.keyboard.press("Escape");
  await page.locator(".lm_tab", {hasText: "background"}).click();
  await expect(run).toBeVisible();
  await page.getByPlaceholder("URL", {exact: true}).press("F6");
  await expect(page.getByRole("treeitem").filter({hasText: "background"})).toBeFocused();
  await page.keyboard.press("F6");
  await expect(page.locator("#layoutContainer :focus")).toHaveCount(1);
});
