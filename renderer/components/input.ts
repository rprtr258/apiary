import {m, DOMNode} from "../lib/utils.ts";
import {css, setClass} from "../lib/styles.ts";

// Shared base for every text-entry control (NInput, NSelect, NSelectInput) —
// recessed field, hairline border, accent focus, no glow. Status classes
// below re-declare border-color on :focus so they win over the base focus rule
// (equal specificity, later in the stylesheet).
export const inputBase = css(`
  font: inherit;
  color: var(--ink);
  background: var(--pane);
  box-sizing: border-box;
  min-width: 0;
  border: 1px solid var(--hair);
  padding: 4px 8px;
  outline: none;
`, {
  "::placeholder": "color: var(--faint);",
  ":focus": "border-color: var(--accent);",
  ":disabled": "opacity: 0.4; cursor: not-allowed;",
});

const inputStyles = {
  error: css("border-color: var(--err); background-color: color-mix(in srgb, var(--err) 10%, transparent);", {":focus": "border-color: var(--err);"}),
  success: css("border-color: var(--green); background-color: color-mix(in srgb, var(--green) 10%, transparent);", {":focus": "border-color: var(--green);"}),
};

type NInputProps = {
  placeholder?: string,
  status?: "success" | "error",
  value?: string,
  on?: {
    update: (value: string) => void,
    blur?: () => void,
  },
  style?: Partial<CSSStyleDeclaration>,
  disabled?: boolean,
  autofocus?: boolean,
};

export function NInput(props: NInputProps) {
  const el = m("input", {
    class: inputBase,
    style: props.style,
    value: props.value,
    placeholder: props.placeholder,
    oninput: (e: Event) => props.on?.update((e.target as HTMLInputElement).value),
    onblur: props.on?.blur,
    // m() maps props to attributes, and in HTML presence of "disabled" disables
    // the input regardless of the attribute value
    disabled: props.disabled === true ? true : undefined,
  });

  function setStatus(status: "success" | "error" | undefined): void {
    setClass(el, status === "error", inputStyles.error);
    setClass(el, status === "success", inputStyles.success);
  }
  setStatus(props.status);

  if (props.autofocus ?? false) {
    queueMicrotask(() => el.focus());
  }

  return {
    el,
    setStatus,
  };
}

const address = css("flex:none; min-width:0; min-height:34px; background:var(--bg2); border-bottom:1px solid var(--hair);", {
  " > *": "min-width:0; min-height:34px;",
  " :is(input:not([type=checkbox]), select, button)": "border-radius:0; border:0; border-right:1px solid var(--hair); height:100%; min-height:34px; padding-inline:10px;",
  " input:not([type=checkbox])": "background:var(--bg); font:13px var(--mono);",
  " select": "background:var(--bg2); font-weight:600; cursor:pointer;",
  " button:has(svg)": "display:inline-flex; align-items:center; justify-content:center; gap:6px;",
  " button:last-child": "border-right:none; padding-inline:16px;",
  " :is(input, select):focus": "box-shadow:inset 0 -2px var(--accent);",
});

export function NInputGroup(props: {style: Partial<CSSStyleDeclaration>}, ...children: DOMNode[]) {
  return m("div", {class: address, ...props}, children);
}
