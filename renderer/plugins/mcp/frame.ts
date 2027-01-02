import {pathToName} from "@/types.ts";
import {m} from "../../lib/utils.ts";
import {css} from "../../lib/styles.ts";
import {NCopyable} from "../../components/copy.ts";
import {NInputGroup} from "../../components/input.ts";
import {store} from "../../store.ts";

const mcpView = css("display: flex; flex-direction: column; min-width: 0;");
const sourceName = css("padding-inline: 12px; display: flex; align-items: center; border-right: 1px solid var(--hair); white-space: nowrap; overflow: clip;");
const method = css("display: flex; align-items: center; gap: 12px; padding-inline: 12px; font: 13px var(--mono); background: var(--bg);", {
  " > span": "min-width: 0; white-space: nowrap; overflow: clip; text-overflow: ellipsis;",
  " > span:first-child": "color: var(--type); flex-shrink: 0; max-width: 58%;",
  " > span:first-child::after": "content: '›'; padding-left: 12px; color: var(--faint);",
});
const textContent = css("box-sizing: border-box; padding: 12px; white-space: pre-wrap; overflow-wrap: anywhere; overflow: auto;");

export function mcpText(text: string, code = false): HTMLElement {
  return NCopyable(m(code ? "pre" : "div", {class: ["h100", textContent]}, text), () => text);
}

export function mcpFrame(sourceID: string, operation: string, name: string, action: HTMLElement, body: HTMLElement): HTMLElement {
  const path = sourceID in store.requests ? store.requests[sourceID].path : sourceID;
  const header = NInputGroup(
    {style: {display: "grid", gridTemplateColumns: "fit-content(28%) minmax(0, 1fr) auto"}},
    m("span", {class: sourceName, title: path}, pathToName(path)),
    m("div", {class: method}, m("span", {}, operation), m("span", {title: name}, name)),
    action,
  );
  return m("div", {class: ["h100", mcpView]}, header, body);
}
