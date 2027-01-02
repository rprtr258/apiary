import * as t from "@/types.ts";
import {glyph} from "../../components/icons.ts";
import {Plugin} from "../types.ts";
import ToolViewer from "./tool.ts";
import RequestMCP from "./viewer.ts";
import ResourceViewer, {componentType as resourceComponentType, StateMCPResource} from "./resource.ts";
import {StateMCPItem, componentType, root} from "./item.ts";

export const mcpPlugin: Plugin = {
  kind: t.Kind.MCP,
  frame: args => RequestMCP(args.el, {update: args.on.update}),
  viewers: {
    [componentType]: (container, state) => {
      const item = state as StateMCPItem;
      container.on.tab = tab => tab.element.prepend(glyph(item.itemKey.startsWith("Prompts/") ? "terminal" : "wrench", 14));
      return ToolViewer(container, item);
    },
    [resourceComponentType]: (container, state) => {
      const item = state as StateMCPResource;
      container.on.tab = tab => tab.element.prepend(glyph("file", 14));
      return ResourceViewer(container, item);
    },
  },
  root,
};
