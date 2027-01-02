import {keyCode} from "./keys.ts";
import {mkdtemp, rm, writeFile} from "fs/promises";
import {tmpdir} from "os";
import path from "path";
import {_electron as electron} from "@playwright/test";
import {ElectronApplication, Page} from "@playwright/test";
import {test as base} from "@playwright/test";

// Electron runs the built app from dist/ (renderer) + dist-electron/ (main + preload).
// `bun run test:e2e` rebuilds first, so these artifacts are always fresh here.
const main = path.join(process.cwd(), "dist-electron", "main.js");

// Seed before launching Electron: rewriting a live db.json races with the
// previous test's debounced writes. A separate profile also isolates localStorage.
export type Fixtures = {
  dir: string,
  app: ElectronApplication,
  page: Page,
  // Per-test db.json contents; override to start a test with pre-seeded data.
  seedDB: (dir: string) => Promise<void>,
  // UI-driven request create/delete for tests that need a request as setup
  // rather than as the thing under test (the two creation-flow tests in
  // app.spec.ts keep their explicit steps). `kind` is both the sidebar
  // palette keyword and the sidebar row badge prefix (they coincide for the
  // kinds used here, e.g. "HTTP", "MD").
  createRequest: (kind: string, name: string) => Promise<void>,
  deleteRequest: (kind: string, name: string) => Promise<void>,
};

export const test = base.extend<Fixtures>({
  dir: async ({}, use) => {
    const dir = await mkdtemp(path.join(tmpdir(), "apiary-e2e-"));
    await use(dir);
    await rm(dir, {recursive: true, force: true}).catch(() => {});
  },
  app: async ({dir, seedDB}, use) => {
    await seedDB(dir);
    const app = await electron.launch({
      args: [main, "--no-sandbox", `--user-data-dir=${path.join(dir, "profile")}`],
      cwd: dir,
      env: {
        ...process.env,
        // Main process points db.json at the per-user app data dir unless overridden —
        // send it to this test's temp dir where seedDB writes db.json.
        APIARY_DB_PATH: path.join(dir, "db.json"),
        // Silence the CSP warning so console-message assertions stay clean.
        ELECTRON_DISABLE_SECURITY_WARNINGS: "true",
      },
    });
    await use(app);
    await app.close();
  },
  seedDB: async ({dir}, use) => {
    // Same shape load() produces for a missing db.json.
    await use(async () => {
      await writeFile(path.join(dir, "db.json"), JSON.stringify({}));
    });
  },
  createRequest: async ({page}, use) => {
    await use(async (kind, name) => {
      await page.getByTitle("New request (Ctrl+N)").click();
      const picker = page.getByPlaceholder("Choose a request type…");
      await picker.fill(kind);
      await picker.press("Enter");
      await page.waitForSelector("input");
      await page.locator("input").first().fill(name);
      await page.getByRole("button", {name: "Create", exact: true}).click();
      await page.waitForSelector(`text=${name}`);
      await page.click(`text=${name}`);
      await page.waitForSelector(".lm_header .lm_tab");
    });
  },
  deleteRequest: async ({page}, use) => {
    await use(async (kind, name) => {
      // Sidebar rows render as kind badge + name, e.g. "HTTPmy-request".
      await page.locator("aside").getByText(`${kind}${name}`).click({button: "right"});
      await page.waitForSelector("text=Delete");
      await page.click("text=Delete");
    });
  },
  page: async ({app}, use) => {
    const page = await app.firstWindow();
    // Wait for the app to mount, not just body: App.ts mounts asynchronously
    // (store.fetch().then(preApp)) and attaches the global keydown listener in
    // the same synchronous step that appends the app DOM — an app element being
    // present guarantees keyboard handlers are live. Without this, keys
    // dispatched right after launch race the mount and get dropped (flaky
    // under xvfb/CI where startup timing differs).
    await page.waitForSelector("aside nav");
    await use(page);
  },
});

// Keyboard shortcuts (App.ts) are dispatched as synthetic
// KeyboardEvents on `document` — the app's contract is that document-level
// handler, and this triggers it deterministically regardless of window focus
// state (relevant under xvfb/CI, where there is no window manager to grant
// focus).
export async function pressWith(page: Page, modifiers: string[], key: string): Promise<void> {
  const ctrl = modifiers.includes("Control");
  const shift = modifiers.includes("Shift");
  const alt = modifiers.includes("Alt");
  const meta = modifiers.includes("Meta");
  const base = key.startsWith("Key") ? key.slice(3).toLowerCase() : key;
  const keyName = shift && base.length === 1 ? base.toUpperCase() : base;
  await page.evaluate(({key, code, keyCode, ctrl, shift, alt, meta}) => {
    document.dispatchEvent(new KeyboardEvent("keydown", {key, code, keyCode, ctrlKey: ctrl, shiftKey: shift, altKey: alt, metaKey: meta, bubbles: true, cancelable: true}));
  }, {key: keyName, code: key, keyCode: keyCode(keyName), ctrl, shift, alt, meta});
}
