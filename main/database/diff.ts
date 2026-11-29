import {diffLines} from "diff";
import {DiffRequest, DiffResponse} from "@/types.ts";
import {JSONValue} from "@/types.ts";

type Stats = {
  added: number,
  removed: number,
  changed: number,
};

export const EmptyRequest: DiffRequest = {left: "", right: ""};

export function detectType(s: string): "json" | "text" {
  try { JSON.parse(s); return "json"; }
  catch { return "text"; }
}

export function send(request: DiffRequest): DiffResponse {
  const leftType = detectType(request.left);
  const rightType = detectType(request.right);

  const stats: Stats = {added: 0, removed: 0, changed: 0};
  const diffs: string[] = [...(() => {
    if (leftType === "text" || rightType === "text") {
      const edits = [...diffText(
        request.left,
        request.right,
      )];
      for (const [kind] of edits) {
        switch (kind) {
        case "+": stats.added++; break;
        case "-": stats.removed++; break;
        case "~": stats.changed++; break;
        }
      }
      return edits.flatMap(([kind, line, to]) =>
        kind === "" ? [line] :
        kind === "~" ? [
          line === "" ? "-" : "- " + line,
          to === "" ? "+" : "+ " + to,
        ] :
        [kind + " " + line]);
    } else {
      return diffValues(
        JSON.parse(request.left) as JSONValue,
        JSON.parse(request.right) as JSONValue,
        "", 0, stats,
      );
    }
  })()];

  const statsStr = [
    `${stats.added} additions`,
    `${stats.removed} removals`,
    `${stats.changed} changes`,
  ].join(", ");

  return {
    diff: (stats.added > 0 || stats.removed > 0 || stats.changed > 0) ? diffs.join("\n") : "No differences",
    stats: statsStr,
    leftType,
    rightType,
  };
}

// diffLines chunk values terminate every line with "\n"; the split remainder
// after the last terminator is a splitting artifact, not a rendered blank line.
function chunkLines(value: string): string[] {
  const lines = value.split("\n");
  if (lines[lines.length - 1] === "") {
    lines.pop();
  }
  return lines;
}

type Edit = [
  kind: "" | "-" | "+",
  line: string,
] | [
  kind: "~",
  line: string,
  to: string,
];

function* diffText(
  left: string,
  right: string,
): Generator<Edit> {
  const changes = diffLines(left, right);
  // jsdiff emits each hunk's removals before its additions, so a removed
  // chunk directly followed by an added one is an edit.
  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    const lines = chunkLines(change.value);
    if (change.added) {
      yield* lines.map((line): Edit => (["+", line]));
      continue;
    }
    if (!change.removed) {
      yield* lines.map((line): Edit => (["", line]));
      continue;
    }
    const next = i + 1 < changes.length ? changes[i + 1] : undefined;
    if (next === undefined || !next.added) {
      yield* lines.map((line): Edit => (["-", line]));
      continue;
    }
    yield* renderPairedEdit(lines, chunkLines(next.value));
    i++;
  }

  // jsdiff folds the EOF newline into the last line token, so a trailing-
  // newline disagreement shows up as a phantom edit of the (identical) last
  // line and cancels out of the pairing above; without this marker the texts
  // would render as "No differences". An empty side has no lines and thus no
  // EOF newline to disagree about.
  const leftNoNl = left !== "" && !left.endsWith("\n");
  const rightNoNl = right !== "" && !right.endsWith("\n");
  if (leftNoNl !== rightNoNl) {
    yield leftNoNl ? ["~", "", "<NL>"] : ["~", "<NL>", ""];
  }
}

// jsdiff tokenizes a missing EOF newline as a token change, so an edit hunk
// can contain identical lines; only differing line pairs count as changes,
// identical ones render unchanged.
function* renderPairedEdit(removed: string[], added: string[]): Generator<Edit> {
  const paired = Math.min(removed.length, added.length);
  for (let j = 0; j < paired; j++) {
    if (removed[j] === added[j]) {
      yield ["", removed[j]];
    } else {
      yield ["~", removed[j], added[j]];
    }
  }
  for (const line of removed.slice(paired)) {
    yield ["-", line];
  }
  for (const line of added.slice(paired)) {
    yield ["+", line];
  }
}

function* diffValues(
  left: JSONValue,
  right: JSONValue,
  path: string,
  indent: number,
  stats: Stats,
): Generator<string> {
  const indentt = "  ".repeat(indent);
  if (left === right) {
    yield indentt + `"${path}": ${JSON.stringify(left)},`;
    return;
  }
  const mismatch =
    typeof left !== typeof right ||
    Array.isArray(left) !== Array.isArray(right) ||
    left === null || right === null;
  if (mismatch || typeof left !== "object") {
    yield indentt + `~ "${path}": ${JSON.stringify(left)} → ${JSON.stringify(right)},`;
    stats.changed++;
    return;
  }
  yield* Array.isArray(left)
    ? renderArrayDiff(left, right as JSONValue[], path, indent, stats)
    : renderObjectDiff(left, right as Record<string, JSONValue>, path, indent, stats);
}

function* renderArrayDiff(
  left: JSONValue[],
  right: JSONValue[],
  path: string,
  indent: number,
  stats: Stats,
): Generator<string> {
  const indentt = "  ".repeat(indent);
  const maxLen = Math.max(left.length, right.length);
  yield indentt + (path === "" ? "" : `"${path}": `) + "[";
  for (let i = 0; i < maxLen; i++) {
    if (i >= left.length) {
      yield indentt + `  + ${i}: ${JSON.stringify(right[i])},`;
      stats.added++;
    } else if (i >= right.length) {
      yield indentt + `  - ${i}: ${JSON.stringify(left[i])},`;
      stats.removed++;
    } else {
      yield* diffValues(left[i], right[i], `${i}`, indent + 1, stats);
    }
  }
  yield indentt + "]";
}

function* renderObjectDiff(
  left: Record<string, JSONValue>,
  right: Record<string, JSONValue>,
  path: string,
  indent: number,
  stats: Stats,
): Generator<string> {
  const indentt = "  ".repeat(indent);
  const allKeys = new Set([...Object.keys(left), ...Object.keys(right)]);
  yield indentt + (path === "" ? "" : `"${path}": `) + "{";
  for (const key of allKeys) {
    if (!(key in left)) {
      yield indentt + `+ "${key}": ${JSON.stringify(right[key])},`;
      stats.added++;
    } else if (!(key in right)) {
      yield indentt + `- "${key}": ${JSON.stringify(left[key])},`;
      stats.removed++;
    } else {
      yield* diffValues(left[key], right[key], key, indent + 1, stats);
    }
  }
  yield indentt + "}";
}
