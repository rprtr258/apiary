import {KV, JSONSchema} from "./json.ts";

export type AuthConfig = {
  type: "none",
} | {
  type: "basic",
  username: string,
  password: string,
} | {
  type: "bearer",
  token: string,
} | {
  type: "apikey",
  key: string,
  value: string,
} | {
  type: "oauth",
  token: string,
};

export type AuthType = AuthConfig["type"];

export const HTTPCodes = {
  100: "Continue",
  101: "Switching Protocols",
  102: "Processing",
  103: "Early Hints",

  200: "OK",
  201: "Created",
  202: "Accepted",
  203: "Non-Authoritative Information",
  204: "No Content",
  205: "Reset Content",
  206: "Partial Content",
  207: "Multi-Status",
  208: "Already Reported",
  226: "IM Used",

  300: "Multiple Choices",
  301: "Moved Permanently",
  302: "Found",
  303: "See Other",
  304: "Not Modified",
  305: "Use Proxy",
  307: "Temporary Redirect",
  308: "Permanent Redirect",

  400: "Bad Request",
  401: "Unauthorized",
  402: "Payment Required",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  406: "Not Acceptable",
  407: "Proxy Authentication Required",
  408: "Request Timeout",
  409: "Conflict",
  410: "Gone",
  411: "Length Required",
  412: "Precondition Failed",
  413: "Payload Too Large",
  414: "URI Too Long",
  415: "Unsupported Media Type",
  416: "Range Not Satisfiable",
  417: "Expectation Failed",
  418: "I'm a teapot",
  421: "Misdirected Request",
  422: "Unprocessable Entity",
  423: "Locked",
  424: "Failed Dependency",
  425: "Too Early",
  426: "Upgrade Required",
  428: "Precondition Required",
  429: "Too Many Requests",
  431: "Request Header Fields Too Large",
  451: "Unavailable For Legal Reasons",

  500: "Internal Server Error",
  501: "Not Implemented",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
  505: "HTTP Version Not Supported",
  506: "Variant Also Negotiates",
  507: "Insufficient Storage",
  508: "Loop Detected",
  510: "Not Extended",
  511: "Network Authentication Required",
} as const;

export const Method = {
  GET:     "GET",
  HEAD:    "HEAD",
  POST:    "POST",
  PUT:     "PUT",
  DELETE:  "DELETE",
  CONNECT: "CONNECT",
  OPTIONS: "OPTIONS",
  TRACE:   "TRACE",
  PATCH:   "PATCH",
} as const;
export type Method = keyof typeof Method;

export type HTTPRequest = {
  url: string,
  method: string,
  body: string,
  headers: KV[],
  // Credentials live only in headers. The editor also needs to remember empty fields and custom API key names.
  authMethod?: {type: "basic" | "bearer" | "custom"} | {type: "apikey", key: string},
};

export type HTTPResponse = {
  code: number,
  body: string,
  headers: KV[],
};

export type HTTPSourceSpecSource = "file" | "url";
export type HTTPSourceRequest = {
  serverUrl: string,
  specSource: HTTPSourceSpecSource,
  specData: string,
  auth: AuthConfig,
};

export type ResponseInfo = {
  description: string,
  content?: Record<string, MediaTypeInfo>,
};

export type MediaTypeInfo = {
  schema: JSONSchema,
  example?: unknown,
};

export type RequestBodyInfo = {
  description: string,
  required: boolean,
  content: Record<string, MediaTypeInfo>,
};

export type ParameterInfo = {
  name: string,
  in: string,
  description: string,
  required: boolean,
  schema: JSONSchema,
  example?: unknown,
};

export type EndpointInfo = {
  path: string,
  method: string,
  summary: string,
  // Swagger group of the endpoint: the operation's first OpenAPI tag (what
  // Swagger UI groups by); undefined for untagged endpoints
  group?: string,
  parameters: ParameterInfo[],
  requestBody?: RequestBodyInfo,
  responses: Record<string, ResponseInfo>,
};

// Stable coordinates identifying an endpoint inside a schema (method + path).
export type EndpointKey = {
  method: string,
  path: string,
};
