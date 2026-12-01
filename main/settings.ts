import {readFile, rename as renameFile, writeFile} from "fs/promises";
import {defaultSettings, Settings} from "@/types.ts";

// Location of settings.json; defaults to cwd (scripts, tests). The Electron
// main process points it at the per-user app data dir - the directory of
// db.json, so the override via APIARY_DB_PATH moves both together.
let settingsPath = "settings.json";

export function setSettingsPath(p: string): void {
  settingsPath = p;
}

// db.json tolerates hand edits and torn writes by moving the file aside; here
// the file is small enough that falling back to defaults per field is enough,
// so a single hand-edit mistake never resets the other settings. Unknown
// fields pass through so a file written by a newer build survives a rewrite
// by this one.
function sanitize(raw: Record<string, unknown>): Settings {
  return {
    ...raw,
    httpTimeoutSec: typeof raw["httpTimeoutSec"] === "number" && Number.isFinite(raw["httpTimeoutSec"]) && raw["httpTimeoutSec"] >= 0 ?
      raw["httpTimeoutSec"] :
      defaultSettings.httpTimeoutSec,
  };
}

// Reads are pure (no materialization of a missing file): send() consults the
// settings on every HTTP perform, and a missing file must not turn into a
// write there - or into repo-root settings.json creation under bun test.
export async function get(): Promise<Settings> {
  let b: Buffer;
  try {
    b = await readFile(settingsPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT")
      return {...defaultSettings};
    throw err;
  }

  let raw: unknown;
  try {
    raw = JSON.parse(b.toString());
  } catch {
    return {...defaultSettings};
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw))
    return {...defaultSettings};

  return sanitize(raw as Record<string, unknown>);
}

export async function set(s: Settings): Promise<Settings> {
  let raw: Record<string, unknown> = {};
  try {
    const b = await readFile(settingsPath);
    const parsed: unknown = JSON.parse(b.toString());
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed))
      raw = parsed as Record<string, unknown>;
  } catch {
    // Missing or unreadable current file: the incoming settings stand alone
  }

  const merged = {...raw, ...sanitize(s)};
  await writeFile(`${settingsPath}.tmp`, JSON.stringify(merged, null, 2));
  await renameFile(`${settingsPath}.tmp`, settingsPath);
  return merged;
}
