import { describe, expect, it } from "vitest";
import { announcementSchema, identitySchema, sectionSchema, suggestSlug } from "./schema";
import { visibleBadge } from "./status";

const ident = (o: Record<string, string> = {}) => ({
  name: "السلطان", tagline: "", phone: "", whatsapp: "", whatsapp_url: "", address: "", facebook: "", youtube_url: "", instagram: "", email: "", ...o,
});

describe("cms schema", () => {
  it("rejects HTML in plain text fields", () => {
    expect(identitySchema.safeParse(ident({ tagline: "<script>alert(1)</script>" })).success).toBe(false);
    expect(identitySchema.safeParse(ident({ tagline: "أفراح > مناسبات" })).success).toBe(true);
  });
  it("social links: https only on the right host", () => {
    expect(identitySchema.safeParse(ident({ facebook: "http://facebook.com/x" })).success).toBe(false);
    expect(identitySchema.safeParse(ident({ facebook: "https://evil.com/facebook.com" })).success).toBe(false);
    expect(identitySchema.safeParse(ident({ facebook: "javascript:alert(1)" })).success).toBe(false);
    const ok = identitySchema.safeParse(ident({ facebook: "https://www.facebook.com/studio", instagram: "" }));
    expect(ok.success && ok.data.instagram).toBe(null);
  });
  it("announcement link must be allow-listed", () => {
    const base = { template: "bar", text: "خصم", link_kind: "page", link_offer_id: "", starts_on: "", ends_on: "", is_visible: true, dismissible: true };
    expect(announcementSchema.safeParse({ ...base, link_page: "admin" }).success).toBe(false);
    expect(announcementSchema.safeParse({ ...base, link_page: "offers" }).success).toBe(true);
  });
  it("section item_limit 1..12", () => {
    const s = { key: "works", title: "", intro: "", is_visible: true, featured_ids: [] };
    expect(sectionSchema.safeParse({ ...s, item_limit: "13" }).success).toBe(false);
    expect(sectionSchema.safeParse({ ...s, item_limit: "0" }).success).toBe(false);
    expect(sectionSchema.safeParse({ ...s, item_limit: "12" }).success).toBe(true);
    expect(sectionSchema.safeParse({ ...s, item_limit: "6", key: "stats", stat_value: "1250" }).data?.stat_value).toBe(1250);
    expect(sectionSchema.safeParse({ ...s, item_limit: "6", key: "stats", stat_value: "0" }).success).toBe(false);
  });
  it("slug suggestion and Hebron status", () => {
    expect(suggestSlug("Wedding  Photography!")).toBe("wedding-photography");
    const t = "2026-10-18";
    expect(visibleBadge({ is_visible: true, starts_on: null, ends_on: "2026-10-18" }, t).label).toBe("ظاهر الآن");
    expect(visibleBadge({ is_visible: true, starts_on: null, ends_on: "2026-10-17" }, t).label).toBe("منتهي");
    expect(visibleBadge({ is_visible: true, starts_on: "2026-10-19", ends_on: null }, t).label).toBe("مجدول");
    expect(visibleBadge({ is_visible: false, starts_on: null, ends_on: null }, t).label).toBe("مخفي");
  });
});
