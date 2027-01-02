import {CompletionContext, CompletionResult, CompletionSource} from "@codemirror/autocomplete";
import {ensureSyntaxTree, syntaxTree} from "@codemirror/language";
import {EditorState} from "@codemirror/state";
import {SyntaxNode} from "@lezer/common";
import * as t from "@/types.ts";
import {none, Option, some} from "@/option.ts";
import {generateExampleFromSchema} from "@/example.ts";
import {api} from "../../api.ts";
import {m} from "../../lib/utils.ts";
import EditorJSON from "../../components/EditorJSON.ts";
import ViewJSON, {NEmptyResponse} from "../../components/ViewJSON.ts";
import NButton from "../../components/button.ts";
import {NTabs, NSplit} from "../../components/layout.ts";
import {Container} from "../../layout/manager.ts";
import {css} from "../../lib/styles.ts";
import {NCopyable} from "../../components/copy.ts";
import {mcpFrame, mcpText} from "./frame.ts";
import {StateMCPItem} from "./item.ts";

// Prompt arguments as a synthetic JSON schema so the editor gets the same
// hints and example generation as tool input schemas
function promptSchema(prompt: t.MCPPrompt): t.JSONSchema {
  return {
    type: "object",
    properties: Object.fromEntries(prompt.arguments.map(arg => [arg.name, {type: "string"}])),
  };
}

// Completion/complete candidates for the object under the caret
function stringArgs(state: EditorState, object: SyntaxNode, except: string): Record<string, string> {
  const args: Record<string, string> = {};
  for (let prop = object.firstChild; prop !== null; prop = prop.nextSibling) {
    const key = prop.firstChild;
    const value = prop.lastChild;
    if (prop.name !== "Property" || key === null || key.name !== "PropertyName" || value === null || value.name !== "String")
      continue;
    try {
      const name = JSON.parse(state.doc.sliceString(key.from, key.to)) as string;
      if (name !== except)
        args[name] = JSON.parse(state.doc.sliceString(value.from, value.to)) as string;
    } catch {
      // Strings mid-edit may be invalid JSON; skip them in the context
    }
  }
  return args;
}

// Argument under the caret of an args JSON document: the string value the
// caret sits in, its property name, the other arguments' string values, and
// the content range of the value string
export function promptArgAt(state: EditorState, pos: number): Option<{
  name: string,
  value: string,
  args: Record<string, string>,
  from: number,
  to: number,
}> {
  // ensureSyntaxTree: the initial parse has a 20ms wall-clock budget and may
  // be cut short under load (descheduling/GC pause), leaving a partial tree.
  // A caret-bounded ensure would accept that tree (isDone(caret) is already
  // true) while properties after the caret are missing from it, so
  // stringArgs would drop sibling arguments (flaky args={} in CI). Request
  // the whole document instead so the parse is resumed to completion.
  const tree = ensureSyntaxTree(state, state.doc.length) ?? syntaxTree(state);
  const node = tree.resolveInner(pos, -1);
  // The caret must sit inside a string value whose key names the argument
  if (node.name !== "String" || node.parent?.name !== "Property")
    return none;
  const key = node.parent.firstChild;
  const object = node.parent.parent;
  if (key === null || key.name !== "PropertyName" || object === null)
    return none;
  const from = node.from + 1; // skip the opening quote
  if (pos < from || pos > node.to - 1)
    return none;
  try {
    const name = JSON.parse(state.doc.sliceString(key.from, key.to)) as string;
    return some({
      name,
      value: state.doc.sliceString(from, pos),
      args: stringArgs(state, object, name),
      from,
      to: node.to - 1,
    });
  } catch {
    return none; // key is mid-edit, not a valid string yet
  }
}

// Real MCP completion for prompt arguments: while the caret sits inside a
// prompt argument's string value, ask the server for suggestions with the
// partial value and the other arguments as context
function promptCompletions(sourceID: string, prompt: t.MCPPrompt): CompletionSource {
  // Each query spins up a fresh server connection (per-op reconnect); sleep
  // off the typing so continuous input does not spawn a process per keystroke
  return async (context: CompletionContext): Promise<CompletionResult | null> => {
    const argOpt = promptArgAt(context.state, context.pos);
    if (argOpt.isNone())
      return null;

    const arg = argOpt.value;
    await new Promise(resolve => setTimeout(resolve, 300));
    if (context.aborted)
      return null;
    const res = await api.mcpComplete(sourceID, {
      ref: {type: "ref/prompt", name: prompt.name},
      argument: {name: arg.name, value: arg.value},
      context: {arguments: arg.args},
    });
    if (res.kind === "err")
      return null;
    return {
      from: arg.from,
      to: arg.to,
      options: res.value.completion.values.map(value => ({label: value})),
    };
  };
}

const resultStats = css("display: flex; align-items: center; gap: 8px; padding-inline: 10px; white-space: nowrap; color: var(--faint); font-size: 12px;");

export default function ToolViewer(
  container: Container,
  {sourceID, item}: StateMCPItem,
): void {
  const el: HTMLElement = container.element;
  const unmounts: (() => void)[] = [];

  const schema = item.kind === "prompt" ? promptSchema(item) : item.inputSchema;
  let args = JSON.stringify(generateExampleFromSchema(schema), null, 2);

  const {el: editor, destroy} = EditorJSON({
    value: args,
    schema,
    completions: item.kind === "prompt" ? [promptCompletions(sourceID, item)] : undefined,
    on: {update: (value: string) => {args = value;}},
    style: {height: "100%"},
  });
  unmounts.push(destroy);

  const view = ViewJSON("");
  unmounts.push(() => view.unmount());
  const stats = m("div", {class: resultStats});
  const result = m("div", {class: "h100"}, NEmptyResponse());
  const resultTabs = NTabs({tabs: [{name: "Result", elem: result}], trailing: stats});

  function display(value: unknown, status: string, duration?: number): void {
    stats.replaceChildren(m("span", {style: {color: status === "Success" ? "var(--ok)" : "var(--err)"}}, status));
    if (duration !== undefined)
      stats.append(`${duration} ms`);
    if (result.firstChild !== view.el)
      result.replaceChildren(view.el);
    view.update(JSON.stringify(value, null, 2));
  }

  let generation = 0;
  async function send() {
    const current = ++generation;
    let parsed: t.JSONValue;
    try {
      parsed = args.trim() === "" ? null : JSON.parse(args) as t.JSONValue;
    } catch (e) {
      display({error: e instanceof Error ? e.message : String(e)}, "Invalid JSON");
      return;
    }
    const start = performance.now();
    stats.textContent = "Calling…";
    const res = item.kind === "prompt"
      ? await api.mcpCallPrompt(sourceID, item.name, parsed)
      : await api.mcpCallTool(sourceID, item.name, parsed);
    if (current !== generation)
      return;
    const duration = Math.round(performance.now() - start);
    if (res.kind === "err")
      display({error: String(res.value)}, "Error", duration);
    else if (item.kind === "tool" && typeof res.value === "object" && res.value !== null && "isError" in res.value && res.value.isError === true)
      display(res.value, "Error", duration);
    else
      display(res.value, "Success", duration);
  }

  const prompt = item.kind === "prompt";
  const sendButton = NButton({
    primary: true,
    on: {click: send},
  }, prompt ? "Get prompt" : "Call tool");

  const request = NTabs({tabs: [
    {name: "Arguments", elem: NCopyable(editor, () => args)},
    {name: "Schema", elem: mcpText(JSON.stringify(schema, null, 2), true)},
    ...(item.description === "" ? [] : [{name: "Description", elem: mcpText(item.description)}]),
  ]});
  const split = NSplit(request, resultTabs, {direction: "vertical", sizes: ["45fr", "55fr"]});
  unmounts.push(() => split.unmount());
  el.replaceChildren(mcpFrame(sourceID, prompt ? "prompts/get" : "tools/call", item.name, sendButton.el, split.element));

  container.on.destroy = () => {
    generation++;
    for (const unmount of unmounts) {
      unmount();
    }
  };
}
