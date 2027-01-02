import {writeFile} from "fs/promises";
import {DatabaseSync} from "node:sqlite";
import path from "path";
import {expect} from "@playwright/test";
import {test as base, Fixtures} from "./launch.ts";

// SQLite fixture can't use better-sqlite3: node_modules was rebuilt for the
// Electron ABI, so it only loads inside the app. node:sqlite ships with the
// node binary that runs Playwright.
function createSqliteDatabase(file: string): void {
  const db = new DatabaseSync(file);
  db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL)");
  db.exec("INSERT INTO users (name) VALUES ('alice'), ('bob')");
  db.close();
}

const sourceID = "e2e-sql-source-1";

const test = base.extend<Pick<Fixtures, "seedDB">>({
  seedDB: async ({dir}, use) => {
    await use(async () => {
      const sqlitePath = path.join(dir, "source.db");
      createSqliteDatabase(sqlitePath);
      await writeFile(path.join(dir, "db.json"), JSON.stringify({
        $version: 1,
        request: [{id: sourceID, kind: "sql-source", path: "mydb"}],
        "sql-source": {[sourceID]: {database: "sqlite", dsn: sqlitePath, readOnly: false}},
      }));
    });
  },
});

test("SQL source created before launch: expand and open table viewer", async ({page}) => {
  const sourceLabel = page.getByText("mydb", {exact: true});
  await expect(sourceLabel).toBeVisible();
  const sourceRow = page.getByRole("treeitem").filter({hasText: "mydb"});
  await expect(sourceRow.getByText("SQL/", {exact: true})).toBeVisible();
  await sourceRow.locator("svg").click();
  await page.getByRole("treeitem").filter({hasText: "Tables"}).click();
  const tableRow = page.getByRole("treeitem").filter({hasText: "users"});
  await expect(tableRow).toHaveAttribute("title", /^users \(\d+ rows?,/);
  await tableRow.click();
  const tab = page.locator(".lm_tab").filter({hasText: "mydb/users"});
  await expect(tab).toBeVisible();
  await expect(page.getByText("alice")).toBeVisible();
  await expect(page.getByText("Could not open table viewer")).toHaveCount(0);

  await sourceLabel.click();
  await page.getByTitle("Settings (Ctrl+,)").click();
  await page.locator(".lm_tab", {hasText: "Settings"}).click({button: "right"});
  await page.getByText("Close other saved tabs", {exact: true}).click();
  await expect(page.locator(".lm_tab")).toHaveCount(2);
  await expect(tab).toBeVisible();
});

test("the open palette finds cached tables even after collapsing the source", async ({page}) => {
  const source = page.getByRole("treeitem").filter({hasText: "mydb"});
  await source.locator("svg").click();
  await page.getByText("Tables", {exact: true}).click();
  await expect(page.getByRole("treeitem").filter({hasText: "users"})).toBeVisible();
  await page.getByTitle("Collapse all").click();
  await page.getByTitle("Open (Ctrl+P)").click();
  const search = page.getByPlaceholder("Find a request, table or endpoint…");
  await search.fill("sql mydb users");
  await search.press("Enter");
  await expect(page.getByText("alice")).toBeVisible();
  await expect(page.locator(".lm_tab")).toHaveCount(1);
});
