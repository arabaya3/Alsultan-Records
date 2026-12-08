import { describe, expect, it } from "vitest";
import { countScans, peopleStatus, scanErrorText, type PeopleCounts } from "./status";

const base: PeopleCounts = { grouping: true, pending: 0, processing: 0, done: 0, failed: 0, retrying: 0, drafts: 0, people: 0 };

describe("peopleStatus", () => {
  it("is off until grouping is turned on", () => {
    expect(peopleStatus({ ...base, grouping: false })).toBe("off");
  });
  it("waits, then analyses", () => {
    expect(peopleStatus({ ...base, pending: 40 })).toBe("waiting");
    expect(peopleStatus({ ...base, pending: 30, processing: 1, done: 9 })).toBe("analysing");
    expect(peopleStatus({ ...base, pending: 30, done: 10 })).toBe("analysing");
    expect(peopleStatus({ ...base, retrying: 2, done: 38 })).toBe("analysing");
  });
  it("needs review while a group is a draft, and is ready after", () => {
    expect(peopleStatus({ ...base, done: 40, drafts: 3, people: 5 })).toBe("review");
    expect(peopleStatus({ ...base, done: 40, people: 5 })).toBe("ready");
    expect(peopleStatus({ ...base, done: 40 })).toBe("ready"); // an album without faces is finished, not failed
  });
  it("fails only when nothing could be analysed; single failures do not block the review", () => {
    expect(peopleStatus({ ...base, failed: 40 })).toBe("failed");
    expect(peopleStatus({ ...base, failed: 2, done: 38, drafts: 1, people: 1 })).toBe("review");
  });
  it("keeps showing reviewed groups after grouping is turned off", () => {
    expect(peopleStatus({ ...base, grouping: false, done: 40, people: 4 })).toBe("ready");
    expect(peopleStatus({ ...base, grouping: false, pending: 5, done: 35, people: 4, drafts: 1 })).toBe("review");
  });
});

describe("countScans / scanErrorText", () => {
  it("separates failures that will be retried from final ones", () => {
    expect(countScans([{ status: "pending", attempts: 0 }, { status: "failed", attempts: 1 }, { status: "failed", attempts: 3 }, { status: "done", attempts: 1 }, { status: "processing", attempts: 1 }])).toEqual({
      pending: 1, processing: 1, done: 1, failed: 1, retrying: 1,
    });
  });
  it("never shows a raw worker message", () => {
    expect(scanErrorText("face model could not be loaded: ENOENT /var/task/x")).not.toMatch(/ENOENT|var/);
    expect(scanErrorText(null)).toBe("تعذّر التحليل");
  });
});
