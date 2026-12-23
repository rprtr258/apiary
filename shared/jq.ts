import {raw as jqRaw} from "jq-wasm";

export async function jq(json: string, query: string): Promise<string[]> {
  // Compact JSON keeps each result on one line without losing string types.
  const result = await jqRaw(json, query, ["-c"]);
  // jq can exit successfully after an error on an earlier input document.
  if (result.exitCode !== 0 || /^jq: error \(at /m.test(result.stderr)) {
    throw new Error(`jq error: ${result.stderr}`);
  }

  return result.stdout
    .split("\n")
    .filter(line => line.length > 0);
}
