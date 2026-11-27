import { describe, expect, it } from "vitest";
import { showDate, showDateTime } from "./dates";

// FR-21 (sean, 27 Nov 2026): every date in the app is shown as dd/mm/yyyy.
describe("showDate", () => {
  it("shows a YYYY-MM-DD date as dd/mm/yyyy, with leading zeros", () => {
    expect(showDate("2026-11-30")).toBe("30/11/2026");
    expect(showDate("2027-01-04")).toBe("04/01/2027");
  });
  it("leaves a blank date blank", () => {
    expect(showDate(null)).toBe("");
    expect(showDate(undefined)).toBe("");
  });
});

describe("showDateTime", () => {
  it("shows a moment as dd/mm/yyyy hh:mm, UK time", () => {
    expect(showDateTime(new Date("2026-11-27T14:05:00Z"))).toBe("27/11/2026 14:05");
    expect(showDateTime(new Date("2026-07-01T08:30:00Z"))).toBe("01/07/2026 09:30"); // summer time
  });
});
