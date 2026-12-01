import {describe, test, expect, beforeEach, afterEach} from "bun:test";
import {mkdtemp, readFile, rm, writeFile} from "fs/promises";
import {tmpdir} from "os";
import path from "path";
import {get, set, setSettingsPath} from "./settings.ts";
import {defaultSettings, Settings} from "@/types.ts";

let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "apiary-settings-"));
  setSettingsPath(path.join(dir, "settings.json"));
});

afterEach(async () => {
  await rm(dir, {recursive: true, force: true});
});

describe("settings", () => {
  test("missing file yields defaults", async () => {
    expect(await get()).toEqual(defaultSettings);
  });

  test("broken JSON yields defaults", async () => {
    await writeFile(path.join(dir, "settings.json"), "{not json");
    expect(await get()).toEqual(defaultSettings);
  });

  test("non-object file yields defaults", async () => {
    await writeFile(path.join(dir, "settings.json"), "[1, 2]");
    expect(await get()).toEqual(defaultSettings);
  });

  test("invalid field values fall back per field", async () => {
    await writeFile(path.join(dir, "settings.json"), JSON.stringify({
      httpTimeoutSec: -5,
      futureField: 1,
    }));
    const expected: Settings & Record<string, unknown> = {...defaultSettings, futureField: 1};
    expect(await get()).toEqual(expected);
  });

  test("set persists and get round-trips", async () => {
    const s = {...defaultSettings, httpTimeoutSec: 30};
    await set(s);
    expect(await get()).toEqual(s);

    const onDisk: unknown = JSON.parse(await readFile(path.join(dir, "settings.json"), "utf8"));
    expect(onDisk).toEqual(s);
  });

  test("set preserves unknown fields from the file, including removed ones", async () => {
    // showSidebar was a setting once; files still carrying it must survive a rewrite
    await writeFile(path.join(dir, "settings.json"), JSON.stringify({
      ...defaultSettings,
      showSidebar: false,
      futureField: {nested: true},
    }));
    await set({...defaultSettings, httpTimeoutSec: 10});
    const expected: Settings & Record<string, unknown> = {
      ...defaultSettings,
      httpTimeoutSec: 10,
      showSidebar: false,
      futureField: {nested: true},
    };
    expect(await get()).toEqual(expected);
  });

  test("set sanitizes invalid incoming values", async () => {
    const s = await set({httpTimeoutSec: "30" as unknown as number});
    expect(s).toEqual(defaultSettings);
    expect(await get()).toEqual(defaultSettings);
  });

  test("broken file is replaced by the next set", async () => {
    await writeFile(path.join(dir, "settings.json"), "{not json");
    await set({...defaultSettings, httpTimeoutSec: 10});
    expect(await get()).toEqual({...defaultSettings, httpTimeoutSec: 10});
  });

  test("set into a missing directory fails", async () => {
    const missing = path.join(dir, "nope", "settings.json");
    setSettingsPath(missing);
    await expect(set({...defaultSettings})).rejects.toThrow();
    setSettingsPath(path.join(dir, "settings.json"));
  });

  test("no stray tmp files after set", async () => {
    await set({...defaultSettings});
    const entries = await (await import("fs/promises")).readdir(dir);
    expect(entries).toEqual(["settings.json"]);
  });
});
