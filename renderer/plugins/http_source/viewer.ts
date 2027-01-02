import * as t from "@/types.ts";
import {m} from "../../lib/utils.ts";
import {changed, isStale} from "../cache.ts";
import {NEmpty} from "../../components/dataview.ts";
import {sourceField, sourceForm, sourceStatus} from "../../components/SourceForm.ts";
import {NSelect} from "../../components/input_select.ts";
import {NInput} from "../../components/input.ts";
import {useRequest} from "../../hooks/useRequest.ts";
import {endpointsCache} from "./item.ts";

type Request = t.HTTPSourceRequest;

const specSourceOptions: {label: string, value: t.HTTPSourceSpecSource}[] = [
  {label: "File", value: "file"},
  {label: "URL", value: "url"},
];

const authTypes: t.AuthType[] = ["none", "basic", "bearer", "apikey", "oauth"];
const authTypesOptions = authTypes.map(typ => ({label: typ, value: typ}));

declare global {
  interface Window {
    showOpenFilePicker?: (options?: {
      types?: {
        description: string,
        accept: Record<string, string[]>,
      }[],
      multiple?: boolean,
    }) => Promise<FileSystemFileHandle[]>,
  }
}

function AuthFields(auth: t.AuthConfig, onUpdate: (patch: Partial<t.AuthConfig>) => void) {
  const authTypeSelect = NSelect<t.AuthType>({
    label: auth.type,
    options: authTypesOptions,
    on: {update: type => onUpdate({type})},
  });

  const fields = [sourceField("Authentication", authTypeSelect.el)];
  function append(label: string, value: string, update: (value: string) => void, secret = false) {
    const input = NInput({value, on: {update}}).el;
    if (secret) {
      input.type = "password";
      input.addEventListener("focus", () => {input.type = "text";});
      input.addEventListener("blur", () => {input.type = "password";});
    }
    fields.push(sourceField(label, input));
  }
  switch (auth.type) {
  case "basic":
    append("Username", auth.username, username => onUpdate({username}));
    append("Password", auth.password, password => onUpdate({password}), true);
    break;
  case "bearer":
  case "oauth":
    append("Token", auth.token, token => onUpdate({token}), true);
    break;
  case "apikey":
    append("Key name", auth.key, key => onUpdate({key}));
    append("Key value", auth.value, value => onUpdate({value}), true);
    break;
  }

  return fields;
}

export default function(
  el: HTMLElement,
  on: {
    update: (patch: Partial<Request>) => Promise<void>,
  },
): {
  loaded: (r: t.Request) => void,
  unmount(): void,
} {
  el.replaceChildren(NEmpty({description: "Loading source..."}));
  let unsubscribe: (() => void) | undefined;
  return {
    loaded: (r: t.Request): void => {
      const requestID = r.id;
      const request = r as Request;
      const refresh = () => endpointsCache.fetch(requestID, {silent: true});
      const status = sourceStatus(refresh, "Loading specification…");
      unsubscribe?.();
      if (isStale(endpointsCache, requestID))
        void refresh();
      unsubscribe = changed.sub(function*() {
        let last;
        while (true) {
          yield;
          const entry = endpointsCache.get(requestID);
          if (entry === undefined || entry === last)
            continue;
          last = entry;
          const finish = status.begin();
          if (entry.loading)
            continue;
          if (entry.error !== undefined)
            finish(`Spec load failed: ${entry.error}`, false);
          else
            finish(`Spec loaded. ${entry.items.length} endpoint${entry.items.length === 1 ? "" : "s"}.`, true);
        }
      }());

      let saved = request;
      const requestHook = useRequest<Request>({initialRequest: request, on: {update: async newRequest => {
        await on.update(newRequest);
        if (saved.specData !== newRequest.specData || saved.specSource !== newRequest.specSource) {
          endpointsCache.invalidate(requestID);
          void refresh();
        }
        saved = newRequest;
      }}});
      async function update_request(patch: Partial<Request>): Promise<void> {
        const previousType = requestHook.requestSignal.value.auth.type;
        try {
          await requestHook.update(patch);
        } catch {
          serverUrlInput.value = requestHook.requestSignal.value.serverUrl;
          updateAuthFields();
          updateSpecInputUI();
          specSourceSelect.set(requestHook.requestSignal.value.specSource);
          return;
        }

        if (patch.auth !== undefined && patch.auth.type !== previousType)
          updateAuthFields();
        if (patch.specSource !== undefined || (patch.specData !== undefined && requestHook.requestSignal.value.specSource === "file"))
          updateSpecInputUI();
      }

      const serverUrlInput = NInput({
        placeholder: "https://api.example.com",
        value: request.serverUrl,
        on: {update: (newValue: string) => update_request({serverUrl: newValue})},
      }).el;

      const specInput = m("div", {style: {display: "contents"}});

      function updateSpecInputUI() {
        specInput.replaceChildren();
        switch (requestHook.requestSignal.value.specSource) {
        case "file": {
          const fileButton = m("button", {
            style: {
              border: "1px solid var(--hair)",
              padding: "4px 8px",
              cursor: "pointer",
              backgroundColor: "var(--bg2)",
            },
            onclick: async () => {
              try {
                if (window.showOpenFilePicker === undefined) {
                  throw new Error("File System Access API not supported");
                }
                const fileHandles = await window.showOpenFilePicker({
                  types: [
                    {
                      description: "OpenAPI/Swagger Files",
                      accept: {
                        "application/json": [".json", ".yaml", ".yml"],
                        "application/yaml": [".yaml", ".yml"],
                      },
                    },
                  ],
                  multiple: false,
                });
                if (fileHandles.length > 0) {
                  const file = await fileHandles[0].getFile();
                  const content = await file.text();
                  update_request({specData: content});
                }
              } catch (err) {
                console.error("File picker error:", err);
              }
            },
          }, "Choose File");
          const fileControl = m("div", {style: {display: "flex"}}, fileButton);
          specInput.append(sourceField("Spec file", fileControl));

          if (requestHook.requestSignal.value.specData !== "") {
            const preview = m("div", {
              style: {
                marginLeft: "8px",
                fontSize: ".8em",
                color: "var(--faint)",
                alignSelf: "center",
              },
            }, `Loaded: ${requestHook.requestSignal.value.specData.length} chars`);
            fileControl.append(preview);
          }
          break;
        }
        case "url": {
          const urlInput = NInput({
            placeholder: "Spec URL",
            value: requestHook.requestSignal.value.specData,
            on: {update: (newValue: string) => update_request({specData: newValue})},
            style: {width: "100%"},
          }).el;
          specInput.append(sourceField("Spec URL", urlInput));
          break;
        }
        }
      }

      updateSpecInputUI();

      const specSourceSelect = NSelect<t.HTTPSourceSpecSource>({
        label: request.specSource === "file" ? "File" : "URL",
        options: specSourceOptions,
        on: {update: specSource => update_request({specSource})},
      });

      const authFieldsContainer = m("div", {style: {display: "contents"}});
      function updateAuthFields(): void {
        authFieldsContainer.replaceChildren(...AuthFields(requestHook.requestSignal.value.auth, patch => update_request({
          auth: {...requestHook.requestSignal.value.auth, ...patch} as t.AuthConfig,
        })));
      }
      updateAuthFields();

      el.replaceChildren(sourceForm(
        sourceField("Server URL", serverUrlInput),
        sourceField("Spec source", specSourceSelect.el),
        specInput,
        authFieldsContainer,
        status.el,
      ));
    },
    unmount() {unsubscribe?.();},
  };
};
