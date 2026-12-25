import * as t from "@/types.ts";
import {m} from "../../lib/utils.ts";
import {changed, isStale} from "../cache.ts";
import {endpointsCache} from "./item.ts";
import {NEmpty, StatusLabel} from "../../components/dataview.ts";
import {NSelect} from "../../components/input_select.ts";
import {NInput, NInputGroup} from "../../components/input.ts";
import {useRequest} from "../../hooks/useRequest.ts";

type Request = t.HTTPSourceRequest;

const specSources: t.HTTPSourceSpecSource[] = ["file", "url"];
const specSourceOptions = specSources.map(source => ({label: source, value: source}));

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

  const fields: HTMLElement[] = [m("label", {}, "Auth Type"), authTypeSelect.el];
  switch (auth.type) {
  case "basic":
    fields.push(
      m("label", {}, "Username"), NInput({value: auth.username, on: {update: (v: string) => onUpdate({username: v})}}).el,
      m("label", {}, "Password"), NInput({value: auth.password, on: {update: (v: string) => onUpdate({password: v})}}).el,
    );
    break;
  case "bearer":
  case "oauth":
    fields.push(
      m("label", {}, "Token"), NInput({value: auth.token, on: {update: (v: string) => onUpdate({token: v})}}).el,
    );
    break;
  case "apikey":
    fields.push(
      m("label", {}, "Key Name"), NInput({value: auth.key, on: {update: (v: string) => onUpdate({key: v})}}).el,
      m("label", {}, "Key Value"), NInput({value: auth.value, on: {update: (v: string) => onUpdate({value: v})}}).el,
    );
    break;
  }

  return m("div", {style: {display: "flex", flexDirection: "column", gap: ".5em"}}, ...fields);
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
  const unmounts: (() => void)[] = [];

  return {
    loaded: (r: t.Request): void => {
      const requestID = r.id;
      const request = r as Request;
      const statusLabel = StatusLabel();

      if (isStale(endpointsCache, requestID))
        void endpointsCache.fetch(requestID, {silent: true});
      unmounts.push(changed.sub(function*() {
        let last;
        while (true) {
          yield;
          const entry = endpointsCache.get(requestID);
          if (entry === undefined || entry === last)
            continue;
          last = entry;
          if (entry.loading)
            statusLabel.setStatus("Loading spec…", true);
          else if (entry.error !== undefined)
            statusLabel.setStatus(`Spec load failed: ${entry.error}`, false);
          else
            statusLabel.setStatus(`Spec loaded. ${entry.items.length} endpoint${entry.items.length === 1 ? "" : "s"}.`, true);
        }
      }()));

      const requestHook = useRequest<Request>({initialRequest: request, on});
      async function update_request(patch: Partial<Request>): Promise<void> {
        const previous = requestHook.requestSignal.value;
        try {
          await requestHook.update(patch);
        } catch {
          serverUrlInput.value = requestHook.requestSignal.value.serverUrl;
          updateAuthFields();
          updateSpecInputUI();
          specSourceSelect.set(requestHook.requestSignal.value.specSource);
          return;
        }

        if (patch.auth !== undefined && patch.auth.type !== previous.auth.type)
          updateAuthFields();
        if (patch.specSource !== undefined || patch.specData !== undefined) {
          endpointsCache.invalidate(requestID);
          void endpointsCache.fetch(requestID, {silent: true});
          if (patch.specSource !== undefined || previous.specSource === "file")
            updateSpecInputUI();
        }
      }

      const serverUrlInput = NInput({
        placeholder: "https://api.example.com",
        value: request.serverUrl,
        on: {update: (newValue: string) => update_request({serverUrl: newValue})},
      }).el;

      const specInput = m("div", {style: {display: "flex", width: "100%"}});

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
          specInput.appendChild(fileButton);

          if (requestHook.requestSignal.value.specData !== "") {
            const preview = m("div", {
              style: {
                marginLeft: "8px",
                fontSize: ".8em",
                color: "var(--faint)",
                alignSelf: "center",
              },
            }, `Loaded: ${requestHook.requestSignal.value.specData.length} chars`);
            specInput.appendChild(preview);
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
          specInput.appendChild(urlInput);
          break;
        }
        }
      }

      updateSpecInputUI();

      const specSourceSelect = NSelect<t.HTTPSourceSpecSource>({
        label: request.specSource,
        options: specSourceOptions,
        on: {update: specSource => update_request({specSource})},
      });

      const authFieldsContainer = m("div");
      function updateAuthFields(): void {
        authFieldsContainer.replaceChildren(AuthFields(requestHook.requestSignal.value.auth, patch => update_request({
          auth: {...requestHook.requestSignal.value.auth, ...patch} as t.AuthConfig,
        })));
      }
      updateAuthFields();

      const el_connection_tab = NInputGroup({
        style: {
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: ".8em",
          padding: "0 3em",
        },
      }, [
        m("label", {}, "Server URL"), serverUrlInput,
        m("label", {}, "Spec Source"), specSourceSelect.el,
        m("label", {}, "Spec Data"), specInput,
        m("label", {}, "Authentication"), authFieldsContainer,
        statusLabel.el,
      ]);

      el.replaceChildren(el_connection_tab);
    },
    unmount() {
      for (const unmount of unmounts) {
        unmount();
      }
    },
  };
};
