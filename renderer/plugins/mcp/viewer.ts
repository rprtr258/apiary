import * as t from "@/types.ts";
import {sourceField, sourceForm, sourceStatus} from "../../components/SourceForm.ts";
import ParamsList from "../../components/ParamsList.ts";
import {NSelect} from "../../components/input_select.ts";
import {NInput} from "../../components/input.ts";
import {api} from "../../api.ts";
import {invalidateMCP, seedMCP} from "./item.ts";
import {useRequest} from "../../hooks/useRequest.ts";
import {m} from "../../lib/utils.ts";
import {sourceViewer} from "../frames.ts";

type Request = t.MCPRequest;

const transports: t.MCPTransport[] = ["stdio", "http", "sse"];
const transportLabel = (transport: t.MCPTransport) => transport === "stdio" ? "stdio" : transport.toUpperCase();
const transportOptions = transports.map(transport => ({label: transportLabel(transport), value: transport}));

export default sourceViewer<Request>(({el, request, requestID, update}) => {
  const status = sourceStatus(updateConnectionStatus);

  // Check connection by listing tools and prompts; status is set from the
  // result. The same result refreshes the sidebar cache so it stays in
  // sync with the current server params.
  async function updateConnectionStatus(): Promise<void> {
    const finish = status.begin();
    const res = await api.mcpListItems(requestID);
    const count = (n: number, label: string) => `${n} ${label}${n === 1 ? "" : "s"}`;
    finish(res.map_or_else(
      items => ["✓ Connected", count(items.tools.length, "tool"), count(items.prompts.length, "prompt"), count(items.resources.length, "resource")].join("   ·   "),
      err => `Connection failed: ${err}`,
    ), res.kind === "ok", () => seedMCP(requestID, res));
  };

  const requestHook = useRequest<Request>({initialRequest: request, on: {update: async newRequest => {
    await update(newRequest);
    invalidateMCP(requestID);
    await updateConnectionStatus().catch(() => {});
  }}});
  async function update_request(patch: Partial<Request>): Promise<void> {
    try {
      return await requestHook.update(patch);
    } catch {
      renderFields();
      transportSelect.set(requestHook.requestSignal.value.transport);
    }
  }

  const transportSelect = NSelect<t.MCPTransport>({
    label: transportLabel(request.transport),
    options: transportOptions,
    on: {update: transport => {
      update_request((() => {
        switch (transport) {
        case "stdio":
          return {transport: "stdio", command: "", args: [], env: []};
        case "http":
        case "sse":
          return requestHook.requestSignal.value.transport === "stdio" ? {
            transport,
            url: "",
            headers: [],
          } : {
            transport,
            url: requestHook.requestSignal.value.url,
            headers: requestHook.requestSignal.value.headers,
          };
        }
      })());
      renderFields();
    }},
  });

  const fieldsContainer = m("div", {style: {display: "contents"}});

  function renderFields(): void {
    fieldsContainer.replaceChildren(...(() => {
      switch (requestHook.requestSignal.value.transport) {
      case "stdio": {
        const commandInput = NInput({
          placeholder: "bunx",
          value: requestHook.requestSignal.value.command,
          on: {update: (v: string) => update_request({command: v})},
        }).el;
        const argsInput = NInput({
          placeholder: "-y @modelcontextprotocol/server-filesystem /tmp",
          value: requestHook.requestSignal.value.args.join(" "),
          on: {update: (v: string) => update_request({args: v.split(" ").map(a => a.trim()).filter(a => a !== "")})},
        }).el;
        const envList = ParamsList({
          keyLabel: "Name",
          value: requestHook.requestSignal.value.env,
          on: {update: (value: t.KV[]) => update_request({env: value})},
        });
        return [
          sourceField("Command", commandInput),
          sourceField("Args", argsInput),
          sourceField("Env", envList),
        ];
      }
      case "http":
      case "sse": {
        const urlInput = NInput({
          placeholder: "https://example.com/mcp",
          value: requestHook.requestSignal.value.url,
          on: {update: (v: string) => update_request({url: v})},
        }).el;
        const headersList = ParamsList({
          value: requestHook.requestSignal.value.headers,
          on: {update: (value: t.KV[]) => update_request({headers: value})},
        });
        return [
          sourceField("URL", urlInput),
          sourceField("Headers", headersList),
        ];
      }
      }
    })());
  }

  renderFields();

  el.replaceChildren(sourceForm(
    sourceField("Transport", transportSelect.el),
    fieldsContainer,
    status.el,
  ));
  updateConnectionStatus();
});
