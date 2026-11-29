import {createClient} from "redis";
import {RedisRequest, RedisResponse} from "@/types.ts";
import {createClientPool} from "./connection_pool.ts";

export const EmptyRequest: RedisRequest = {
  dsn: "localhost:6379",
  query: "KEYS *",
};

const urlOf = (dsn: string): string => dsn.startsWith("redis://") ? dsn : `redis://${dsn}`;

function hexDigitValue(c: string): number | null {
  const code = c.charCodeAt(0);
  if (code >= 48 && code <= 57) return code - 48; // 0-9
  if (code >= 97 && code <= 102) return code - 87; // a-f
  if (code >= 65 && code <= 70) return code - 55; // A-F
  return null;
}

// \xHH needs both digits well-formed; anything else (e.g. \xZZ, \x5) makes
// redis-cli fall back to emitting the escaped char itself (\xZZ -> xZZ).
function hexPairValue(pair: string): number | null {
  const h1 = hexDigitValue(pair.slice(0, 1));
  const h2 = hexDigitValue(pair.slice(1, 2));
  return h1 === null || h2 === null ? null : h1 * 16 + h2;
}

// JS has no \a escape; BEL is spelled \x07.
const ESCAPES: Record<string, string> = {n: "\n", r: "\r", t: "\t", b: "\b", a: "\x07"};

// Decodes a double-quoted section starting at query[start] === '"'; returns
// the content and the index just past the closing quote. Throws when the
// section never closes.
function parseDoubleQuoted(query: string, start: number): {text: string, next: number} {
  let text = "";
  let i = start + 1;
  while (i < query.length) {
    const q = query[i];
    if (q === "\"")
      return {text, next: i + 1};
    if (q !== "\\") {
      text += q;
      i++;
      continue;
    }
    // A backslash must escape one more char; hitting the end here means the
    // quoted section never closes.
    if (i + 1 >= query.length)
      break;
    const esc = query[i + 1];
    if (esc === "x") {
      const hex = hexPairValue(query.slice(i + 2, i + 4));
      if (hex !== null) {
        text += String.fromCharCode(hex);
        i += 4;
        continue;
      }
    }
    // Unknown escapes yield the escaped char itself.
    text += ESCAPES[esc] ?? esc;
    i += 2;
  }
  throw new Error("unbalanced quotes in query");
}

// Mirrors redis-cli's splitArgs: whitespace separates tokens, one token may
// join adjacent bare and quoted segments, double quotes process escapes
// (\n \r \t \b \a \xHH, unknown escape yields the escaped char), single
// quotes are literal.
function splitArgs(query: string): string[] {
  const args: string[] = [];
  let arg = "";
  // Token has begun; without it an empty quoted arg ("") would be dropped.
  let started = false;
  let i = 0;
  while (i < query.length) {
    const c = query[i];
    if (/\s/.test(c)) {
      if (started) {
        args.push(arg);
        arg = "";
        started = false;
      }
      i++;
      continue;
    }
    started = true;
    if (c === "'") {
      const end = query.indexOf("'", i + 1);
      if (end === -1)
        throw new Error("unbalanced quotes in query");
      arg += query.slice(i + 1, end);
      i = end + 1;
      continue;
    }
    if (c === "\"") {
      const quoted = parseDoubleQuoted(query, i);
      arg += quoted.text;
      i = quoted.next;
      continue;
    }
    arg += c;
    i++;
  }
  if (started)
    args.push(arg);
  return args;
}

const pool = createClientPool({
  keyOf: (url: string) => url,
  connect: async url => {
    // reconnectStrategy: false — a lost server must surface as an operation
    // error (which evicts the client) instead of parking commands in the
    // offline queue while the client retries forever in the background.
    const client = createClient({url, socket: {reconnectStrategy: false}});
    client.on("error", () => pool.evict(url, client)); // dropped connection: drop the client, next request reconnects
    await client.connect();
    return client;
  },
  close: async client => client.destroy(),
});

export async function send(request: RedisRequest): Promise<RedisResponse> {
  return await pool.run(urlOf(request.dsn), async client => {
    const args = splitArgs(request.query);
    if (args.length === 0)
      throw new Error("empty query");
    const result = await client.sendCommand(args);
    return {response: JSON.stringify(result)};
  });
}
