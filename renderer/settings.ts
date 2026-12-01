import * as t from "@/types.ts";
import {none, Option, some} from "@/option.ts";
import {api} from "./api.ts";
import notification from "./lib/notification.ts";
import {m, signal} from "./lib/utils.ts";
import {css} from "./lib/styles.ts";
import {NSelect} from "./components/input_select.ts";

// none until the first Settings.Get resolves (or if it failed)
export const settings = signal<Option<t.Settings>>(none);

export async function loadSettings(): Promise<void> {
  const res = await api.settingsGet();
  if (res.kind === "err") {
    notification("error", "Failed to load settings", {error: res.value});
    return;
  }
  settings.value = some(res.value);
}

export async function updateSettings(patch: Partial<t.Settings>): Promise<void> {
  const current = settings.value;
  if (current.isNone())
    return;
  const res = await api.settingsSet({...current.value, ...patch});
  if (res.kind === "err") {
    notification("error", "Failed to save settings", {error: res.value});
    return;
  }
  settings.value = some(res.value);
}

const view = css(`
  height: 100%;
  box-sizing: border-box;
  padding: 24px;
  overflow-y: auto;
`);
const section = css(`
  max-width: 480px;
  margin-bottom: 28px;
`);
const sectionTitle = css(`
  margin: 0 0 4px;
  font-size: 13px;
  font-weight: 600;
  color: var(--faint);
  text-transform: uppercase;
  letter-spacing: 0.5px;
`);
const row = css(`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 0;
`);
const description = css(`
  margin: 4px 0 0;
  font-size: 12px;
  color: var(--faint);
`);

const timeoutOptions: {label: string, value: number}[] = [
  {label: "No timeout", value: 0},
  {label: "5 seconds", value: 5},
  {label: "10 seconds", value: 10},
  {label: "30 seconds", value: 30},
  {label: "1 minute", value: 60},
  {label: "5 minutes", value: 300},
];

function render(s: Option<t.Settings>, el: HTMLElement): void {
  if (s.isNone()) {
    el.replaceChildren(m("div", {class: view}, "Loading..."));
    return;
  }

  const {httpTimeoutSec} = s.value;
  // settings.json is hand-editable, so the stored timeout may be off-preset;
  // surface it as its own option instead of failing NSelect.set
  const options = timeoutOptions.some(o => o.value === httpTimeoutSec) ?
    timeoutOptions :
    [...timeoutOptions, {label: `${httpTimeoutSec} seconds`, value: httpTimeoutSec}];
  const timeoutSelect = NSelect<number>({
    options,
    on: {update: value => void updateSettings({httpTimeoutSec: value})},
  });
  timeoutSelect.set(httpTimeoutSec);

  el.replaceChildren(
    m("div", {class: view},
      m("section", {class: section},
        m("h2", {class: sectionTitle}, "Requests"),
        m("label", {class: row},
          m("span", {}, "HTTP request timeout"),
          timeoutSelect.el,
        ),
        m("p", {class: description}, "Applies to HTTP requests; aborts them after the given time."),
      ),
    ),
  );
}

// The settings tab is a singleton, so one subscription renders whichever
// container it is currently mounted in; detached containers (tab closed) are
// skipped and re-rendered on reopen.
let mounted: {element: HTMLElement} | undefined;

// The view only needs the pane's element, so it takes the structural slice
// of Container instead of the full contract.
export function settingsView(container: {element: HTMLElement}): void {
  mounted = container;
  render(settings.value, container.element);
}

settings.sub(function*() {
  while (true) {
    const s: Option<t.Settings> = yield;
    if (mounted !== undefined && mounted.element.isConnected)
      render(s, mounted.element);
  }
}());
