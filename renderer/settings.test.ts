import {describe, test, expect, mock, beforeEach} from "bun:test";
import {none, some} from "@/option.ts";
import {ok} from "@/result.ts";
import {defaultSettings, Settings} from "@/types.ts";

const setCalls: Settings[] = [];
let current: Settings = defaultSettings;

// api.ts is imported by the whole renderer test suite (module-registry leak,
// see AGENTS.md Testing Notes): register our mock before dynamically
// importing the module under test. The mock mirrors the real module's
// contract, Result-returning methods included.
mock.module("./api.ts", () => ({api: {
  settingsGet: (): Promise<ReturnType<typeof ok<Settings>>> => Promise.resolve(ok(current)),
  settingsSet: (s: Settings): Promise<ReturnType<typeof ok<Settings>>> => {
    setCalls.push(structuredClone(s));
    current = structuredClone(s);
    return Promise.resolve(ok(current));
  },
}}));

const mod = await import("./settings.ts");

const flush = () => new Promise<void>(resolve => setTimeout(resolve, 0));

describe("settings view", () => {
  beforeEach(() => {
    current = defaultSettings;
    setCalls.length = 0;
    mod.settings.value = none;
  });

  test("updateSettings patches the current settings", async () => {
    await mod.loadSettings();
    await mod.updateSettings({httpTimeoutSec: 30});
    expect(setCalls).toEqual([{...defaultSettings, httpTimeoutSec: 30}]);
    const stored = mod.settings.value;
    expect(stored.isSome()).toBe(true);
    expect(stored.unwrap()).toEqual({...defaultSettings, httpTimeoutSec: 30});
  });

  test("settingsView renders a null-settings placeholder before load", () => {
    const el = document.createElement("div");
    document.body.appendChild(el);
    mod.settingsView({element: el});
    expect(el.textContent).toBe("Loading...");
    el.remove();
  });

  test("settingsView renders the timeout select and persists changes", async () => {
    await mod.loadSettings();
    const el = document.createElement("div");
    document.body.appendChild(el);
    mod.settingsView({element: el});

    const select = el.querySelector("select[name=httpTimeoutSec]") as HTMLSelectElement;
    // "No timeout" (httpTimeoutSec 0) is options[0]; NSelect option values are their indices
    expect(select.value).toBe("0");

    // pick "10 seconds" (index 2 among the options)
    select.value = "2";
    select.dispatchEvent(new Event("change"));
    await flush();
    expect(setCalls).toEqual([{...defaultSettings, httpTimeoutSec: 10}]);
    el.remove();
  });

  test("an off-preset stored timeout surfaces as its own option", async () => {
    // settings.json is hand-editable, so the stored timeout may be off-preset
    mod.settings.value = some({...defaultSettings, httpTimeoutSec: 42});
    const el = document.createElement("div");
    document.body.appendChild(el);
    mod.settingsView({element: el});

    const select = el.querySelector("select[name=httpTimeoutSec]") as HTMLSelectElement;
    const labels = Array.from(select.options).map(o => o.textContent);
    expect(labels).toContain("42 seconds");
    expect(select.selectedOptions[0].textContent).toBe("42 seconds");
    el.remove();
  });
});
