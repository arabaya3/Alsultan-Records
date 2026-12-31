import { describe, expect, it } from "vitest";
import {
  currentStatusValue,
  fallbackRows,
  formatEquipment,
  moveRow,
  optionLabel,
  optionLabelSchema,
  parseEquipment,
  resolveStatus,
  selectOptions,
  statusLabel,
  statusSelectOptions,
  type OptionRow,
} from "./lists";

const row = (p: Partial<OptionRow> & Pick<OptionRow, "id" | "value">): OptionRow => ({
  list_key: "city",
  label: p.value,
  grp: null,
  sort: 0,
  active: true,
  base_status: null,
  ...p,
});

const STATUS: OptionRow[] = [
  row({ id: "b1", list_key: "event_status", value: "planned", label: "مخطط", base_status: "planned", sort: 10 }),
  row({ id: "b2", list_key: "event_status", value: "editing", label: "قيد المونتاج", base_status: "editing", sort: 30 }),
  row({ id: "c1", list_key: "event_status", value: "بانتظار الألبوم", base_status: "editing", sort: 35 }),
  row({ id: "c2", list_key: "event_status", value: "قديمة", base_status: "planned", sort: 40, active: false }),
];

describe("selectOptions", () => {
  const rows = [row({ id: "1", value: "جنين", sort: 1 }), row({ id: "2", value: "ميثلون", sort: 2 }), row({ id: "3", value: "مخفية", sort: 3, active: false })];
  it("lists active rows in order", () => {
    expect(selectOptions(rows).map((o) => o.value)).toEqual(["جنين", "ميثلون"]);
  });
  it("keeps a hidden current value selectable", () => {
    expect(selectOptions(rows, "مخفية").map((o) => o.value)).toEqual(["جنين", "ميثلون", "مخفية"]);
  });
  it("keeps a free-text value that was never in the list", () => {
    expect(selectOptions(rows, "Haifa").at(-1)).toEqual({ value: "Haifa", label: "Haifa", grp: null });
  });
  it("does not duplicate a current value that is listed", () => {
    expect(selectOptions(rows, "جنين")).toHaveLength(2);
  });
});

describe("optionLabel", () => {
  it("uses the renamed label, then the fixed label, then the value", () => {
    expect(optionLabel([row({ id: "t", list_key: "event_type", value: "wedding", label: "زفاف" })], "wedding")).toBe("زفاف");
    expect(optionLabel([], "engagement")).toBe("خطوبة");
    expect(optionLabel([], "حفلة")).toBe("حفلة");
    expect(optionLabel([], null)).toBe("—");
  });
});

describe("status", () => {
  it("base stages keep their enum value, custom statuses use opt:<id>", () => {
    expect(statusSelectOptions(STATUS).map((o) => o.value)).toEqual(["planned", "editing", "opt:c1"]);
  });
  it("resolves a base stage", () => {
    expect(resolveStatus("editing", STATUS)).toEqual({ status: "editing", status_option_id: null });
  });
  it("maps a custom status to its base stage", () => {
    expect(resolveStatus("opt:c1", STATUS)).toEqual({ status: "editing", status_option_id: "c1" });
  });
  it("a base row picked by id stores no option", () => {
    expect(resolveStatus("opt:b1", STATUS)).toEqual({ status: "planned", status_option_id: null });
  });
  it("refuses unknown values", () => {
    expect(resolveStatus("nope", STATUS)).toBeNull();
    expect(resolveStatus("opt:missing", STATUS)).toBeNull();
  });
  it("labels: custom first, then the renamed base, then the fixed label", () => {
    expect(statusLabel(STATUS, { status: "editing", status_option_id: "c1" })).toBe("بانتظار الألبوم");
    expect(statusLabel(STATUS, { status: "editing" })).toBe("قيد المونتاج");
    expect(statusLabel([], { status: "delivered" })).toBe("تم التسليم");
  });
  it("a hidden custom status in use stays in the select", () => {
    const cur = { status: "planned" as const, status_option_id: "c2" };
    expect(currentStatusValue(cur)).toBe("opt:c2");
    expect(statusSelectOptions(STATUS, cur).at(-1)).toEqual({ value: "opt:c2", label: "قديمة" });
  });
  it("fallback has the five base stages", () => {
    expect(fallbackRows("event_status").map((r) => r.base_status)).toEqual(["planned", "shooting", "editing", "delivered", "archived"]);
  });
});

describe("equipment text", () => {
  it("formats and parses back", () => {
    const t = formatEquipment([{ label: "كاميرا صور", qty: 2 }, { label: "سماعة", qty: 1 }]);
    expect(t).toBe("كاميرا صور ×2، سماعة ×1");
    expect(parseEquipment(t)).toEqual([{ label: "كاميرا صور", qty: 2 }, { label: "سماعة", qty: 1 }]);
  });
  it("nothing chosen is null", () => {
    expect(formatEquipment([])).toBeNull();
    expect(parseEquipment("")).toEqual([]);
  });
  it("old free text is not parsed (kept as is)", () => {
    expect(parseEquipment("كاميرتا فيديو وكاميرا صور")).toBeNull();
    expect(parseEquipment("كاميرتان صور، كاميرتا رونين")).toBeNull();
  });
  it("caps the quantity at 9", () => {
    expect(formatEquipment([{ label: "سماعة", qty: 40 }])).toBe("سماعة ×9");
  });
});

describe("optionLabelSchema", () => {
  it("trims and bounds", () => {
    expect(optionLabelSchema.parse("  طمون ")).toBe("طمون");
    expect(optionLabelSchema.safeParse(" ").success).toBe(false);
    expect(optionLabelSchema.safeParse("x".repeat(121)).success).toBe(false);
  });
});

describe("moveRow", () => {
  const rows = [row({ id: "a", value: "a", sort: 10 }), row({ id: "b", value: "b", sort: 20 }), row({ id: "c", value: "c", sort: 30 })];
  it("swaps two distinct sort numbers", () => {
    expect(moveRow(rows, "b", "up")).toEqual([{ id: "b", sort: 10 }, { id: "a", sort: 20 }]);
  });
  it("is null at the edges", () => {
    expect(moveRow(rows, "a", "up")).toBeNull();
    expect(moveRow(rows, "c", "down")).toBeNull();
  });
  it("renumbers when numbers are equal", () => {
    const eq = rows.map((r) => ({ ...r, sort: 0 }));
    const out = moveRow(eq, "a", "down")!;
    expect(out.find((x) => x.id === "b")?.sort).toBe(10);
    expect(out.find((x) => x.id === "a")?.sort).toBe(20);
  });
});
