import {describe, test, expect} from "bun:test";
import {send} from "./jq.ts";
import {JQRequest} from "@/types.ts";

const request: JQRequest = {
  json: `{"a": 1, "b": 2}`,
  query: ".a",
};

describe("sendJQ", () => {
  test("executes a simple query and returns results", async () => {
    const result = await send(request);
    expect(result.response).toEqual(["1"]);
  });

  test("throws on jq error", async () => {
    await expect(send({...request, query: "..invalid.."})).rejects.toThrow("jq error");
  });

  test("handles empty results", async () => {
    const result = await send({...request, query: "empty"});
    expect(result.response).toEqual([]);
  });

  test("transforms every document of a JSONL stream", async () => {
    const result = await send({...request, json: `{"a": 1}
{"a": 2}`});
    expect(result.response).toEqual(["1", "2"]);
  });

  test("preserves complete JSON values including strings and empty strings", async () => {
    const result = await send({json: JSON.stringify(["foo", "", "a\nb", "null", 42, {a: 1}]), query: ".[]"});
    expect(result.response).toEqual([`"foo"`, `""`, `"a\\nb"`, `"null"`, "42", `{"a":1}`]);
  });

  test("rejects a stream with a runtime error before a successful result", async () => {
    await expect(send({json: "1\n{\"a\":2}", query: ".a"})).rejects.toThrow("Cannot index number");
  });

  test("allows debug output without treating it as an error", async () => {
    const result = await send({...request, query: ".a | debug"});
    expect(result.response).toEqual(["1"]);
  });

  test("rejects on invalid json body", async () => {
    await expect(send({...request, json: "not json"})).rejects.toThrow("jq error");
  });
});
