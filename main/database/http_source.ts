import {dereference} from "@apidevtools/swagger-parser";
import {OpenAPI, OpenAPIV2, OpenAPIV3, OpenAPIV3_1} from "openapi-types";
import {generateExampleFromSchema, generateExampleValue} from "@/example.ts";
import {HTTPSourceRequest, HTTPRequest, EndpointInfo, ParameterInfo, MediaTypeInfo, RequestBodyInfo, ResponseInfo, AuthConfig, KV, JSONSchema} from "@/types.ts";

type PathItemObject    = OpenAPIV2.PathItemObject     |   OpenAPIV3.PathItemObject    | OpenAPIV3_1.PathItemObject;
type OperationObject   = OpenAPIV2.OperationObject    |   OpenAPIV3.OperationObject   | OpenAPIV3_1.OperationObject;
type ParameterObject   = OpenAPIV2.ParameterObject    |   OpenAPIV3.ParameterObject/* | OpenAPIV3_1.ParameterObject*/;
// type SchemaObject      = OpenAPIV2.SchemaObject       |   OpenAPIV3.SchemaObject      | OpenAPIV3_1.SchemaObject;
type RequestBodyObject = /*OpenAPIV2.RequestBodyObject|*/ OpenAPIV3.RequestBodyObject | OpenAPIV3_1.RequestBodyObject;
type MediaTypeObject   = /*OpenAPIV2.MediaTypeObject  |*/ OpenAPIV3.MediaTypeObject   | OpenAPIV3_1.MediaTypeObject;
type ResponsesObject   = /*OpenAPIV2.ResponsesObject  |*/ OpenAPIV3.ResponsesObject   | OpenAPIV3_1.ResponsesObject;
type ReferenceObject   =   OpenAPIV2.ReferenceObject  |   OpenAPIV3.ReferenceObject   | OpenAPIV3_1.ReferenceObject;

export const EmptyRequest: HTTPSourceRequest = {serverUrl: "", specSource: "url", specData: "", auth: {type: "none"}};

export async function fetchSpec(sourceRequest: HTTPSourceRequest): Promise<OpenAPI.Document> {
  switch (sourceRequest.specSource) {
  case "url":
    const url = sourceRequest.specData;
    if (url === "")
      throw new Error("spec URL is not set");
    const resp = await fetch(url);
    if (!resp.ok)
      throw new Error(`failed to fetch spec: ${resp.status}`);
    return JSON.parse(await resp.text()) as OpenAPI.Document;
  case "file":
    // spec is inline in specData
    return JSON.parse(sourceRequest.specData) as OpenAPI.Document;
  }
}

export async function parseSpec(specData: OpenAPI.Document): Promise<EndpointInfo[]> {
  const spec = await dereference(specData);
  const endpoints: EndpointInfo[] = [];

  if (spec.paths === undefined)
    return endpoints;

  for (const [path, pathItem] of Object.entries(spec.paths)) {
    const item = pathItem as PathItemObject | undefined;
    if (item === undefined)
      continue;

    const methods = ["get", "post", "put", "delete", "patch", "head", "options"] as const;
    for (const method of methods) {
      const operation = item[method] as OperationObject | undefined;
      if (operation === undefined)
        continue;

      const op = operation as OpenAPIV3.OperationObject | OpenAPIV3_1.OperationObject;

      const parameters = extractParameters(operation);

      endpoints.push({
        path,
        method: method.toUpperCase(),
        summary: operation.summary ?? operation.description ?? "",
        group: op.tags?.[0],
        parameters: parameters.filter(p => p.in !== "body"),
        requestBody: extractRequestBody(op.requestBody) ?? ("swagger" in spec ?
            extractSwaggerBody(parameters, (operation as OpenAPIV2.OperationObject).consumes ?? spec.consumes) :
          undefined),
        responses: extractResponses(op.responses),
      });
    }
  }

  return endpoints;
}

export function generateExampleRequest(
  endpoint: EndpointInfo,
  serverURL: string,
  auth: AuthConfig,
): HTTPRequest {
  const headers: KV[] = [];
  switch (auth.type) {
  case "none":
    break;
  case "basic":
    const {username = "", password = ""} = auth;
    const authHeader = `Basic ${btoa(`${username}:${password}`)}`;
    headers.push({key: "Authorization", value: authHeader});
    break;
  case "bearer":
  case "oauth":
    const {token = ""} = auth;
    if (token !== "")
      headers.push({key: "Authorization", value: `Bearer ${token}`});
    break;
  case "apikey":
    const {key = "", value = ""} = auth;
    if (key !== "")
      headers.push({key, value});
    break;
  }

  const authKey = headers[0]?.key.toLowerCase();
  for (const param of endpoint.parameters) {
    if (param.in === "header" && param.name.toLowerCase() !== authKey) {
      headers.push({key: param.name, value: JSON.stringify(generateExampleValue(param.schema))});
    }
  }
  headers.push({key: "Content-Type", value: "application/json"});

  let body = "";
  if (endpoint.requestBody !== undefined && "application/json" in endpoint.requestBody.content) {
    const mediaType = endpoint.requestBody.content["application/json"];
    body = JSON.stringify(generateExampleFromSchema(mediaType.schema), null, 2);
  }

  // Build URL with path params replaced
  let url = serverURL + endpoint.path;
  for (const param of endpoint.parameters) {
    if (param.in === "path") {
      url = url.replace(`{${param.name}}`, JSON.stringify(generateExampleValue(param.schema)));
    }
  }

  const queryParams = endpoint.parameters.filter(p => p.in === "query");
  if (queryParams.length > 0) {
    const qs = queryParams
      .map(p => `${encodeURIComponent(p.name)}=${encodeURIComponent(JSON.stringify(generateExampleValue(p.schema)))}`)
      .join("&");
    url += `?${qs}`;
  }

  return {url, method: endpoint.method, body, headers};
}

function extractParameters(operation: OperationObject): ParameterInfo[] {
  return (operation.parameters as ParameterObject[] | undefined ?? []).map(p => ({
    name: p.name,
    in: p.in,
    description: p.description ?? "",
    required: p.required ?? false,
    schema: (p.schema ?? {}) as JSONSchema,
    example: undefined,
  }));
}

function extractSwaggerBody(parameters: ParameterInfo[], consumes: string[] | undefined): RequestBodyInfo | undefined {
  const body = parameters.find(p => p.in === "body");
  if (body === undefined)
    return undefined;

  const types = consumes !== undefined && consumes.length > 0 ? consumes : ["application/json"];
  return {
    description: body.description,
    required: body.required,
    content: Object.fromEntries(types.map(type => [type, {schema: body.schema, example: undefined}])),
  };
}

function extractRequestBody(requestBody: RequestBodyObject | ReferenceObject | undefined): RequestBodyInfo | undefined {
  if (requestBody === undefined)
    return undefined;

  const body = "content" in requestBody ? requestBody : undefined;
  const content: Record<string, MediaTypeInfo> = {};
  if (body?.content !== undefined) {
    for (const [mediaType, mediaTypeObj] of Object.entries(body.content)) {
      content[mediaType] = {
        schema: (mediaTypeObj as MediaTypeObject).schema as JSONSchema,
        example: undefined,
      };
    }
  }
  return {
    description: body?.description ?? "",
    required: body?.required ?? false,
    content,
  };
}

function extractResponses(responses: ResponsesObject | undefined): Record<string, ResponseInfo> {
  if (responses === undefined)
    return {};
  const result: Record<string, ResponseInfo> = {};
  for (const [code, response] of Object.entries(responses)) {
    const respObj = response as {description?: string, content?: Record<string, MediaTypeObject>};
    const content: Record<string, MediaTypeInfo> = {};
    if (respObj.content !== undefined) {
      for (const [mediaType, mediaTypeObj] of Object.entries(respObj.content)) {
        content[mediaType] = {
          schema: mediaTypeObj.schema as JSONSchema,
          example: undefined,
        };
      }
    }
    result[code] = {
      description: respObj.description ?? "",
      content: Object.keys(content).length > 0 ? content : undefined,
    };
  }
  return result;
}

