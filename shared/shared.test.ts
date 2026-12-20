import {expect, test} from "bun:test";
import {requireNonNull} from "./shared.ts";

test("requireNonNull preserves non-null values, including falsy values", () => {
  for (const value of [false, 0, ""])
    expect(requireNonNull(value)).toBe(value);
});

test("requireNonNull rejects null and undefined", () => {
  expect(() => requireNonNull(null)).toThrow("Expected a non-null value");
  expect(() => requireNonNull(undefined)).toThrow("Expected a non-null value");
});
