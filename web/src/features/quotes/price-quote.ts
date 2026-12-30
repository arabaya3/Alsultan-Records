import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { parseMoneyToMinor } from "@/features/admin/money";

type Sb = Awaited<ReturnType<typeof createClient>>;

/** The required «السعر» from a create form: a positive amount in minor units, or an error message. */
export function readRequiredPrice(fd: FormData): { minor: number } | { error: string } {
  const raw = String(fd.get("price") ?? "").trim();
  if (!raw) return { error: "السعر مطلوب." };
  const minor = parseMoneyToMinor(raw);
  if (minor === null || minor <= 0) return { error: "السعر غير صالح. اكتب مبلغاً أكبر من صفر، مثال: 1500" };
  return { minor };
}

/**
 * Stores the agreed price in the existing price model: a draft quote (customer, optional event) with one line.
 * Quotes become «accepted» only through the customer's RPC, so the owner can send this quote from /admin/quotes.
 */
export async function createPriceQuote(sb: Sb, customerId: string, eventId: string | null, minor: number, description: string) {
  const { data: q, error } = await sb.from("quotes").insert({ customer_id: customerId, event_id: eventId, discount: 0 }).select("id").single();
  if (error || !q) return error ?? new Error("quote not created");
  const { error: itemErr } = await sb.from("quote_items").insert({ quote_id: q.id, description, qty: 1, unit_price: minor, sort_order: 0 });
  return itemErr ?? null;
}
