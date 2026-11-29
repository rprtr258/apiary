import * as t from "@/types.ts";
import v1, {KindEntries} from "./db.v1.ts";

export type DraftEntry = {
  id: t.RequestID,
  n: number,
};

// v2 mirrors the in-memory DB; history timestamps (SentAt/ReceivedAt) are ISO
// strings on disk and revived to Dates by load().
type v2 = KindEntries & {
  "$version": 2,
  request?: {
    id: t.RequestID,
    kind: t.Kind,
    path: string,
  }[],
  drafts: DraftEntry[],
};
export default v2;

export function migration_v1_v2(from: v1): v2 {
  return {
    ...from,
    $version: 2,
    drafts: [],
  };
}
