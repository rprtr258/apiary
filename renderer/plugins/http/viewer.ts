import * as t from "@/types.ts";
import {Signal} from "../../lib/utils.ts";
import HTTPRequestView, {HTTPRequestViewResult} from "../../components/HTTPRequestView.ts";

type Request = t.HTTPRequest;

export default function(
  el: HTMLElement,
  show_request: Signal<boolean>,
  on: {
    update: (patch: Partial<Request>) => Promise<void>,
    send: () => Promise<void>,
  },
): {
  loaded(r: t.Request): void,
  push_history_entry(he: t.HistoryEntry): void,
  performError(message: string): void,
  unmount(): void,
} {
  let httpRequestView: HTTPRequestViewResult | null = null;
  let currentRequestID: string | null = null;

  const onSend = async (): Promise<void> => {
    if (currentRequestID === null)
      throw new Error("No request ID available");

    await on.send();
  };

  const onUpdate = async (request: t.HTTPRequest): Promise<void> => {
    if (currentRequestID === null)
      throw new Error("No request ID available");
    await on.update(request);
  };

  return {
    loaded(r: t.Request) {
      currentRequestID = r.id;

      const request = r as Request;
      httpRequestView = HTTPRequestView(el, {
        initialRequest: request,
        showRequest: show_request,
        on: {send: onSend, update: onUpdate},
      });

      httpRequestView.loaded({
        request,
      });
    },
    push_history_entry(he: t.HistoryEntry) {
      httpRequestView?.push_history_entry(he);
    },
    performError(message) {
      httpRequestView?.performError(message);
    },
    unmount() {
      httpRequestView?.unmount();
    },
  };
}
