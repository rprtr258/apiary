import * as t from "@/types.ts";
import v2, {DraftEntry} from "./db.v2.ts";
import {KindEntries} from "./db.v1.ts";

// v3 = v2 plus the manual sidebar order overlay (tree); everything else is
// carried over unchanged.
type v3 = KindEntries & {
  "$version": 3,
  request?: {
    id: t.RequestID,
    kind: t.Kind,
    path: string,
  }[],
  drafts: DraftEntry[],
  // Manual sidebar order per directory: key = directory path ("" = root),
  // value = that directory's children in manually-arranged order. Children
  // missing from the list fall back to name-sorted after the listed ones;
  // dirs are implied by request paths, so only the overlay is persisted.
  tree: Record<string, t.TreeChild[]>,
};
export default v3;

export function migration_v2_v3(v2: v2): v3 {
  return {
    ...v2,
    $version: 3,
    tree: {},
  };
}
