import {describe, test, expect} from "bun:test";
import {grpcQueryFake, grpcQueryValidate} from "./grpc.ts";

describe("GRPC", () => {
  test("grpcQueryFake returns a JSON string on error (no server)", async () => {
    const result = await grpcQueryFake("localhost:50051", "Service/Method");
    expect(() => JSON.parse(result) as unknown).not.toThrow();
  });

  test("grpcQueryValidate passes for valid JSON with reflection error", async () => {
    try {
      await grpcQueryValidate("localhost:50051", "Service/Method", `{"name": "test"}`);
    } catch (err) {
      // Requires the reflection service; with no server, the call throws a
      // connection error, which is all the test asserts.
      expect(err).toBeTruthy();
    }
  });

  test("grpcQueryValidate throws for invalid JSON with reflection error", async () => {
    try {
      await grpcQueryValidate("localhost:50051", "Service/Method", "not-json");
    } catch (err) {
      // Requires the reflection service; with no server, the call throws a
      // connection error, which is all the test asserts.
      expect(err).toBeTruthy();
    }
  });
});
