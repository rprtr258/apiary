import {m, setDisplay, Signal} from "../lib/utils.ts";
import {NEmpty} from "../components/dataview.ts";
import * as t from "@/types.ts";

// Error banner shown by viewer frames when a request fails to load or
// perform: hidden until a viewer writes a message into it.
export const errorBanner = (): HTMLElement =>
  m("div", {
    style: {
      display: "none",
      background: "color-mix(in srgb, var(--err) 15%, transparent)",
      color: "var(--err)",
      borderLeft: "3px solid var(--err)",
      padding: "0.5em 0.75em",
      fontSize: "0.875em",
      fontWeight: "500",
      marginBottom: "0.5em",
    },
  });

// Standard request-pane layout: a column of the input group over the editor/
// response split, where show_request (the tab eye) toggles the editor side.
// Replaces the pane's children and registers the toggle teardown.
export function columnFrame(args: {
  el: HTMLElement,
  inputGroup: HTMLElement,
  split: {element: HTMLElement, leftVisible: boolean},
  show_request: Signal<boolean>,
  unmounts: (() => void)[],
}): void {
  const el_container = m("div", {
    class: "h100",
    style: {
      display: "flex",
      flexDirection: "column",
    },
  }, args.inputGroup, args.split.element);
  args.unmounts.push(args.show_request.sub(function*() {
    while (true) {
      const show_request = yield;
      args.split.leftVisible = show_request;
      setDisplay(args.inputGroup, show_request);
    }
  }()));
  args.el.replaceChildren(el_container);
}

// Shared scaffold for performable-kind viewer frames that render from the
// record plus a re-perform (diff, md): a "Loading request..." placeholder,
// the unmount list and the standard teardown. mount() builds the frame and
// returns the hooks the registry drives.
export function requestViewer(
  mount: (args: {
    el: HTMLElement,
    show_request: Signal<boolean>,
    update: (patch: Partial<t.Request>) => Promise<void>,
    unmounts: (() => void)[],
  }) => {
    loaded(r: t.Request): void,
    push_history_entry(he: t.HistoryEntry): void,
  },
): (el: HTMLElement, show_request: Signal<boolean>, on: {
  update: (patch: Partial<t.Request>) => Promise<void>,
  send: () => Promise<void>,
}) => {
  loaded(r: t.Request): void,
  push_history_entry(he: t.HistoryEntry): void,
  unmount(): void,
} {
  return (el, show_request, on) => {
    el.append(NEmpty({description: "Loading request..."}));
    const unmounts: (() => void)[] = [];
    const inner = mount({el, show_request, update: on.update, unmounts});
    return {
      loaded: r => inner.loaded(r),
      push_history_entry: he => inner.push_history_entry(he),
      unmount() {
        for (const unmount of unmounts) {
          unmount();
        }
      },
    };
  };
}

// Shared scaffold for source-kind viewer frames (mcp, sql_source): a
// "Loading source..." placeholder until the record arrives, then mount()
// builds the UI and registers disposables; unmount runs them. Source frames
// have no history entry and no send side.
export function sourceViewer<Req>(
  mount: (args: {
    el: HTMLElement,
    request: Req,
    requestID: t.RequestID,
    update: (patch: Partial<Req>) => Promise<void>,
    unmounts: (() => void)[],
  }) => void,
): (el: HTMLElement, on: {update: (patch: Partial<Req>) => Promise<void>}) => {
  loaded: (r: t.Request) => void,
  unmount(): void,
} {
  return (el, on) => {
    el.replaceChildren(NEmpty({description: "Loading source..."}));
    const unmounts: (() => void)[] = [];
    return {
      loaded: (r: t.Request): void => {
        // Each viewer asserts its own record shape here (the per-viewer
        // `r as Request` casts this helper replaces needed the same bridge).
        mount({el, request: r as unknown as Req, requestID: r.id, update: on.update, unmounts});
      },
      unmount() {
        for (const unmount of unmounts) {
          unmount();
        }
      },
    };
  };
}
