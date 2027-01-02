import * as t from "@/types.ts";
import {css} from "../lib/styles.ts";
import {m} from "../lib/utils.ts";
import {NInput} from "./input.ts";
import {glyph} from "./icons.ts";

const list = css(`
  display: grid;
  align-content: start;
  background: var(--pane);
  overflow: auto;
  min-height: 0;
`, {
  " > input:not([type=checkbox])": "border: 0; border-right: 1px solid var(--hair); border-bottom: 1px solid var(--hair); min-height: 30px;",
  " > input:focus": "box-shadow: inset 0 -1px var(--accent);",
  " > button": "border: 0; border-bottom: 1px solid var(--hair); background: transparent; color: var(--faint); cursor: pointer;",
  " > button:hover": "color: var(--err);",
});
const table = css("border-collapse: collapse; width: 100%;", {
  " :is(th, td)": "padding: 5px 10px; text-align: left; border: 1px solid var(--hair); overflow-wrap: anywhere;",
  " th": "background: var(--bg2); color: var(--faint); font-weight: 500;",
});
export function NKeyValues(rows: t.KV[]): HTMLTableElement {
  return m("table", {class: table},
    m("thead", {}, m("tr", {}, m("th", {}, "Name"), m("th", {}, "Value"))),
    m("tbody", {}, rows.map(row => m("tr", {}, m("td", {}, row.key), m("td", {}, row.value)))),
  );
}

// enabled defaults to true: rows without the field (headers, fresh rows) are
// always on; checkbox rows carry it explicitly.
export type KVRow = t.KV & {
  enabled?: boolean,
};

// kv editor. Free-form by default: rows are added via the empty bottom row,
// deleted per row, and rows left empty on blur are dropped (headers). fixed
// renders a caller-defined row set with no add/delete (endpoint query/path
// parameters); fixedKeys locks the key inputs (path rows must keep the {name}
// template key their value substitutes); checkboxes adds a per-row enable
// toggle.
export default function(props: {
  value: KVRow[],
  fixed?: boolean,
  keyLabel?: string,
  fixedKeys?: boolean,
  checkboxes?: boolean,
  on: {
    update: (value: KVRow[]) => void,
  },
}) {
  const {value, keyLabel = "Header"} = props;
  const fixed = props.fixed ?? false;
  const checkboxes = props.checkboxes ?? false;
  const keyCol = checkboxes ? "2/3" : "1/2";
  const valueCol = checkboxes ? "3/4" : "2/3";

  const el_row_checkbox = (row: KVRow): HTMLElement => {
    const el = m("input", {
      type: "checkbox",
      style: {gridColumn: "1/2", placeSelf: "center"},
      onchange: (e: Event) => {
        row.enabled = (e.target as HTMLInputElement).checked;
        props.on.update(value);
      },
    });
    el.checked = row.enabled ?? true;
    return el;
  };

  const new_el_row = (row: KVRow) => [
    ...(checkboxes ? [el_row_checkbox(row)] : []),
    NInput({
      placeholder: keyLabel,
      value: row.key,
      disabled: props.fixedKeys,
      on: {
        update: v => update_kv(row, "key", v),
        blur: fixed ? undefined : () => unfocus_kv(row),
      },
      style: {gridColumn: keyCol},
    }).el,
    NInput({
      placeholder: "Value",
      value: row.value,
      on: {
        update: v => update_kv(row, "value", v),
        blur: fixed ? undefined : () => unfocus_kv(row),
      },
      style: {gridColumn: valueCol},
    }).el,
    ...(fixed ? [] : [m("button",
      {
        title: "Delete row",
        style: {gridColumn: "-2/-1"},
        onclick: () => delete_kv(row),
      },
      glyph("trash", 15),
    )]),
  ];
  const el_rows = value.map(new_el_row);

  const add_kv = (k: string, v: string): void => {
    const kv: KVRow = {key: k, value: v};
    value.push(kv);
    const el_row = new_el_row(kv);
    el_rows.push(el_row);
    for (const el_child of el_row)
      el.insertBefore(el_child, el_empty[0]);

    const column = k !== "" ? 0 : 1;
    const input = el_row[column + (checkboxes ? 1 : 0)] as HTMLInputElement;
    el_empty[column].value = "";
    input.focus();
    input.selectionStart = input.value.length;
    props.on.update(value);
  };

  const el_empty = fixed ? [] : [
    NInput({
      placeholder: `New ${keyLabel}`,
      style: {gridColumn: keyCol},
      value: "",
      on: {update: v => add_kv(v, "")},
    }).el,
    NInput({
      placeholder: "New Value",
      value: "",
      on: {update: v => add_kv("", v)},
    }).el,
  ];

  const update_kv = (row: KVRow, field: "key" | "value", new_value: string) => {
    row[field] = new_value;
    props.on.update(value);
  };

  const el = m("div", {
    class: list,
    style: {
      gridTemplateColumns: `${checkboxes ? "30px " : ""}minmax(0, 2fr) minmax(0, 3fr)${fixed ? "" : " 32px"}`,
    },
  }, [...el_rows, el_empty]);

  const delete_kv = (row: KVRow) => {
    const i = value.indexOf(row);
    if (i < 0)
      return;
    value.splice(i, 1);
    for (const el_child of el_rows[i])
      el_child.remove();
    el_rows.splice(i, 1);
    props.on.update(value);
  };
  const unfocus_kv = (row: KVRow): void => {
    if (row.key === "" && row.value === "")
      delete_kv(row);
  };

  return el;
};
