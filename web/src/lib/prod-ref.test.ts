import { describe, expect, it } from "vitest";
import { isProdUrl, PREVIOUS_REFS, PROD_REF, PROD_SUPABASE_URL } from "../../scripts/lib/prod-ref.mjs";
import { EXPECTED_REF, FORBIDDEN_REFS } from "../../scripts/staging-lib.mjs";

describe("production project ref (scripts/lib/prod-ref.mjs)", () => {
  it("names the live project and keeps earlier projects forbidden", () => {
    expect(PROD_REF).toBe("yoaezarzpcpygsacinkr");
    expect(PREVIOUS_REFS).toEqual(["dyuixzxmmeiypvawzmty", "peufggxvklpnaytyklgg"]);
    expect(PREVIOUS_REFS).not.toContain(PROD_REF);
  });
  it("is the single source for the staging scripts", () => {
    expect(EXPECTED_REF).toBe(PROD_REF);
    expect(FORBIDDEN_REFS).toEqual(PREVIOUS_REFS);
  });
  it("isProdUrl accepts only the exact production URL", () => {
    expect(isProdUrl(PROD_SUPABASE_URL)).toBe(true);
    expect(isProdUrl(PROD_SUPABASE_URL + "/")).toBe(true);
    for (const u of [
      null, "", "not a url",
      "https://dyuixzxmmeiypvawzmty.supabase.co",
      `http://${PROD_REF}.supabase.co`,
      `https://${PROD_REF}.supabase.co.evil.example`,
      `https://evil.example/${PROD_REF}.supabase.co`,
      `https://${PROD_REF}.supabase.co/rest/v1`,
      "http://127.0.0.1:54321",
    ]) expect(isProdUrl(u), String(u)).toBe(false);
  });
});
