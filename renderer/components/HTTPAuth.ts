import {HTTPRequest, KV} from "@/types.ts";
import {m} from "../lib/utils.ts";
import {css} from "../lib/styles.ts";
import {NInput} from "./input.ts";
import {NSelect} from "./input_select.ts";

type Auth = Pick<HTTPRequest, "headers" | "authMethod">;
type Method = NonNullable<Auth["authMethod"]>["type"] | "none";
const labels: Record<Method, string> = {
  none: "None", bearer: "Bearer token", basic: "Basic", apikey: "API key",
};
const form = css("display: grid; gap: 8px; padding: 12px;", {
  " label": "display: grid; grid-template-columns: 102px minmax(0, 1fr); align-items: center; gap: 10px; color: var(--faint);",
  " select": "justify-self: start; max-width: 100%; border-radius: 2px;",
  " input": "font: 12.5px/1.4 var(--mono);",
  " [role=alert]": "color: var(--err); font-size: 12px;",
  " [role=alert]:empty": "display: none;",
});

function matches(header: KV, key: string) {
  return header.key.toLowerCase() === key.toLowerCase();
}

function managedKey(auth: Auth): string {
  return auth.authMethod?.type === "apikey" ? auth.authMethod.key : "Authorization";
}

export function editHeaders(auth: Auth, headers: KV[]): Auth {
  const key = managedKey(auth);
  const old = auth.headers.find(h => matches(h, key));
  const next = headers.find(h => matches(h, key));
  const keep = auth.authMethod?.type === "apikey" ? next !== undefined || old === undefined : old?.value === next?.value;
  return {headers, authMethod: keep ? auth.authMethod : undefined};
}

function basicCredentials(value: string) {
  if (!/^Basic +/i.test(value))
    return;
  try {
    const bytes = Uint8Array.fromBase64(value.slice(6));
    const text = new TextDecoder("utf-8", {fatal: true}).decode(bytes);
    const colon = text.indexOf(":");
    if (colon >= 0)
      return {username: text.slice(0, colon), password: text.slice(colon + 1)};
  } catch {
    // Unrecognized Authorization values stay in Headers.
  }
  return undefined;
}

export function HTTPAuth(request: Auth, update: (auth: Auth) => void): HTMLElement {
  const key = managedKey(request);
  const index = request.headers.findIndex(h => matches(h, key));
  const value = index < 0 ? "" : request.headers[index].value;
  const basic = basicCredentials(value);
  const saved = request.authMethod?.type;
  const initial = saved === "apikey" || saved === "basic" || saved === "bearer" ? saved :
    value === "" ? "none" : basic !== undefined ? "basic" : /^Bearer +/i.test(value) ? "bearer" : undefined;
  const other = request.headers.filter(h => !matches(h, key));
  const fields = m("div", {style: {display: "contents"}});
  const error = m("div", {role: "alert"});
  const method = NSelect<Method>({
    label: initial === undefined ? undefined : labels[initial],
    placeholder: initial === undefined ? "Set in Headers" : undefined,
    options: (Object.keys(labels) as Method[]).map(type => ({label: labels[type], value: type})),
    on: {update: type => render(type, true)},
  });

  function field(label: string, value: string, change: (text: string) => void, secret = false) {
    const input = NInput({value, on: {update: change}}).el;
    if (secret) {
      input.type = "password";
      input.addEventListener("focus", () => {input.type = "text";});
      input.addEventListener("blur", () => {input.type = "password";});
    }
    fields.append(m("label", {}, label, input));
  }

  function render(type: Method, changed: boolean) {
    fields.replaceChildren();
    error.textContent = "";
    let name = type === "apikey" ? (changed ? "X-API-Key" : key) : "Authorization";
    let token = changed ? "" : value;
    let username = changed ? "" : basic?.username ?? "";
    let password = changed ? "" : basic?.password ?? "";
    function validate(): string {
      if (type !== "none" && other.some(h => matches(h, name)))
        return "Header already exists. Edit it in Headers or choose another name.";
      if (type === "apikey" && !/^[a-zA-Z0-9!#$%&\x27*+.^_\x60|~-]+$/.test(name))
        return "Enter a valid header name.";
      if (type === "basic" && username.includes(":"))
        return "Username cannot contain a colon.";
      return "";
    }

    function headerValue(): string {
      if (type === "basic") {
        if (username === "" && password === "")
          return "";
        const credentials = new TextEncoder().encode(username + ":" + password);
        return "Basic " + credentials.toBase64();
      }
      return type === "bearer" && token !== "" ? "Bearer " + token : token;
    }

    function apply() {
      const problem = validate();
      error.textContent = problem;
      if (type === "none" || problem !== "") {
        update({headers: other, authMethod: undefined});
        return;
      }
      const headers = [...other];
      const next = headerValue();
      if (next !== "")
        headers.splice(index < 0 ? headers.length : index, 0, {key: name, value: next});
      update({authMethod: type === "apikey" ? {type, key: name} : {type}, headers});
    }

    switch (type) {
    case "basic":
      field("Username", username, text => {username = text; apply();});
      field("Password", password, text => {password = text; apply();}, true);
      break;
    case "apikey":
      field("Key name", name, text => {name = text.trim(); apply();});
      field("Key value", token, text => {token = text; apply();}, true);
      break;
    case "bearer":
      token = token.replace(/^Bearer +/i, "");
      field("Token", token, text => {token = text.replace(/^Bearer +/i, ""); apply();}, true);
      break;
    }
    if (changed)
      apply();
  }
  if (initial !== undefined)
    render(initial, false);
  return m("div", {class: form}, m("label", {}, "Authentication", method.el), fields, error);
}
