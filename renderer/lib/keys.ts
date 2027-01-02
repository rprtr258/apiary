import Mousetrap from "mousetrap";

export function localKeys(element: HTMLElement): Mousetrap.MousetrapInstance {
  const keys = new Mousetrap(element);
  // Component actions historically use the base key even with modifiers held.
  const handle = keys.handleKey.bind(keys);
  keys.handleKey = (key, _modifiers, event) => handle(key, [], event);
  return keys;
}

export function appKeys(blocked: () => boolean, accepts?: (target: Element, key: string) => boolean) {
  const keys = new Mousetrap();
  // CodeMirror uses contenteditable and needs the app shortcuts, including send.
  keys.stopCallback = (_, target, combo) =>
    accepts !== undefined ? !accepts(target, combo) : target.tagName === "INPUT" || target.tagName === "TEXTAREA";
  return (combo: string, run: () => void, guard = blocked) => {
    keys.bind(combo, e => {
      e.preventDefault();
      if (!guard())
        run();
    }, "keydown");
  };
}
