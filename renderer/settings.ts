import * as t from "@/types.ts";
import {none, Option, some} from "@/option.ts";
import {api} from "./api.ts";
import notification from "./lib/notification.ts";
import {m, signal} from "./lib/utils.ts";
import {css} from "./lib/styles.ts";
import {useLocalStorage} from "./lib/localStorage.ts";
import {glyph} from "./components/icons.ts";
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

const accents = {
  Blue: "#86baff",
  Mint: "#79debf",
  Lilac: "#c1a0ff",
  Coral: "#ff9c88",
  Honey: "#efc26e",
  Silver: "#e5e9f2",
};
const sizes = [12, 13, 14, 16, 18];
const prefs = useLocalStorage("appearance", {accent: accents.Blue, extensions: false, shortcuts: false, size: 13});
const appearance = signal(prefs.value);

function applyAccent(color: string) {
  const style = document.documentElement.style;
  style.setProperty("--accent", color);
  const channels = [1, 3, 5].map(i => parseInt(color.slice(i, i + 2), 16));
  const [r, g, b] = channels;
  const mean = 0.2126*r + 0.7152*g + 0.0722*b;
  const spread = Math.max(80, Math.max(...channels) - Math.min(...channels));
  // Preserve surface luminance when tinting the greys. Silver stays close to neutral.
  for (const [token, lightness, chroma] of [
    ["bg", 16, 5], ["bg2", 28, 8], ["pane", 22, 7], ["hair", 57, 13],
    ["faint", 175, 20], ["ink", 244, 6], ["accent-ink", 17, 19],
  ] as const) {
    if (color === accents.Blue) {
      style.removeProperty("--" + token);
      continue;
    }
    const rgb = channels.map(c => Math.round(lightness + chroma*(c - mean)/spread));
    style.setProperty("--" + token, "rgb(" + rgb.join(" ") + ")");
  }
}

appearance.sub(function*() {
  let previous: typeof prefs.value | undefined;
  while (true) {
    const next: typeof prefs.value = yield;
    if (previous?.accent !== next.accent)
      applyAccent(next.accent);
    document.documentElement.classList.toggle("extensions", next.extensions);
    document.documentElement.classList.toggle("shortcuts", next.shortcuts);
    document.documentElement.style.setProperty("--editor-size", `${next.size}px`);
    if (previous !== undefined)
      prefs.value = next;
    previous = next;
  }
}());

const view = css("height:100%; box-sizing:border-box; padding:12px 20px; overflow:auto;");
const section = css("max-width:610px;");
const row = css("display:flex; align-items:center; justify-content:space-between; gap:8px 16px; flex-wrap:wrap; padding:10px 0; border-bottom:1px solid var(--hair);", {
  " > :is(select, div)": "width:175px; min-height:34px; display:flex; align-items:center; border-radius:2px;",
});
const swatches = css("justify-content:space-between;", {
  " label": "display:grid; place-items:center; position:relative; cursor:pointer;",
  " input": "appearance:none; width:20px; height:20px; border-radius:50%; cursor:pointer; outline-offset:2px;",
  " input:hover": "outline:1px solid var(--faint);",
  " input:checked": "outline:1px solid var(--accent);",
  " input:focus-visible": "outline:2px solid var(--ink);",
  " svg": "position:absolute; color:var(--accent-ink); stroke-width:3; pointer-events:none;",
  " input:not(:checked) + svg": "visibility:hidden;",
});
const markers = css("border:1px solid var(--hair); box-sizing:border-box; background:var(--pane);", {
  " label": "position:relative; flex:1;",
  " label + label": "border-left:1px solid var(--hair);",
  " input": "position:absolute; inset:0; width:100%; height:100%; opacity:0; cursor:pointer;",
  " span": "display:grid; place-items:center; height:32px; color:var(--faint);",
  " label:hover span": "background:var(--hover); color:var(--ink);",
  " input:checked + span": "color:var(--accent); background:var(--sel); font-weight:600;",
  " input:focus-visible + span": "outline:2px solid var(--accent); outline-offset:-2px;",
});

function appearanceRows() {
  const current = appearance.value;
  const font = NSelect({
    options: sizes.map(value => ({value, label: `${value}px`})),
    on: {update: size => appearance.update(p => ({...p, size}))},
  });
  font.set(current.size);
  const colors = Object.entries(accents).map(([name, accent]) =>
    m("label", {title: name}, m("input", {
      type: "radio", name: "accent", "aria-label": name, value: accent,
      style: {backgroundColor: accent},
      checked: current.accent === accent ? true : undefined,
      onchange: () => appearance.update(p => ({...p, accent})),
    }), glyph("check", 13)),
  );
  const modes = ["Labels", "Extensions"].map((label, index) => {
    const extensions = index === 1;
    return m("label", {}, m("input", {
      type: "radio", name: "markers", checked: current.extensions === extensions ? true : undefined,
      onchange: () => appearance.update(p => ({...p, extensions})),
    }), m("span", {}, label));
  });
  return [
    m("div", {class: row}, "Accent color", m("div", {class: swatches}, colors)),
    m("div", {class: row}, "Explorer markers", m("div", {class: markers}, modes)),
    m("label", {class: row}, "Show shortcut bar", m("div", {}, m("input", {
      type: "checkbox", checked: current.shortcuts ? true : undefined,
      onchange: e => appearance.update(p => ({...p, shortcuts: (e.target as HTMLInputElement).checked})),
    }))),
    m("label", {class: row}, "Editor font size", font.el),
  ];
}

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
  const options = timeoutOptions.some(o => o.value === httpTimeoutSec) ? timeoutOptions :
      [...timeoutOptions, {label: `${httpTimeoutSec} seconds`, value: httpTimeoutSec}];
  const timeoutSelect = NSelect<number>({
    options,
    on: {update: value => void updateSettings({httpTimeoutSec: value})},
  });
  timeoutSelect.el.name = "httpTimeoutSec";
  timeoutSelect.set(httpTimeoutSec);

  el.replaceChildren(
    m("div", {class: view},
      m("section", {class: section},
        ...appearanceRows(),
        m("label", {class: row, title: "Abort HTTP requests after the given time"},
          m("span", {}, "HTTP request timeout"),
          timeoutSelect.el,
        ),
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
