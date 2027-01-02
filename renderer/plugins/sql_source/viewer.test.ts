import {describe, expect, mock, test} from "bun:test";
import {ok} from "@/result.ts";
import {requireNonNull} from "@/shared.ts";
import {Kind, SQLSourceRequest} from "@/types.ts";
import SQLSource from "./viewer.ts";

mock.module("../../api.ts", () => ({
  api: {
    requestTestSQLSource: async () => ok(undefined),
    requestListTablesSQLSource: async () => ok([]),
  },
}));

function mount(dsn: string) {
  const el = document.createElement("div");
  const patches: Partial<SQLSourceRequest>[] = [];
  const view = SQLSource(el, {update: async patch => {patches.push(patch);}});
  view.loaded({id: "db", kind: Kind.SQLSource, path: "Example", database: "postgres", dsn, readOnly: false});

  function field(name: string) {
    const row = [...el.querySelectorAll("label")].find(label => label.textContent === name);
    return requireNonNull(requireNonNull(row).querySelector("input"));
  }

  function edit(name: string, value: string) {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(new window.Event("input", {bubbles: true}));
  }

  return {el, edit, field, patches, close: () => view.unmount()};
}

describe("SQL source DSN", () => {
  test("keeps URL credentials and options synced with the individual fields", () => {
    const view = mount("postgres://one@host:5432/db");
    try {
      expect(view.field("Host").value).toBe("host");
      expect(view.patches).toEqual([]);
      view.edit("DSN", "postgresql://two:a%20b@demo:5433/catalog?sslmode=require");
      expect(view.field("Username").value).toBe("two");
      expect(view.field("Password").value).toBe("a b");
      expect(view.field("Port").value).toBe("5433");
      expect(view.field("Database").value).toBe("catalog");
      view.edit("Host", "db.example");
      view.edit("Password", "a@b");
      const expected = "postgresql://two:a%40b@db.example:5433/catalog?sslmode=require";
      expect(view.field("DSN").value).toBe(expected);
      expect(view.patches.at(-1)).toEqual({dsn: expected});
      expect(view.patches).toHaveLength(3);
    } finally {
      view.close();
    }
  });

  test("masks credentials in the combined DSN and lets the user reveal it without editing", () => {
    const view = mount("postgres://one@host:5432/db");
    try {
      const dsn = view.field("DSN");
      expect(dsn.type).toBe("text");
      view.edit("Password", "example");
      expect(dsn.type).toBe("password");
      requireNonNull(view.el.querySelector<HTMLButtonElement>("[title='Show DSN']")).click();
      expect(dsn.type).toBe("text");
      requireNonNull(view.el.querySelector<HTMLButtonElement>("[title='Hide DSN']")).click();
      expect(dsn.type).toBe("password");
      expect(view.patches).toHaveLength(1);
      view.edit("DSN", "host=localhost password=example");
      expect(dsn.type).toBe("password");
      view.edit("DSN", "postgres://host/db?password=example");
      expect(view.field("Options").type).toBe("password");
      view.edit("DSN", "postgres://host/db");
      expect(dsn.type).toBe("text");
    } finally {
      view.close();
    }
  });

  test("raw libpq DSNs stay editable without conversion", () => {
    const raw = "host=localhost dbname='my data'";
    const view = mount(raw);
    try {
      expect(view.field("DSN").value).toBe(raw);
      expect(view.el.textContent).not.toContain("Host");
      view.edit("DSN", "store:5432");
      view.edit("Database", "warehouse");
      expect(view.field("DSN").value).toBe("store:5432/warehouse");
      view.edit("DSN", raw);
      expect(view.patches.at(-1)).toEqual({dsn: raw});
      expect(view.el.textContent).not.toContain("Host");
    } finally {
      view.close();
    }
  });
});
