// Hand-rolled layout manager: config/serialization types; the manager
// contract (Container/Tab) lives in manager.ts.

import {JSONValue} from "@/types.ts";

export type ItemConfig =
  | {
    type: "component",
    title: string,
    componentType: string,
    componentState?: JSONValue,
    width?: number,
    height?: number,
  }
  | {
    type: "stack",
    content: (ItemConfig & {type: "component"})[],
    activeItemIndex?: number, // TODO: mandatory
    width?: number,
    height?: number,
  }
  | {
    type: "row",
    content: ItemConfig[],
    width?: number,
    height?: number,
  }
  | {
    type: "column",
    content: ItemConfig[],
    width?: number,
    height?: number,
  }
;

export type LayoutConfig = {
  root?: ItemConfig,
};

// componentType of the built-in request tab. The value is persisted in saved
// layouts (localStorage), so renaming it would orphan restored tabs.
export const REQUEST_TAB = "MyComponent";

// componentType of the singleton settings tab; open at most once via
// store.openSettings (gear, command palette, Ctrl+,). Also persisted in saved
// layouts, so the same rename caveat applies.
export const SETTINGS_TAB = "Settings";
