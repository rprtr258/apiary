import {m, DOMNode} from "../lib/utils.ts";
import {css, setClass} from "../lib/styles.ts";

const btnStyles = {
  // Base look for every NButton (ef "tb-btn"): quiet hairline box, sel hover.
  base: css(`
    font: inherit;
    color: var(--ink);
    background: transparent;
    border: 1px solid var(--hair);
    border-radius: 2px;
    padding: 4px 10px;
    cursor: pointer;
  `, {
    ":hover": "background: var(--sel);",
    "[aria-busy=true]": "opacity: 0.8; cursor: wait;",
    ":disabled": "opacity: 0.4; cursor: not-allowed;",
    ":disabled:hover": "background: transparent;",
  }),
  primary: css("font-weight: 600;", {
    ":is(:enabled, [aria-busy=true])": "background-color: var(--accent); color: var(--accent-ink); border-color: var(--accent);",
  }),
  indicator: css.raw(` {
    position: relative;
    display: inline-grid;
    vertical-align: middle;
    [aria-busy=true] > & > * { opacity: 0; }
    [aria-busy=true] > &::after {
      content: "";
      position: absolute;
      inset: 0;
      margin: auto;
      width: 14px;
      height: 14px;
      box-sizing: border-box;
      border: 2px solid currentColor;
      border-right-color: transparent;
      border-radius: 50%;
      @media (prefers-reduced-motion: no-preference) {
        animation: button-spin 0.8s linear infinite;
      }
    }
  }
  @keyframes button-spin {
    to { transform: rotate(1turn); }
  }`),
  disabled: css(`
    opacity: 0.6;
    cursor: not-allowed;
  `),
};

export default function(props: {
  primary?: boolean,
  disabled?: boolean,
  class?: string,
  style?: Partial<CSSStyleDeclaration>,
  on: {click: () => void | Promise<void>},
}, ...children: DOMNode[]) {
  let disabled = props.disabled ?? false;
  let loading = false;

  const first = children[0];
  const hasIcon = first instanceof Element && first.localName === "svg";
  const indicator = m("span", {class: btnStyles.indicator}, hasIcon ? first : m("span", {}, children));
  const el = m("button", {
    style: {
      textWrapMode: "nowrap",
      ...props.style,
    },
    class: [btnStyles.base, props.primary === true ? btnStyles.primary : null, props.class ?? null],
    onclick: async (): Promise<void> => {
      if (disabled || loading) {
        return;
      }

      loading = true;
      update();
      try {
        await props.on.click();
      } finally {
        loading = false;
        update();
      }
    },
  }, indicator, hasIcon ? children.slice(1) : null);
  function update() {
    el.setAttribute("aria-busy", String(loading));
    setClass(el, !loading && disabled, btnStyles.disabled);
    // Native disabled is reserved for the static disabled prop: disabling
    // while loading would drop focus from the clicked (possibly keyboard-
    // focused) button, and focus is never restored on re-enable. The loading
    // state is handled by aria-busy and the onclick guard.
    el.disabled = disabled;
  }
  update(); // initial update
  return {
    el,
    set loading(value: boolean) {
      loading = value;
      update();
    },
    set disabled(value: boolean) {
      disabled = value;
      update();
    },
  };
}
