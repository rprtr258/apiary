import * as t from "@/types.ts";
import {Item} from "../item.ts";
import {api} from "../../api.ts";
import {formatSize} from "../../lib/utils.ts";
import {createSourceCache, isStale} from "../cache.ts";
import {store} from "../../store.ts";

export const componentType = "TableViewer";
export type StateSQLSourceTable = {
  sourceID: string,
  itemKey: string,
  tableName: string,
  tableInfo: t.TableInfo,
};

function formatTableLabel(table: t.TableInfo): string {
  return `${table.name} (${table.rowCount.toLocaleString()} rows, ${formatSize(table.sizeBytes)})`;
}

export const tablesCache = createSourceCache<t.TableInfo>(
  id => api.requestListTablesSQLSource(id),
  "Could not fetch tables",
);

function toTableItem(id: string, table: t.TableInfo): Item {
  return {
    key: table.name,
    label: table.name,
    tooltip: formatTableLabel(table),
    itemKey: table.name,
    section: "grid",
    onOpen: () => store.openViewer(table.name, componentType, {
      sourceID: id,
      itemKey: table.name,
      tableName: table.name,
      tableInfo: table,
    }),
  };
}

export function root(id: t.RequestID): Item {
  const cached = () => (tablesCache.get(id)?.items ?? []).map(table => toTableItem(id, table));
  return {
    key: "",
    label: "",
    badge: {label: "SQL/", color: "var(--accent)"},
    cached,
    children: () => {
      if (isStale(tablesCache, id))
        void tablesCache.fetch(id);
      const entry = tablesCache.get(id);
      return [{
        key: "Tables",
        label: "Tables",
        section: "grid",
        empty: entry !== undefined && !(entry.loading ?? false) && entry.items.length === 0,
        loading: () => tablesCache.get(id)?.loading ?? false,
        children: cached,
      }];
    },
    loading: () => tablesCache.get(id)?.loading ?? false,
    refresh: () => tablesCache.fetch(id),
  };
}
