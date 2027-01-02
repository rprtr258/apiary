import * as t from "@/types.ts";
import {api} from "../../api.ts";
import {m} from "../../lib/utils.ts";
import {Eye, EyeClosed} from "../../components/icons.ts";
import {css} from "../../lib/styles.ts";
import {sourceField, sourceForm, sourceStatus} from "../../components/SourceForm.ts";
import {NSelect} from "../../components/input_select.ts";
import {NInput} from "../../components/input.ts";
import {NTabs} from "../../components/layout.ts";
import {tablesCache} from "./item.ts";
import SchemaCanvas from "../../components/SchemaCanvas.ts";
import {sourceViewer} from "../frames.ts";

type Request = t.SQLSourceRequest;

const parts = css(`
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 20px;
  @container (max-width: 720px) { grid-template-columns: minmax(0, 1fr); }
`, {":empty": "display: none;"});
const readOnlyField = css(`
  display: flex;
  align-items: center;
  align-self: flex-start;
  gap: 8px;
  margin-left: calc(var(--caption) + 10px);
  cursor: pointer;
  @container (max-width: 510px) { margin-left: 0; }
`);

// Socket paths, SQLite files and libpq keyword/value DSNs stay raw. Only
// expose editable parts for URLs that can be split without dropping data.
function normalizeDSN(database: t.Database, dsn: string) {
  if (database === "sqlite")
    return null;
  if (dsn === "" || dsn === ":memory:") {
    const protocol = database === "clickhouse" ? "http" : database;
    return {uri: `${protocol}://localhost`, empty: true, shorthand: false};
  }
  if (dsn.includes("://"))
    return {uri: dsn, empty: false, shorthand: false};
  if (!["postgres", "redis"].includes(database) || dsn.startsWith("/") || dsn.split("?")[0].includes("="))
    return null;
  return {uri: `${database}://${dsn}`, empty: false, shorthand: true};
}

function sourceURL(database: t.Database, dsn: string) {
  const base = normalizeDSN(database, dsn);
  if (base === null)
    return null;
  try {
    const url = new URL(base.uri);
    if (url.hostname === "" || url.pathname.slice(1).includes("/") || url.hash !== "")
      return null;
    return {
      host: base.empty ? "" : url.hostname,
      port: url.port,
      user: decodeURIComponent(url.username),
      password: decodeURIComponent(url.password),
      db: decodeURIComponent(url.pathname.slice(1)),
      options: url.search.slice(1),
      prefix: base.shorthand ? "" : url.protocol + "//",
      hasPath: url.pathname !== "",
    };
  } catch {
    return null;
  }
}

const secretRow = css("position:relative;", {
  " input": "padding-right:34px;",
  " button": "position:absolute; bottom:0; right:0; width:31px; height:31px; padding:7px; color:var(--faint); cursor:pointer; background:none; border:0;",
  " button:hover": "color:var(--ink);",
});

function sensitiveField(name: string, input: HTMLInputElement) {
  const toggle = m("button", {type: "button", onclick: () => display(input.type === "password")});
  function display(reveal: boolean) {
    input.type = reveal ? "text" : "password";
    toggle.title = (reveal ? "Hide " : "Show ") + name;
    toggle.replaceChildren((reveal ? EyeClosed : Eye).cloneNode(true));
  }
  function sync() {
    const sensitive = /:[^/]*@|(?:password|passwd|pwd|token|secret|api[_-]?key)\s*=/i.test(input.value);
    if (toggle.hidden === !sensitive)
      return;
    toggle.hidden = !sensitive;
    display(!sensitive);
  }
  toggle.hidden = true;
  input.addEventListener("input", sync);
  sync();
  return {el: m("div", {class: secretRow}, sourceField(name, input), toggle), sync};
}

function dsnFields(database: t.Database, dsn: string, change: (dsn: string) => void): HTMLElement[] {
  const values = sourceURL(database, dsn);
  if (values === null)
    return [];
  const host = NInput({value: values.host}).el;
  const port = NInput({value: values.port}).el;
  const user = NInput({value: values.user}).el;
  const password = NInput({value: values.password, placeholder: "Optional"}).el;
  password.type = "password";
  const db = NInput({value: values.db}).el;
  const options = NInput({value: values.options, placeholder: "key=value"}).el;
  const compose = () => {
    const credentials = encodeURIComponent(user.value) + (password.value === "" ? "" : ":" + encodeURIComponent(password.value));
    const hostname = host.value.includes(":") && !host.value.startsWith("[") ? `[${host.value}]` : host.value;
    const server = hostname + (port.value === "" ? "" : ":" + port.value);
    const query = options.value === "" ? "" : "?" + options.value;
    const path = db.value === "" && !values.hasPath ? "" : "/" + encodeURIComponent(db.value);
    change(values.prefix + (credentials === "" ? "" : credentials + "@") + server + path + query);
  };
  for (const input of [host, port, user, password, db, options])
    input.addEventListener("input", compose);
  return [
    sourceField("Host", host), sourceField("Port", port),
    sourceField("Username", user), sourceField("Password", password),
    sourceField("Database", db), sensitiveField("Options", options).el,
  ];
}

export default sourceViewer<Request>(({el, request, requestID, update, unmounts}) => {
  const status = sourceStatus(updateConnectionStatus);
  async function updateConnectionStatus(): Promise<void> {
    const finish = status.begin();
    const res = await api.requestTestSQLSource(requestID);
    finish(res.map_or_else(
      _ => "✓ Connected",
      err => `Connection failed: ${err}`,
    ), res.kind === "ok");
  }

  async function updateRequest(patch: Partial<Request>): Promise<void> {
    try {
      await update(patch);
    } catch {
      return;
    }
    if (patch.dsn !== undefined || patch.database !== undefined) {
      tablesCache.drop(requestID);
      schemaRevision++;
      schema.loaded([]);
      if (showingSchema)
        void loadSchema();
    }
    await updateConnectionStatus();
  }
  let driver = request.database;
  const driverSelect = NSelect<t.Database>({
    label: t.Database[driver],
    options: Object.entries(t.Database).map(([db, label]) => ({label, value: db as t.Database})),
    on: {update: database => {
      driver = database;
      syncFields();
      updateRequest({database});
    }},
  });
  const dsnInput = NInput({
    placeholder: "DSN",
    value: request.dsn,
    on: {update: dsn => {
      syncFields();
      updateRequest({dsn});
    }},
  }).el;
  const dsnRow = sensitiveField("DSN", dsnInput);
  const fields = m("div", {class: parts});
  function syncFields(): void {
    fields.replaceChildren(...dsnFields(driver, dsnInput.value, dsn => {
      dsnInput.value = dsn;
      dsnRow.sync();
      updateRequest({dsn});
    }));
  }
  syncFields();
  const readOnly = m("input", {
    type: "checkbox",
    onchange: () => updateRequest({readOnly: readOnly.checked}),
  });
  readOnly.checked = request.readOnly;
  const el_connection_tab = sourceForm(
    sourceField("Driver", driverSelect.el),
    dsnRow.el,
    fields,
    m("label", {class: readOnlyField}, readOnly, "Read only"),
    status.el,
  );

  const el_schema_tab = m("div", {class: "h100", style: {position: "relative", overflow: "clip"}});
  const schema = SchemaCanvas(el_schema_tab);
  let schemaRevision = 0;
  let showingSchema = false;
  let loadedRevision = -1;
  unmounts.push(() => {
    schemaRevision++;
    showingSchema = false;
    schema.unmount();
  });

  const el_container = NTabs({
    tabs: [
      {name: "Connection", elem: el_connection_tab, onSelect: () => {showingSchema = false;}},
      {name: "Schema", elem: el_schema_tab, onSelect: () => {showingSchema = true; void loadSchema();}},
    ],
  });

  el.replaceChildren(el_container);
  updateConnectionStatus();

  async function loadSchema(): Promise<void> {
    const revision = schemaRevision;
    if (loadedRevision === revision)
      return;
    loadedRevision = revision;
    const tableInfos = await api.requestListTablesSQLSource(requestID);
    if (revision !== schemaRevision)
      return;
    if (tableInfos.kind === "err") {
      loadedRevision = -1;
      console.error("Could not load schema", tableInfos.value);
      return;
    }
    const results = await Promise.all(tableInfos.value.map(async tableInfo => {
      const schema = await api.requestDescribeTableSQLSource(requestID, tableInfo.name);
      return schema.kind === "ok" ? {name: tableInfo.name, schema: schema.value} : null;
    }));
    const tables = results.filter((t): t is NonNullable<typeof t> => t !== null);
    if (revision === schemaRevision)
      schema.loaded(tables);
  }
});
