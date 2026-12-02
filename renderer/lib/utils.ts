import {Result, ok, try_} from "@/result.ts";
import {jq} from "@/jq.ts";

function formatResponse(response: string): string {
  const value = ((): unknown => {
    try {
      return JSON.parse(response);
    } catch {
      return null;
    }
  })();
  if (value === null) {
    return response;
  }
  return JSON.stringify(value, null, 2);
}

function parsesAsJSON(value: string): boolean {
  try {
    JSON.parse(value);
    return true;
  } catch {
    return false;
  }
}

export async function transform(body: string, query: string): Promise<Result<string>> {
  if (query === "") {
    return ok(formatResponse(body));
  }

  // Bodies shown next to the query input are often not JSON at all (plain-text
  // HTTP/redis responses) — jq only applies to a single document or a JSONL
  // stream, anything else is shown as-is instead of erroring.
  if (!parsesAsJSON(body) && !body.split("\n").filter(line => line.trim().length > 0).every(parsesAsJSON)) {
    return ok(body);
  }

  const res = await try_(() => jq(body, query));
  return res.map((item: readonly string[]) => item.map(formatResponse).join("\n"));
};

type BaseDOMNode = HTMLElement | SVGSVGElement | string | null;
export type DOMNode = BaseDOMNode | DOMNode[];

export function clone(n: DOMNode): DOMNode {
  return n === null ? null :
    n instanceof Node ? n.cloneNode(true) as DOMNode :
    typeof n === "string" ? n :
      n.map(clone);
}

function flatten(n: DOMNode): BaseDOMNode[] {
  switch (true) {
    case n === null: return [];
    case n instanceof Node: return [n];
    case typeof n === "string": return [n];
    default: return n.flatMap(flatten);
  }
}

type ElementProps<K extends keyof HTMLElementTagNameMap> =
  Partial<Omit<
    HTMLElementTagNameMap[K],
    "style" | "children" | "innerHTML"
  >> & {
    class?: string | (string | null)[],
    style?: Partial<CSSStyleDeclaration>,
    innerHTML?: string,
    "data-testid"?: string,
  };

// on* keys become event listeners, class arrays filter nulls and join,
// object values are a caller bug, everything else is an attribute.
function applyProps(el: HTMLElement, props: object): void {
  for (const [key, value] of Object.entries(props)) {
    if (key === "style" || key === "innerHTML" || value === undefined) {
      continue;
    }
    if (key.startsWith("on")) { // event handlers
      el.addEventListener(key.slice(2).toLowerCase(), value as EventListenerOrEventListenerObject);
    } else if (key === "class" && Array.isArray(value)) {
      el.setAttribute("class", value.filter(c => c !== null).join(" "));
    } else if (typeof value === "object") {
      throw new Error(`Can't set element property "${key}" to ${JSON.stringify(value)}`);
    } else {
      el.setAttribute(key, String(value));
    }
  }
}

function appendChildNodes(el: HTMLElement, children: DOMNode[]): void {
  for (const child of flatten(children)) {
    if (child === null) {
      continue;
    }
    el.append(
      child instanceof Node ? child :
      typeof child === "string" ? document.createTextNode(child) :
        child[0]);
  }
}

export function m<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  preProps?: ElementProps<K> & object,
  ...children: DOMNode[]
): HTMLElementTagNameMap[K] {
  const props: ElementProps<K> = preProps ?? {};
  const el = document.createElement(tag);
  Object.assign(el.style, props.style ?? {});
  if (props.innerHTML !== undefined) {
      el.innerHTML = props.innerHTML;
      if (children.length !== 0) {
        throw new Error("Can't use innerHTML with children");
      }
  }
  applyProps(el, props);
  appendChildNodes(el, children);
  return el;
}

type SVGCommon = {
  id: string,
  style: Partial<CSSStyleDeclaration>,
  class: string,
  transform: string,
  fill: string,
  stroke: string,
  "stroke-width": number,
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
};

type SVGAttrs = {
  svg: {
    xmlns: "http://www.w3.org/2000/svg",
    "xmlns:xlink": "http://www.w3.org/1999/xlink",
    viewBox: string, // TODO: DOMRect
    width: string,
    height: string,
    "aria-label": string,
    role: "img",
    style: Partial<CSSStyleDeclaration>,
  } & SVGCommon,
  path: {
    d: string,
    "marker-end": string,
  } & SVGCommon,
  g: {
    "fill-rule": "evenodd" | "nonzero",
  } & SVGCommon,
  rect: {
    x: string,
    y: string,
    width: string,
    height: string,
    rx: string,
  } & SVGCommon,
  circle: {
    cx: string,
    cy: string,
    r: string,
  } & SVGCommon,
  polygon: {
    points: string,
  } & SVGCommon,
  line: {
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    "marker-end": string,
  } & SVGCommon,
  text: {
    x: string,
    y: string,
    "font-family": "monospace",
    "font-size": string,
    "text-anchor": "middle",
  } & SVGCommon,
  defs: {} & SVGCommon,
  pattern: {
    x: string,
    y: string,
    width: string,
    height: string,
    patternUnits: "userSpaceOnUse",
    patternTransform: string,
  } & SVGCommon,
  marker: {
    markerWidth: string,
    markerHeight: string,
    refX: string,
    refY: string,
    orient: string,
  } & SVGCommon,
};

export function s<K extends keyof SVGAttrs>(
  tag: K,
  props: Partial<SVGAttrs[K]>,
  ...children: (SVGElement | string | null)[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "style") { // inline styles
      Object.assign(el.style, value);
    } else {
      el.setAttribute(key, String(value));
    }
  }
  for (const child of children.filter(c => c !== null)) {
    el.append(child instanceof Node ? child : document.createTextNode(child));
  }
  return el;
}

// s() children are SVG elements, so HTML content inside SVG needs this helper.
export function foreignObject(x: number, y: number, w: number, h: number, child: HTMLElement): SVGForeignObjectElement {
  const fo = document.createElementNS("http://www.w3.org/2000/svg", "foreignObject");
  fo.setAttribute("x", String(x));
  fo.setAttribute("y", String(y));
  fo.setAttribute("width", String(w));
  fo.setAttribute("height", String(h));
  fo.append(child);
  return fo;
}

// Structural equality applies only to same-constructor objects; everything
// else must be identical (NaN counts as equal to NaN by convention).
function isSameClassObject(a: unknown, b: unknown): boolean {
  if (typeof a !== "object" || a === null ||
      typeof b !== "object" || b === null)
    return false;
  return a.constructor === b.constructor;
}

function sameKeys(a: object, b: object): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length)
    return false;
  for (const key of keysA) {
    if (!b.hasOwnProperty(key))
      return false;
    // @ts-expect-error ts sosal
    if (!deepEquals(a[key], b[key]))
      return false;
  }
  return true;
}

export function deepEquals<T>(a: T, b: T): boolean {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b)))
    return true;

  if (!isSameClassObject(a, b))
    return false;

  if (a instanceof Date && b instanceof Date)
    return a.getTime() === b.getTime();
  if (a instanceof RegExp && b instanceof RegExp)
    return a.source === b.source && a.flags === b.flags;

  return sameKeys(a as object, b as object);
}

type Sub<T> = Generator<undefined, never, T>;
export type Signal<T> = {
  update(f: (value: T) => T, force?: boolean): void,
  sub(sub: Sub<T>): () => void,
  get value(): T, // TODO: remove?
  set value(value: T),
};
export function signal<T>(value: T): Signal<T> {
  let _value = value;
  const subs = new Set<Sub<T>>();
  return {
    sub(g) {
      subs.add(g);
      if (g.next(_value).done ?? false) { subs.delete(g); return () => {}; } // NOTE: run until first yield
      if (g.next(_value).done ?? false) { subs.delete(g); return () => {}; } // NOTE: trigger first yield
      return () => subs.delete(g);
    },
    update(f: (value: T) => T, force = false) {
      const value = f(_value);
      if (!force && deepEquals(value, _value))
        return;
      _value = value;
      for (const sub of subs)
        sub.next(value);
    },
    get value(): T {return _value;},
    set value(value: T) {this.update(_ => value);},
  };
}

type ToggleDisplayElement = HTMLElement & {
  __prevDisplay?: string,
};

export function setDisplay(el: ToggleDisplayElement, show: boolean): void {
  if (show) {
    if (el.__prevDisplay !== undefined) {
      el.style.display = el.__prevDisplay;
      delete el.__prevDisplay;
    }
    return;
  }

  if (el.__prevDisplay === undefined) {
    el.__prevDisplay = el.style.display;
    el.style.display = "none";
  }
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

const units = ["B", "KiB", "MiB", "GiB", "TiB"] as const;
export function formatSize(bytes: number): string {
  if (bytes < 1024)
    return `${bytes} B`;

  const unitIndex = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1,
  );
  const size = bytes / Math.pow(1024, unitIndex);
  return `${size.toFixed(1)} ${units[unitIndex]}`;
}
