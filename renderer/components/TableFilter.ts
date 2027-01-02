import * as t from "@/types.ts";
import {m, s} from "../lib/utils.ts";
import {NSelect, NSelectInput} from "./input_select.ts";
import {NInput} from "./input.ts";
import {css} from "../lib/styles.ts";

// Operators that compare against the value input, in display order; the null
// checks take no value and apply as soon as they are selected.
const VALUE_OPS: t.FilterOp[] = ["=", "!=", "like", "not like", "<", "<=", ">", ">=", "in"];
const NULL_OPS: t.FilterOp[] = ["is null", "is not null"];

const controls = css(`
  display: flex;
  flex: 1 1 340px;
  min-width: 0;
  align-items: stretch;
  background: var(--bg);
`, {
  " :is(input, select, button)": "height: 32px; border: 0; border-radius: 0; box-sizing: border-box; border-right: 1px solid var(--hair); font: 12px monospace; min-width: 0; background: transparent;",
  " :is(input:focus, select:focus-visible, button:focus-visible)": "box-shadow: inset 0 -2px var(--accent);",
  " select": "flex: none; background: var(--bg2); gap: 5px;",
  " button": "width: 35px; display: grid; place-items: center; flex: none; color: var(--accent); background: var(--bg2); cursor: pointer;",
  " button:is(:hover, [aria-pressed=true])": "background: var(--sel);",
});

function operatorWidth(op: t.FilterOp): string {
  return `${Math.max(58, op.length * 8 + 36)}px`;
}

/** Filter bar for the table viewer: a "Manual" toggle plus a column picker,
 * operator picker and value input. Builder mode filters one column with one
 * operator; manual mode takes a full SQL condition instead. Every change is
 * applied debounced — value operators only when a column is picked and the
 * value is not empty, the null checks as soon as they are selected (only
 * offered for nullable columns). The raw value string is sent as is; parsing
 * into SQL literal(s) happens in the main process. */
export default function TableFilter(
  columns: () => t.ColumnInfo[],
  on: {
    apply: (filter: t.TableFilter | null) => void,
  },
  options?: {debounceMs?: number},
): {el: HTMLElement} {
  const debounceMs = options?.debounceMs ?? 1000;

  let column = "";
  let op: t.FilterOp = "=";
  let value = "";
  let expr = "";
  let manual = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const builderFilter = (): t.TableFilter | null => {
    if (column === "")
      return null;
    if (!VALUE_OPS.includes(op))
      return {kind: "simple", column, op, value: null};
    if (value === "")
      return null;
    return {kind: "simple", column, op, value};
  };

  const currentFilter = (): t.TableFilter | null =>
    manual ? (expr.trim() === "" ? null : {kind: "manual", expr}) : builderFilter();

  // Debounced: a filter change is applied 1s after the last edit.
  const schedule = (): void => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      on.apply(currentFilter());
    }, debounceMs);
  };

  const el_column = NSelectInput({
    placeholder: "Column",
    options: () => columns().map(c => ({label: c.name, value: c.name})),
    value: "",
    style: {flex: "0 1 152px"},
    on: {update: c => {
      column = c;
      // Null checks are not offered for NOT NULL columns: drop a selected
      // null check when such a column gets picked.
      const col = columns().find(cc => cc.name === c);
      if (col !== undefined && !col.nullable && !VALUE_OPS.includes(op)) {
        op = "=";
        el_value.disabled = false;
      }
      rebuildOpSelect();
      schedule();
    }},
  });
  const el_op_slot = m("div", {style: {display: "contents"}});
  function rebuildOpSelect(): void {
    const col = columns().find(c => c.name === column);
    const select = NSelect<t.FilterOp>({
      options: (col !== undefined && !col.nullable ? VALUE_OPS : [...VALUE_OPS, ...NULL_OPS])
        .map(o => ({label: o, value: o})),
      label: op,
      style: {width: operatorWidth(op)},
      on: {update: next => {
        op = next;
        select.el.style.width = operatorWidth(op);
        // Null checks ignore the value input: disable and clear it so the
        // stored value cannot leak into a later operator switch.
        const nullOp = !VALUE_OPS.includes(op);
        el_value.disabled = nullOp;
        if (nullOp) {
          el_value.value = "";
          value = "";
        }
        schedule();
      }},
    });
    select.el.setAttribute("data-testid", "filter-op");
    el_op_slot.replaceChildren(select.el);
  }
  rebuildOpSelect();
  const el_value = NInput({
    placeholder: "Value",
    style: {flex: "1 1 120px"},
    on: {update: v => {
      value = v;
      if (column === "")
        return; // no column picked: value edits cannot form a filter, no apply
      schedule();
    }},
  }).el;
  const el_expr = NInput({
    placeholder: "SQL condition, e.g. name LIKE 'a%' AND age >= 18",
    style: {flex: "1 1 200px"},
    on: {update: v => {
      expr = v;
      schedule();
    }},
  }).el;

  const el_builder = m("div", {"data-testid": "filter-builder-row", style: {display: "flex", alignItems: "center", flex: "1", minWidth: "0"}},
    el_column.el,
    el_op_slot,
    el_value,
  );
  const el_manual = m("div", {"data-testid": "filter-manual-row", style: {display: "none", alignItems: "center", flex: "1", minWidth: "0"}},
    el_expr,
  );
  const glyph = s("path", {});
  const el_toggle = m("button", {onclick: () => setManual(!manual)},
    s("svg", {width: "16", height: "16", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": 1.8, "stroke-linecap": "round", "stroke-linejoin": "round"}, glyph),
  );

  function renderMode(): void {
    el_builder.style.display = manual ? "none" : "flex";
    el_manual.style.display = manual ? "flex" : "none";
    el_toggle.title = manual ? "Structured filter" : "Manual filter";
    el_toggle.setAttribute("aria-label", el_toggle.title);
    el_toggle.setAttribute("aria-pressed", String(manual));
    glyph.setAttribute("d", manual ? "M7 6l-5 6 5 6M17 6l5 6-5 6M14 3l-4 18" : "M3 5h18l-7 8v6l-4 2v-8z");
  }
  // Builder filter as editable text ("column op value", "column is null")
  // for carrying it into the manual expression; empty when the builder holds
  // no complete filter.
  const builderText = (): string => {
    const f = builderFilter();
    if (f === null || f.kind !== "simple")
      return "";
    return f.value === null ? `${f.column} ${f.op}` : `${f.column} ${f.op} ${f.value}`;
  };

  function setManual(next: boolean): void {
    manual = next;
    renderMode();
    if (manual) {
      // The expression is a view of the builder filter: every switch to
      // manual discards its previous content and restores it from the
      // builder. The carried text is not applied as is (its raw form is not
      // valid SQL for string values) — the builder predicate stays applied;
      // a pending debounce is flushed at once.
      expr = builderText();
      el_expr.value = expr;
      if (expr !== "") {
        const pending = timer !== undefined;
        clearTimeout(timer);
        timer = undefined;
        if (pending)
          on.apply(builderFilter());
        return;
      }
    }
    schedule(); // mode switch applies the filter of the mode being entered
  }
  renderMode();

  el_column.el.setAttribute("data-testid", "filter-column");
  el_value.setAttribute("data-testid", "filter-value");
  el_expr.setAttribute("data-testid", "filter-expr");

  const el = m("div", {class: controls},
    el_toggle,
    el_builder,
    el_manual,
  );

  return {el};
}
