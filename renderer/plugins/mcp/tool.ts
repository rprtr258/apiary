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

const contentStyle = css({
  overflow: "auto", height: "100%", boxSizing: "border-box", padding: "12px", overflowWrap: "anywhere",
}, {
  " > * + *": {borderTop: "1px solid var(--hair)", marginTop: "12px", paddingTop: "12px"},
  " pre": {whiteSpace: "pre-wrap"},
  " :is(img, audio)": {display: "block", maxWidth: "100%"},
  " [role=alert]": {color: "var(--err)"},
  " small": {display: "block", color: "var(--faint)"},
});

function media(mimeType: string, data: string): HTMLElement {
  if (/^image\/[\w.+-]+$/i.test(mimeType))
    return m("img", {src: `data:${mimeType};base64,${data}`, alt: mimeType});
  if (/^audio\/[\w.+-]+$/i.test(mimeType))
    return m("audio", {src: `data:${mimeType};base64,${data}`, controls: true});
  return m("small", {}, `${mimeType} · See Raw JSON for binary data`);
}

function contentBlock(block: t.MCPToolResult["content"][number]): HTMLElement {
  switch (block.type) {
  case "text":
    return m("pre", {}, block.text);
  case "image":
  case "audio":
    return media(block.mimeType, block.data);
  case "resource_link":
    return m("div", {}, m("strong", {}, block.title ?? block.name), m("small", {}, block.uri), block.description ?? null);
  case "resource":
    const {resource} = block;
    return m("div", {}, m("small", {}, resource.uri), "text" in resource
      ? m("pre", {}, resource.text)
      : media(resource.mimeType ?? "application/octet-stream", resource.blob));
  }
}

export function toolContent(result: t.MCPToolResult): HTMLElement {
  const blocks = result.content.map(contentBlock);
  if (result.structuredContent !== undefined)
    blocks.push(m("div", {}, m("small", {}, "Structured content"), m("pre", {}, JSON.stringify(result.structuredContent, null, 2))));
  if (blocks.length === 0)
    blocks.push(m("small", {}, "No content returned"));
  if (result.isError === true)
    blocks.unshift(m("strong", {role: "alert"}, "Tool error"));
  return m("div", {class: contentStyle}, blocks);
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

  let view: ReturnType<typeof ViewJSON> | undefined;
  unmounts.push(() => view?.unmount());
  const stats = m("div", {class: resultStats});
  const result = m("div", {class: "h100"}, NEmptyResponse());

  function showStatus(status: string, duration?: number): void {
    stats.replaceChildren(m("span", {style: {color: status === "Success" ? "var(--ok)" : "var(--err)"}}, status));
    if (duration !== undefined)
      stats.append(`${duration} ms`);
  }

  function showJSON(parent: HTMLElement, value: unknown): void {
    const json = JSON.stringify(value, null, 2);
    if (view === undefined)
      view = ViewJSON(json);
    else
      view.update(json);
    if (parent.firstChild !== view.el)
      parent.replaceChildren(view.el);
  }

  let generation = 0;
  async function send() {
    const current = ++generation;
    let parsed: t.JSONValue;
    try {
      parsed = args.trim() === "" ? {} : JSON.parse(args) as t.JSONValue;
    } catch (e) {
      showStatus("Invalid JSON");
      showJSON(result, {error: e instanceof Error ? e.message : String(e)});
      return;
    }
    const start = performance.now();
    stats.textContent = "Calling…";
    const response = item.kind === "prompt"
      ? {kind: "prompt" as const, res: await api.mcpCallPrompt(sourceID, item.name, parsed)}
      : {kind: "tool" as const, res: await api.mcpCallTool(sourceID, item.name, parsed)};
    if (current !== generation)
      return;
    const duration = Math.round(performance.now() - start);
    const {kind, res} = response;
    if (res.kind === "err") {
      showStatus("Error", duration);
      showJSON(result, {error: res.value});
      return;
    }
    if (kind === "prompt") {
      showStatus("Success", duration);
      showJSON(result, res.value);
      return;
    }
    showStatus(res.value.isError === true ? "Error" : "Success", duration);
    const raw = m("div", {class: "h100"});
    result.replaceChildren(NTabs({tabs: [
      {name: "Content", elem: toolContent(res.value)},
      {name: "Raw JSON", elem: raw, onSelect: () => {
        if (!raw.hasChildNodes())
          showJSON(raw, res.value);
      }},
    ]}));
  }

  const prompt = item.kind === "prompt";
  const sendButton = NButton({
    primary: true,
    on: {click: send},
  }, prompt ? "Get prompt" : "Call tool");

  const request = NTabs({trailing: stats, tabs: [
    {name: "Arguments", elem: NCopyable(editor, () => args)},
    {name: "Schema", elem: mcpText(JSON.stringify(schema, null, 2), true)},
    ...(item.description === "" ? [] : [{name: "Description", elem: mcpText(item.description)}]),
  ]});
  const split = NSplit(request, result, {direction: "horizontal", sizes: ["45fr", "55fr"]});
  unmounts.push(() => split.unmount());
  el.replaceChildren(mcpFrame(sourceID, prompt ? "prompts/get" : "tools/call", item.name, sendButton.el, split.element));

  container.on.destroy = () => {
    generation++;
    for (const unmount of unmounts) {
      unmount();
    }
  };
}
