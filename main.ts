import path from "path";
import {fileURLToPath} from "url";
import {app, BrowserWindow, ipcMain, Menu} from "electron";
import data from "./package.json" with {type: "json"};
import * as t from "@/types.ts";
import * as api from "./main/api.ts";
import {logRenderer, startFileLogging} from "./main/logfile.ts";
import {Request, setDBPath, flushSave} from "./main/db.ts";
import {setSettingsPath} from "./main/settings.ts";

const version = data.version;

// db.json lives in the per-user app data dir (e.g. ~/.config/apiary on Linux), so the
// same db is found regardless of cwd; APIARY_DB_PATH overrides it (e2e tests).
const dbPath = process.env["APIARY_DB_PATH"] ?? path.join(app.getPath("appData"), data.name, "db.json");
setDBPath(dbPath);
setSettingsPath(path.join(path.dirname(dbPath), "settings.json"));

// App logs (main-process console + forwarded renderer console) go next to
// db.json, under the same APIARY_DB_PATH override so e2e runs don't clobber the
// user's real log; truncated on every launch.
startFileLogging(path.join(path.dirname(dbPath), "apiary.log"));

if (process.argv.includes("--version")) {
  console.log(version);
  process.exit(0);
}

// db.json init/migration/corruption handling happens in db.load(), reached
// through the renderer's startup List call.

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

app.on("ready", async () => {
  // Mirror Electron's default menu but drop Window -> Close (Ctrl+W): it closes the
  // window whenever the renderer does not consume the key (e.g. DevTools focused).
  if (process.platform !== "darwin") {
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      {role: "fileMenu"},
      {role: "editMenu"},
      {role: "viewMenu"},
      {
        label: "Window",
        submenu: [
          {role: "minimize"},
          {role: "zoom"},
        ],
      },
    ]));
  }

  const win = new BrowserWindow({
    autoHideMenuBar: true,
    width: 1600,
    height: 1000,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      nodeIntegration: true,
      contextIsolation: true,
      spellcheck: false,
      sandbox: false,
    },
  });

  win.webContents.on("console-message", ({level, message, sourceId, lineNumber}) => logRenderer(level, message, sourceId, lineNumber));

  if (process.env["VITE_DEV_SERVER_URL"] !== undefined) {
    await win.loadURL(process.env["VITE_DEV_SERVER_URL"]);
  } else {
    await win.loadFile(path.join(__dirname, "../dist/index.html"));
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

// A debounced db.json write may still be pending at quit time; flush it
// before letting the quit proceed so the last edits reach disk.
app.on("before-quit", (event) => {
  const flushing = flushSave();
  if (flushing === null)
    return;
  event.preventDefault();
  void flushing.catch(() => undefined).then(() => app.quit());
});

ipcMain.handle("List", _ => api.List());
ipcMain.handle("Get", (_, id: string) => api.Get(id));
ipcMain.handle("Create", (_, path: string, kind: t.Kind, data?: Partial<Request["Data"]>) => api.Create(path, kind, data));
ipcMain.handle("Duplicate", (_, id: string) => api.Duplicate(id));
ipcMain.handle("CreateDraft", (_, kind: t.Kind, data?: Partial<Request["Data"]>) => api.CreateDraft(kind, data));
ipcMain.handle("Rename", (_, id: string, newName: string) => api.Rename(id, newName));
ipcMain.handle("Move", (_, drag: t.TreeChild, toDir: string, order: t.TreeChild[]) => api.Move(drag, toDir, order));
ipcMain.handle("Update", (_, id: string, data: Request["Data"]) => api.Update(id, data));
ipcMain.handle("Delete", (_, id: string) => api.Delete(id));
ipcMain.handle("DeleteDir", (_, dir: string) => api.DeleteDir(dir));
ipcMain.handle("Perform", (_, id: string) => api.Perform(id));
ipcMain.handle("Settings.Get", () => api.Settings.Get());
ipcMain.handle("Settings.Set", (_, s: t.Settings) => api.Settings.Set(s));
ipcMain.handle("GRPC.Methods", (_, id: string) => api.GRPC.Methods(id));
ipcMain.handle("GRPC.QueryFake", (_, target: string, method: string) => api.GRPC.QueryFake(target, method));
ipcMain.handle("GRPC.QueryValidate", (_, target: string, method: string, payload: string) => api.GRPC.QueryValidate(target, method, payload));
ipcMain.handle("SQL.Explain", (_, id: string) => api.SQL.Explain(id));
ipcMain.handle("SQLSource.Perform", (_, id: string, read: t.TableRead) => api.SQLSource.Perform(id, read));
ipcMain.handle("SQLSource.Test", (_, id: string) => api.SQLSource.Test(id));
ipcMain.handle("SQLSource.ListTables", (_, id: string) => api.SQLSource.ListTables(id));
ipcMain.handle("SQLSource.DescribeTable", (_, id: string, tableName: string) => api.SQLSource.DescribeTable(id, tableName));
ipcMain.handle("SQLSource.CountRows", (_, id: string, tableName: string, filter: t.TableFilter) => api.SQLSource.CountRows(id, tableName, filter));
ipcMain.handle("SQLSource.UpdateTableRows", (_, id: string, tableName: string, pkColumns: string[], updates: t.CellUpdate[]) => api.SQLSource.UpdateTableRows(id, tableName, pkColumns, updates));
ipcMain.handle("SQLSource.BuildTableUpdate", (_, id: string, tableName: string, pkColumns: string[], updates: t.CellUpdate[]) => api.SQLSource.BuildTableUpdate(id, tableName, pkColumns, updates));
ipcMain.handle("HTTPSource.ListEndpoints", (_, id: string) => api.HTTPSource.ListEndpoints(id));
ipcMain.handle("HTTPSource.GenerateExampleRequest", (_, id: string, key: t.EndpointKey) => api.HTTPSource.GenerateExampleRequest(id, key));
ipcMain.handle("HTTPSource.PerformVirtualEndpoint", (_, sourceID: string, key: t.EndpointKey, request: t.HTTPRequest) => api.HTTPSource.PerformVirtualEndpoint(sourceID, key, request));
ipcMain.handle("HTTPSource.Test", (_, id: string) => api.HTTPSource.Test(id));
ipcMain.handle("MCP.ListItems", (_, id: string) => api.MCP.ListItems(id));
ipcMain.handle("MCP.ReadResource", (_, id: string, uri: string) => api.MCP.ReadResource(id, uri));
ipcMain.handle("MCP.CallTool", (_, id: string, toolName: string, args: t.JSONValue) => api.MCP.CallTool(id, toolName, args));
ipcMain.handle("MCP.CallPrompt", (_, id: string, promptName: string, args: t.JSONValue) => api.MCP.CallPrompt(id, promptName, args));
ipcMain.handle("MCP.Complete", (_, id: string, params: t.MCPCompleteParams) => api.MCP.Complete(id, params));
