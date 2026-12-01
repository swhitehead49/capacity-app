import { describe, expect, it } from "vitest";
import { countryLostDays, evenMonthShares, highLevelCapacity, validateCountryAdjustment, WORKING_DAYS_A_YEAR } from "./highLevel";

// FR-22 (sean, 1 Dec 2026): high-level mode. A team's capacity comes from its entered FTE, reduced by its country's
// adjustment: annual public holidays + personal holidays + sick days over 261 working days, shared out by month.
const de = { publicHolidays: 10, personalHolidays: 30, sickDays: 5 };
const allocation = { overhead: 0.2, contingency: 0, split: { run: 0.4, fix: 0, sustain: 0.16, change: 0.24, enabling: 0 } };

describe("the country adjustment factor", () => {
  it("adds the three annual numbers and divides by the 261 working days in a year", () => {
    expect(WORKING_DAYS_A_YEAR).toBe(261);
    const lost = countryLostDays(de);
    expect(lost.days).toBe(45);
    expect(lost.factor).toBeCloseTo(0.1724, 4); // 17.2%
  });

  it("starts every month at an equal share (100% ÷ 12)", () => {
    const shares = evenMonthShares();
    expect(shares).toHaveLength(12);
    expect(shares.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 9);
    expect(shares[0]).toBeCloseTo(8.333, 3);
  });

  it("checks the annual days and that the monthly percentages add up to 100", () => {
    expect(validateCountryAdjustment({ ...de, monthShares: evenMonthShares() })).toEqual([]);
    const shares = [20, ...Array(11).fill(8)]; // 108
    expect(validateCountryAdjustment({ ...de, monthShares: shares })).toEqual(["The monthly percentages must add up to 100% (they add up to 108%)"]);
    expect(validateCountryAdjustment({ publicHolidays: -1, personalHolidays: 30, sickDays: null, monthShares: evenMonthShares() })).toEqual([
      "Public holidays must be a number of days from 0 to 261",
      "Sick days must be a number of days from 0 to 261",
    ]);
    expect(validateCountryAdjustment({ publicHolidays: 200, personalHolidays: 50, sickDays: 20, monthShares: evenMonthShares() }))
      .toEqual(["Public holidays + personal holidays + sick days must be at most 261 days"]);
    expect(validateCountryAdjustment({ ...de, monthShares: [-5, 105, ...Array(10).fill(0)] })).toEqual(["Each monthly percentage must be 0 or more"]);
  });
});

describe("highLevelCapacity", () => {
  // S003: Mon 23 Nov – Fri 4 Dec 2026 (6 weekdays in Nov, 4 in Dec). November 2026 has 21 weekdays, December 23.
  it("the plan's worked example: 8.5 FTE over 10 November days, November losing 3.75 of its 21 working days", () => {
    const result = highLevelCapacity({
      fte: 8.5, period: { start: "2026-11-02", end: "2026-11-13" }, adjustment: { ...de, monthShares: evenMonthShares() }, allocation,
    });
    expect(result.allocatedFte).toBe(8.5);
    expect(result.scheduledDays).toBeCloseTo(85, 9);
    expect(result.calendarAvailableDays).toBeCloseTo(85 * (1 - 3.75 / 21), 9); // 69.82
    expect(result.holidayDeduction).toBeCloseTo(85 * 3.75 / 21, 9);
    expect(result.run).toBeCloseTo(result.calendarAvailableDays * 0.4, 9); // the usual split, as today
    expect(result.members).toEqual([]);
  });

  it("a sprint that crosses two months uses each month's own share, day by day", () => {
    const shares = evenMonthShares();
    shares[11] = 0; shares[10] = 2 * 100 / 12; // nobody is away in December; November takes its share
    const result = highLevelCapacity({
      fte: 1, period: { start: "2026-11-23", end: "2026-12-04" }, adjustment: { ...de, monthShares: shares }, allocation,
    });
    const novemberLoss = (45 * (2 * 100 / 12)) / 100 / 21; // per November working day
    expect(result.scheduledDays).toBe(10);
    expect(result.calendarAvailableDays).toBeCloseTo(6 * (1 - novemberLoss) + 4, 9);
  });

  it("without an FTE or a country adjustment the team has no capacity yet", () => {
    const period = { start: "2026-11-02", end: "2026-11-13" };
    expect(highLevelCapacity({ fte: null, period, adjustment: { ...de, monthShares: evenMonthShares() }, allocation }).calendarAvailableDays).toBe(0);
    const noCountry = highLevelCapacity({ fte: 2, period, adjustment: null, allocation });
    expect(noCountry.scheduledDays).toBe(20);
    expect(noCountry.calendarAvailableDays).toBe(20); // no adjustment: flagged elsewhere, not guessed
  });
});
