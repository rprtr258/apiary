import * as t from "@/types.ts";
import {m} from "../lib/utils.ts";
import {NIcon} from "./dataview.ts";
import {NInput} from "./input.ts";
import {DeleteOutline} from "./icons.ts";

declare const is_id: unique symbol;
type ID = number & {[is_id]: true};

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
  fixedKeys?: boolean,
  checkboxes?: boolean,
  on: {
    update: (value: KVRow[]) => void,
  },
}) {
  const {value} = props;
  const fixed = props.fixed ?? false;
  const checkboxes = props.checkboxes ?? false;
  const keyCol = checkboxes ? "2/3" : "1/2";
  const valueCol = checkboxes ? "3/4" : "2/3";

  const gen_id: () => ID = (() => {
    let internal_id = -1 as ID;
    return (): ID => {
      internal_id = internal_id + 1 as ID;
      return internal_id;
    };
  })();
  const ids = value.map(_ => gen_id());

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

  const new_el_row = (id: ID, row: KVRow) => [
    ...(checkboxes ? [el_row_checkbox(row)] : []),
    NInput({
      placeholder: "Header",
      value: row.key,
      disabled: props.fixedKeys,
      on: {
        update: v => update_kv(id, "key", v),
        blur: fixed ? undefined : () => unfocus_kv(id),
      },
      style: {gridColumn: keyCol},
    }).el,
    NInput({
      placeholder: "Value",
      value: row.value,
      on: {
        update: v => update_kv(id, "value", v),
        blur: fixed ? undefined : () => unfocus_kv(id),
      },
      style: {gridColumn: valueCol},
    }).el,
    ...(fixed ? [] : [m("button",
      {
        style: {
          gridColumn: "3/4",
          padding: "4px 8px",
          border: "none",
          backgroundColor: "color-mix(in srgb, var(--err) 25%, transparent)",
          borderRadius: "4px",
          cursor: "pointer",
        },
        onclick: () => delete_kv(id),
      },
      NIcon({
        component: DeleteOutline,
        color: "var(--err)",
      }),
    )]),
  ];
  const el_rows = value.map((row, i) => {
    const id = ids[i];
    return new_el_row(id, row);
  });

  const add_kv = (k: string, v: string): void => {
    const id = gen_id();
    ids.push(id);
    const kv = {key: k, value: v};
    value.push(kv);
    const el_row = new_el_row(id, kv);
    el_rows.push(el_row);
    for (const el_child of el_row)
      el.insertBefore(el_child, el_empty[0]);

    if (k !== "") {
      const el_input = el_row[0] as HTMLInputElement;
      el_empty[0].value = "";
      el_input.focus();
      el_input.selectionStart = el_input.value.length;
    } else {
      const el_input = el_row[1] as HTMLInputElement;
      el_empty[1].value = "";
      el_input.focus();
      el_input.selectionStart = el_input.value.length;
    }

    props.on.update(value);
  };

  const el_empty = fixed ? [] : [
    NInput({
      placeholder: "New Header",
      value: "",
      on: {update: v => add_kv(v, "")},
    }).el,
    NInput({
      placeholder: "New Value",
      value: "",
      on: {update: v => add_kv("", v)},
    }).el,
  ];

  const update_kv = (id: ID, field: "key" | "value", new_value: string) => {
    const i = ids.findIndex(id2 => id2 === id);
    value[i][field] = new_value;

    props.on.update(value);
  };

  const el = m("div", {style: {
    padding: "4px 8px",
    "display": "grid",
    gridTemplateColumns: checkboxes ? "4% 46% 50%" : fixed ? "48% 52%" : "48% 48% 4%",
    gridColumnGap: "2px",
    gridRowGap: "3px",
  }}, [...el_rows, el_empty]);

  const delete_kv = (id: ID) => {
    const i = ids.findIndex(id2 => id2 === id);
    ids.splice(i, 1);
    value.splice(i, 1);
    for (const el_child of el_rows[i])
      el.removeChild(el_child);
    el_rows.splice(i, 1);

    props.on.update(value);
  };
  const unfocus_kv = (id: ID): void => {
    const i = ids.findIndex(id2 => id2 === id);
    const kv = value[i];
    if (kv.key !== "" || kv.value !== "") {
      return;
    }
    delete_kv(id);
  };

  return el;
};
