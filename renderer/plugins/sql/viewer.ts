import * as t from "@/types.ts";
import {m, Signal} from "../../lib/utils.ts";
import {columnFrame} from "../frames.ts";
import {api} from "../../api.ts";
import {useRequest} from "../../hooks/useRequest.ts";
import {store} from "../../store.ts";
import {NEmpty, NTag, tagColors} from "../../components/dataview.ts";
import {NCopyable} from "../../components/copy.ts";
import {NEmptyResponse} from "../../components/ViewJSON.ts";
import {css} from "../../lib/styles.ts";
import NButton from "../../components/button.ts";
import {NSelect, NSelectInput} from "../../components/input_select.ts";
import {NInputGroup} from "../../components/input.ts";
import {NSplit, NTabs} from "../../components/layout.ts";
import {DataTable} from "../../components/TableView.ts";
import EditorSQL from "../../EditorSQL.ts";
import PlanDiagram from "./plan.ts";

type Request = t.SQLRequest;

const stats = css("display: flex; padding: 0 10px; align-items: center; gap: 8px; color: var(--faint); font-size: 12px; white-space: nowrap;");
const planPane = css("height: 100%; display: flex; flex-direction: column; min-height: 0; overflow: clip;");

type PlanState =
  | {kind: "idle"}
  | {kind: "loading"}
  | {kind: "error", message: string}
  | {kind: "plan", plan: t.SQLExplain};

function requestKey(request: Request): string {
  return JSON.stringify([request.dsn, request.database, request.query]);
}

function pre(text: string): HTMLElement {
  return m("pre", {style: {
    padding: "8px",
    height: "100%",
    boxSizing: "border-box",
    whiteSpace: "pre-wrap",
    overflow: "auto",
    flex: "1",
    minHeight: "0",
  }}, text);
}

export default function(
  el: HTMLElement,
  show_request: Signal<boolean>,
  on: {
    update: (patch: Partial<Request>) => Promise<void>,
    send: () => Promise<void>,
  },
): {
  loaded(r: t.Request): void,
  push_history_entry(he: t.HistoryEntry): void,
  unmount(): void,
} {
  el.append(NEmpty({description: "Loading request..."}));
  const dataTable = DataTable();
  const summary = m("div", {class: stats});
  const data = m("div", {class: "h100"}, NEmptyResponse("No results yet"));
  let result: t.SQLResponse | undefined;
  const copyable = NCopyable(dataTable.el, () => JSON.stringify(result?.rows, null, 2));
  const unmounts: (() => void)[] = [];
  const requestHook = useRequest<t.SQLRequest>({initialRequest: {
    database: "postgres",
    dsn: "",
    query: "",
  }, on: {update: on.update}});

  // Plan tabs: the plan is fetched for the current request when either tab is
  // opened, kept while the query/dsn/database stay unchanged, and never
  // stored in history. "Plan" draws the parsed unified-format tree;
  // "Plan (raw)" shows the backend's own EXPLAIN text. One EXPLAIN round trip
  // feeds both (EXPLAIN ANALYZE actually executes the query on some backends).
  let current: t.Request | null = null;
  let plan_shown = false;
  let plan_key: string | null = null;
  let plan_state: PlanState = {kind: "idle"};
  const el_plan = m("div", {class: planPane});
  const el_plan_raw = m("div", {class: planPane});
  const diagram = PlanDiagram(el_plan);
  unmounts.push(diagram.unmount);
  function render_plan(): void {
    if (plan_state.kind === "plan") {
      if (plan_state.plan.plan !== undefined) {
        el_plan.replaceChildren(diagram.el);
        diagram.loaded(plan_state.plan.plan);
      } else {
        el_plan.replaceChildren(NEmpty({description: "Could not parse the plan — see the Plan (raw) tab."}));
      }
      const raw = plan_state.plan.raw;
      el_plan_raw.replaceChildren(NCopyable(pre(raw), () => raw));
      return;
    }
    const node =
      plan_state.kind === "error" ? pre(plan_state.message) :
      NEmpty({description:
        plan_state.kind === "loading" ? "Running EXPLAIN..." :
        "Open this tab to fetch the plan."});
    el_plan.replaceChildren(node);
    el_plan_raw.replaceChildren(node.cloneNode(true));
  }
  async function fetch_plan(): Promise<void> {
    if (current === null)
      return;
    const request = current as Request;
    const key = requestKey(request);
    // NTabs fires onSelect only on tab change, so reaching here after a
    // failed fetch means the tab was hidden and shown again - retry it.
    if (key === plan_key && plan_state.kind !== "error")
      return;
    plan_key = key;
    plan_state = {kind: "loading"};
    render_plan();
    const fetched = current;
    const res = await api.requestExplainSQL(current.id);
    if (current !== fetched) // request switched while fetching
      return;
    plan_state =
      res.kind === "ok" ? {kind: "plan", plan: res.value} :
      {kind: "error", message: res.value};
    render_plan();
  }
  const tabs = NTabs({
    trailing: summary,
    tabs: [
      {name: "Data", elem: data, onSelect: () => {
        plan_shown = false;
      }},
      {name: "Plan", elem: el_plan, onSelect: () => {
        plan_shown = true;
        diagram.fit();
        fetch_plan();
      }},
      {name: "Plan (raw)", elem: el_plan_raw, onSelect: () => {
        plan_shown = true;
        fetch_plan();
      }},
    ],
  });

  return {
    loaded: (r: t.Request): void => {
      current = r;
      plan_key = null;
      plan_state = {kind: "idle"};
      render_plan();
      if (plan_shown)
        fetch_plan();

      const request = r as Request;
      requestHook.requestSignal.value = request;
      const el_run = NButton({
        primary: true,
        on: {click: async () => {
          await on.send().catch(() => {});
        }},
      }, "Run");
      const {el: el_editor, destroy} = EditorSQL({
        value: request.query,
        on: {update: (query: string) => update_request({query})},
        class: "h100",
      });
      unmounts.push(destroy);
      const db_select = NSelect({
        style: {minWidth: "0"},
        label: t.Database[request.database],
        options: Object.keys(t.Database).map(db => ({label: t.Database[db as keyof typeof t.Database], value: db})),
        on: {update: (database: string) => {
          // DSN options list only sources of the chosen database, so a chosen source cannot be kept.
          const patch: Partial<Request> = {database: database as t.Database};
          const current = r as Request; // live request, the captured `request` is stale after updates
          if (current.dsn in store.requests && store.requests[current.dsn].kind === t.Kind.SQLSource && store.requests[current.dsn].subKind !== database) {
            patch.dsn = "";
          }
          update_request(patch);
        }},
      });
      const dsn_select = NSelectInput({
        placeholder: "DSN",
        options: () => Object.entries(store.requests)
          .filter(([, source]) => source.kind === t.Kind.SQLSource && source.subKind === (r as Request).database)
          .map(([id, source]) => ({label: source.path, value: id})),
        value: request.dsn,
        on: {update: (dsn: string) => update_request({dsn})},
      });
      const update_request = (patch: Partial<Request>): void => {
        el_run.disabled = true;
        requestHook.update(patch).finally(() => {
          el_run.disabled = false;
        }).catch(() => {
          db_select.set(requestHook.requestSignal.value.database);
          dsn_select.set(requestHook.requestSignal.value.dsn);
        });
      };

      const el_input_group = NInputGroup(
        {style: {
          display: "grid",
          gridTemplateColumns: "min(35%, 138px) minmax(0, 1fr) auto",
        }},
        db_select.el,
        dsn_select.el,
        el_run.el,
      );

      const split = NSplit(NCopyable(el_editor, () => requestHook.requestSignal.value.query), tabs, {sizes: ["45fr", "55fr"]});
      unmounts.push(() => split.unmount());
      columnFrame({el, inputGroup: el_input_group, split, show_request, unmounts});
    },
    push_history_entry(he: t.HistoryEntry) {
      if (he.kind !== t.Kind.SQL)
        return;
      result = he.response;
      const {columns, rows, typenames, types, affectedRows} = result;
      const count = columns.length === 0 && affectedRows !== undefined
        ? `${affectedRows.reduce((n, value) => n + value, 0)} affected`
        : `${rows.length} ${rows.length === 1 ? "row" : "rows"}`;
      const duration = he.received_at.getTime() - he.sent_at.getTime();
      summary.replaceChildren(NTag({label: count, color: tagColors.success}), `${duration} ms`);
      dataTable.update({columns, rows: rows as t.RowValue[][], typenames, types, on: {}});
      if (data.firstChild !== copyable)
        data.replaceChildren(copyable);
    },
    unmount() {
      for (const unmount of unmounts) {
        unmount();
      }
    },
  };
};
