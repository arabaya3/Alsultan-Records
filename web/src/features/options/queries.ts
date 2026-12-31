import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { fallbackRows, LIST_KEYS, type ListKey, type OptionRow } from "./lists";

export type Lists = Record<ListKey, OptionRow[]>;

/** All four lists (hidden rows included, so stored values still get their label). Falls back to the fixed lists on error. */
export const loadLists = cache(async (): Promise<Lists> => {
  const sb = await createClient();
  const { data, error } = await sb.from("option_lists").select("id, list_key, value, label, grp, sort, active, base_status").order("sort");
  const out = Object.fromEntries(LIST_KEYS.map((k) => [k, [] as OptionRow[]])) as Lists;
  if (error || !data) {
    for (const k of LIST_KEYS) out[k] = fallbackRows(k);
    return out;
  }
  for (const r of data) if ((LIST_KEYS as readonly string[]).includes(r.list_key)) out[r.list_key as ListKey].push(r);
  for (const k of LIST_KEYS) if (!out[k].length) out[k] = fallbackRows(k);
  return out;
});
