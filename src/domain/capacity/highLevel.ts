import { splitCapacity, type ResolvedAllocation } from "./allocation";
import type { TeamCapacity } from "./teamCapacity";
import { eachDay, isWeekday, type DateRange, type IsoDate } from "./workingWindow";

// FR-22 (sean, 1 Dec 2026): high-level mode. A team's capacity comes from an FTE entered for the team (not its
// members), reduced by its country's adjustment: the year's public holidays + personal holidays + sick days, out of
// 261 working days, shared out across the months (shares total 100%). Pure.

export const WORKING_DAYS_A_YEAR = 261;

export interface AnnualDaysLost {
  publicHolidays: number | null;
  personalHolidays: number | null;
  sickDays: number | null;
}

/** A country's adjustment: the annual days lost, and each month's share of them (January first, in %, total 100). */
export interface CountryAdjustment extends AnnualDaysLost {
  monthShares: number[];
}

/** The days lost in a year and the adjustment factor (days ÷ 261), e.g. 45 days → 0.172 (17.2%). */
export function countryLostDays(annual: AnnualDaysLost): { days: number; factor: number } {
  const days = (annual.publicHolidays ?? 0) + (annual.personalHolidays ?? 0) + (annual.sickDays ?? 0);
  return { days, factor: days / WORKING_DAYS_A_YEAR };
}

/** Twelve equal shares, 100% ÷ 12 each: where every country starts. */
export function evenMonthShares(): number[] {
  return Array.from({ length: 12 }, () => 100 / 12);
}

/** What is wrong with a country's adjustment, in words; empty when it can be saved. */
export function validateCountryAdjustment(adjustment: CountryAdjustment): string[] {
  const errors: string[] = [];
  const days = [["Public holidays", adjustment.publicHolidays], ["Personal holidays", adjustment.personalHolidays], ["Sick days", adjustment.sickDays]] as const;
  for (const [label, value] of days) {
    if (value === null || !Number.isFinite(value) || value < 0 || value > WORKING_DAYS_A_YEAR) {
      errors.push(`${label} must be a number of days from 0 to ${WORKING_DAYS_A_YEAR}`);
    }
  }
  if (countryLostDays(adjustment).days > WORKING_DAYS_A_YEAR) {
    errors.push(`Public holidays + personal holidays + sick days must be at most ${WORKING_DAYS_A_YEAR} days`);
  }
  const shares = adjustment.monthShares;
  if (shares.length !== 12 || shares.some((s) => !Number.isFinite(s))) {
    errors.push("Every month needs a percentage");
  } else if (shares.some((s) => s < 0)) {
    errors.push("Each monthly percentage must be 0 or more");
  } else {
    const total = shares.reduce((a, b) => a + b, 0);
    if (Math.abs(total - 100) > 0.01) errors.push(`The monthly percentages must add up to 100% (they add up to ${round(total)}%)`);
  }
  return errors;
}

/**
 * A team's capacity for a period in high-level mode: FTE × each working day, less that month's share of the year's
 * lost days spread over the month's working days. No FTE = no capacity; no adjustment = nothing taken off.
 * Returns the same shape as the detailed engine, so every page can show it.
 */
export function highLevelCapacity(input: {
  fte: number | null;
  period: DateRange;
  adjustment: CountryAdjustment | null;
  allocation: Pick<ResolvedAllocation, "overhead" | "contingency" | "split">;
}): TeamCapacity {
  const fte = input.fte ?? 0;
  const days = eachDay(input.period).filter(isWeekday);
  const lostPerDay = (day: IsoDate) => {
    if (!input.adjustment) return 0;
    const month = Number(day.slice(5, 7));
    const lostInMonth = (countryLostDays(input.adjustment).days * (input.adjustment.monthShares[month - 1] ?? 0)) / 100;
    return lostInMonth / weekdaysInMonth(day);
  };
  const scheduledDays = fte * days.length;
  const holidayDeduction = days.reduce((sum, day) => sum + fte * lostPerDay(day), 0);
  const calendarAvailableDays = scheduledDays - holidayDeduction;
  return {
    headcount: 0,
    capacityReadyPeople: 0,
    allocatedFte: fte,
    scheduledDays,
    holidayDeduction,
    calendarAvailableDays,
    ...splitCapacity(calendarAvailableDays, input.allocation),
    members: [],
  };
}

function weekdaysInMonth(day: IsoDate): number {
  const [year, month] = day.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const start = `${day.slice(0, 7)}-01`;
  const end = `${day.slice(0, 7)}-${String(last).padStart(2, "0")}`;
  return eachDay({ start, end }).filter(isWeekday).length;
}

const round = (n: number) => Math.round(n * 100) / 100;
