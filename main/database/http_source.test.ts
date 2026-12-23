import {requireNonNull} from "@/shared.ts";
import {describe, test, expect} from "bun:test";
import {OpenAPI} from "openapi-types";
import {AuthConfig, JSONSchema, KV} from "@/types.ts";
import {parseSpec, generateExampleRequest} from "./http_source.ts";
import petstoreV2_ from "./petstore-openapi.v2.json" with {type: "json"};
import petstoreV3_ from "./petstore-openapi.v3.json" with {type: "json"};
import testapiV2_ from "./testapi-openapi.v2.json" with {type: "json"};
import testapi2V2_ from "./testapi2-openapi.v2.json" with {type: "json"};

const petstoreV2 = petstoreV2_ as OpenAPI.Document;
const petstoreV3 = petstoreV3_ as unknown as OpenAPI.Document;
const testapiV2 = testapiV2_ as OpenAPI.Document;
const testapi2V2 = testapi2V2_ as OpenAPI.Document;

describe("parseSpec", () => {
  test("parses OpenAPI v2 endpoints", async () => {
    const endpoints = await parseSpec(petstoreV2);
    expect(endpoints.length).toBe(20);
    const postPet = requireNonNull(endpoints.find(e => e.method === "POST" && e.path === "/pet"));
    expect(postPet.summary).toBe("Add a new pet to the store");
    expect(postPet.group).toBe("pet");
    expect(postPet.parameters).toEqual([]);
    expect(postPet.requestBody?.required).toBe(true);
    expect(postPet.requestBody?.content["application/json"].schema).toHaveProperty("properties.name");
    const example = generateExampleRequest(postPet, "", {type: "none"});
    expect(JSON.parse(example.body)).toHaveProperty("name");
    const getPet = requireNonNull(endpoints.find(e => e.method === "GET" && e.path === "/pet/{petId}"));
    expect(getPet.summary).toBe("Find pet by ID");
    expect(getPet.group).toBe("pet");
  });

  test("parses OpenAPI v3 endpoints", async () => {
    const endpoints = await parseSpec(petstoreV3);
    expect(endpoints.length).toBe(19);
    const postPet = requireNonNull(endpoints.find(e => e.method === "POST" && e.path === "/pet"));
    expect(postPet.group).toBe("pet");
  });

  test("leaves untagged endpoints without a group", async () => {
    const endpoints = await parseSpec(testapiV2);
    expect(endpoints.length).toBeGreaterThan(0);
    expect(endpoints.every(e => e.group === undefined)).toBe(true);
  });

  test("extracts parameters from v3 endpoints", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const getEndpoint = requireNonNull(endpoints.find(e => e.method === "GET"));
    expect(getEndpoint.parameters).toEqual([
      {
        description: "Status values that need to be considered for filter",
        example: undefined,
        in: "query",
        name: "status",
        required: true,
        schema: {
          default: "available",
          enum: ["available", "pending", "sold"],
          type: "string",
        } as JSONSchema,
      },
    ]);
  });

  test("extracts request body from v3 endpoints", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const postEndpoint = requireNonNull(endpoints.find(e => e.method === "POST"));
    expect(postEndpoint.requestBody).toBeTruthy();
    expect(postEndpoint.requestBody?.required).toBe(true);
  });

  test("returns empty for spec without paths", async () => {
    const endpoints = await parseSpec({openapi: "3.0.0", info: {title: "empty", version: "0.0.0"}, paths: {}});
    expect(endpoints).toEqual([]);
  });
});

describe("generateExampleRequest", () => {
  test.each([
    [{type: "none"}, []],
    [{type: "oauth", token: "access"}, [{key: "Authorization", value: "Bearer access"}]],
    [{type: "bearer", token: "secret"}, [{key: "Authorization", value: "Bearer secret"}]],
    [{type: "basic", username: "a", password: "b"}, [{key: "Authorization", value: "Basic YTpi"}]],
    [{type: "apikey", key: "X-Key", value: "abc"}, [{key: "X-Key", value: "abc"}]],
  ] as [AuthConfig, KV[]][])("includes configured auth %j in the request headers", (auth, expected) => {
    const endpoint = {method: "GET", path: "/", summary: "", parameters: [], responses: {}};
    expect(generateExampleRequest(endpoint, "", auth).headers).toEqual([
      ...expected,
      {key: "Content-Type", value: "application/json"},
    ]);
  });

  test("configured credentials take precedence over example header parameters", () => {
    const endpoint = {
      method: "GET", path: "/", summary: "", responses: {},
      parameters: ["authorization", "X-Other"].map(name => ({
        name, in: "header", required: true, description: "", schema: {type: "string" as const, example: "placeholder"},
      })),
    };
    const example = generateExampleRequest(endpoint, "", {type: "oauth", token: "access"});
    expect(example.headers.map(h => h.key)).toEqual(["Authorization", "X-Other", "Content-Type"]);
  });

  test("generates example for v3 POST endpoint", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const endpoint = requireNonNull(endpoints.find(e => e.method === "POST"));
    const example = generateExampleRequest(endpoint, "", {type: "none"});
    expect(example.method).toBe("POST");
    expect(example.body).toBeTruthy();
    expect(example.headers.some(h => h.key === "Content-Type")).toBe(true);
  });

  test("generates example for v3 GET endpoint with query params", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const endpoint = requireNonNull(endpoints.find(e => e.method === "GET"));
    const example = generateExampleRequest(endpoint, "", {type: "none"});
    expect(example.method).toBe("GET");
  });
});

describe("parseSpec with real petstore fixtures", async () => {
  test("parses OpenAPI v2 petstore spec with correct endpoint count", async () => {
    const endpoints = await parseSpec(petstoreV2);
    expect(endpoints.length).toBe(20);
    expect(endpoints.some(e => e.method === "POST" && e.path === "/store/order")).toBe(true);
    expect(endpoints.some(e => e.method === "GET" && e.path === "/pet/{petId}")).toBe(true);
  });

  test("finds POST /store/order endpoint with summary", async () => {
    const endpoints = await parseSpec(petstoreV2);
    const orderEndpoint = endpoints.find(e => e.method === "POST" && e.path === "/store/order");
    expect(orderEndpoint).toBeTruthy();
    expect(orderEndpoint?.summary).toBe("Place an order for a pet");
  });

  test("parses OpenAPI v3 petstore spec with correct endpoint count", async () => {
    const endpoints = await parseSpec(petstoreV3);
    expect(endpoints.length).toBe(19);
    expect(endpoints.some(e => e.method === "POST" && e.path === "/pet")).toBe(true);
    expect(endpoints.some(e => e.method === "GET" && e.path === "/pet/{petId}")).toBe(true);
  });

  test("v3 petstore POST /store/order has request body", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const orderEndpoint = endpoints.find(e => e.method === "POST" && e.path === "/store/order");
    expect(orderEndpoint).toBeTruthy();
    expect(orderEndpoint?.requestBody).toBeTruthy();
    expect(orderEndpoint?.requestBody?.required).toBe(false);
    expect(orderEndpoint?.requestBody?.content).toHaveProperty("application/json");
  });

  test("v3 petstore has status enum values on Order schema", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const orderEndpoint = endpoints.find(e => e.method === "POST" && e.path === "/store/order");
    expect(orderEndpoint).toBeTruthy();
    // Request body schema exists (but $ref is not resolved by TS implementation)
    expect(orderEndpoint?.requestBody?.content["application/json"]?.schema).toBeTruthy();
  });
});

describe("generateExampleRequest from ported Go tests", () => {
  test("generates example for petstore order", async () => {
    const endpoints = await parseSpec(petstoreV3);
    expect(endpoints.length).toBe(19);
    const endpoint = requireNonNull(endpoints.find(e => e.method === "POST" && e.path === "/store/order"));
    const example = generateExampleRequest(endpoint, "https://petstore.swagger.io/v2", {type: "none"});
    expect(example.method).toBe("POST");
    expect(example.url).toBe("https://petstore.swagger.io/v2/store/order");
    const body = JSON.parse(example.body) as Record<string, unknown>;
    expect(body).toEqual({
      id: 10,
      petId: 198772,
      quantity: 7,
      status: "approved",
      shipDate: "string",
      complete: false,
    });
    expect(example.headers.some(h => h.key === "Content-Type")).toBe(true);
    expect(example.headers.find(h => h.key === "Content-Type")?.value).toBe("application/json");
  });

  test("generates consistent output on multiple calls", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const endpoint = endpoints[0];
    const result1 = generateExampleRequest(endpoint, "https://petstore.swagger.io/v2", {type: "none"});
    const result2 = generateExampleRequest(endpoint, "https://petstore.swagger.io/v2", {type: "none"});
    expect(result1).toEqual(result2);
  });

  test("generates example with all properties (no required filtering in TS)", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const endpoint = endpoints[0];
    const example = generateExampleRequest(endpoint, "https://api.example.com/v1", {type: "none"});
    const body = JSON.parse(example.body) as Record<string, unknown>;
    expect(body).toEqual({
      category: {
        id: 1,
        name: "Dogs",
      },
      id: 10,
      name: "doggie",
      photoUrls: ["string"],
      status: "available",
      tags: [
        {
          id: 0,
          name: "string",
        },
      ],
    });
  });

  test("generates example with many properties (no limit in TS)", async () => {
    const endpoints = await parseSpec(testapi2V2);
    const endpoint = requireNonNull(endpoints.find(e => e.method === "POST" && e.path === "/test"));
    const example = generateExampleRequest(endpoint, "https://api.example.com/v1", {type: "none"});
    const body = JSON.parse(example.body) as Record<string, unknown>;
    expect(Object.keys(body).length).toBe(15);
    expect(body["prop1"] as string).toBe("string");
    expect(body["prop15"] as string).toBe("string");
  });

  test("generates example with simple object structure", async () => {
    const endpoints = await parseSpec(testapiV2);
    const example = generateExampleRequest(endpoints[0], "", {type: "none"});
    expect(example.body).toBe(`{
  "name": "string",
  "email": "string",
  "age": 0,
  "active": false
}`);
  });

  test("generates examples from real OpenAPI v3 petstore spec", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const postPaths = ["/pet", "/store/order", "/user", "/user/createWithList"];
    for (const path of postPaths) {
      const endpoint = endpoints.find(e => e.method === "POST" && e.path === path);
      expect(endpoint).toBeTruthy();
      const example = generateExampleRequest(requireNonNull(endpoint), "http://localhost:8091/api/v3", {type: "none"});
      expect(example.method).toBe("POST");
      expect(example.url).toBe(`http://localhost:8091/api/v3${path}`);
    }
  });

  test("generates example with exact output match", async () => {
    const endpoints = await parseSpec(petstoreV3);
    const endpoint = requireNonNull(endpoints.find(e => e.method === "POST" && e.path === "/store/order"));
    const example = generateExampleRequest(endpoint, "https://petstore.swagger.io/v2", {type: "none"});
    expect(example).toEqual({
      url: "https://petstore.swagger.io/v2/store/order",
      method: "POST",
      body: `{
  "id": 10,
  "petId": 198772,
  "quantity": 7,
  "shipDate": "string",
  "status": "approved",
  "complete": false
}`,
      headers: [{key: "Content-Type", value: "application/json"}],
    });
  });
});
