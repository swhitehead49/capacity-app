import { validateAllocation } from "../capacity/allocation";

// FR-18x (sean, 22 Nov 2026): a team imported from the template can bring its own starting allocation (the % columns),
// which becomes its first Active team default in every project, instead of the standard allocation.

export interface StartingAllocation {
  overhead: number;
  contingency: number;
  split: { run: number; fix: number; sustain: number; change: number; enabling: number };
}

/** The template's % columns, in order, with their headings. */
export const PCT_COLUMNS = [
  ["overhead", "Organisational_Pct"], ["contingency", "Unplanned_Pct"], ["run", "Maintenance_Pct"], ["fix", "Fix_Pct"],
  ["sustain", "Technical_Improvements_Pct"], ["change", "Change_Pct"], ["enabling", "Enabling_Training_Pct"],
] as const;

export type PctField = (typeof PCT_COLUMNS)[number][0];

/** The reason saved on a default that came from the import; projects look for it when they copy the team. */
export const IMPORTED_REASON = "Imported starting allocation";

/**
 * Reads the % cells (e.g. "20" or "20%"). All blank = none (the team takes the standard). Once any is filled,
 * a blank one counts as 0%, and together they must add up to 100% (BR-01, one 100%).
 */
export function readStartingAllocation(cells: Record<PctField, string>): { allocation?: StartingAllocation; errors: string[] } {
  if (PCT_COLUMNS.every(([field]) => cells[field].trim() === "")) return { errors: [] };
  const errors: string[] = [];
  const typed = {} as Record<PctField, number>;
  for (const [field, heading] of PCT_COLUMNS) {
    // "20", "20%", "12.5" or "12,5" (a comma decimal)
    const raw = cells[field].trim().replace(/%$/, "").trim().replace(/^(-?\d+),(\d+)$/, "$1.$2");
    const n = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(n)) errors.push(`${heading} must be a number`);
    typed[field] = n;
  }
  if (errors.length) return { errors };
  // sean, 2 Dec 2026: cells formatted as % in Excel can be saved as fractions (0.2 for 20%). When every value is 1 or
  // less and they add up to 1, they are fractions; whole numbers would add up to only 1%.
  const sum = Object.values(typed).reduce((a, b) => a + b, 0);
  const fractions = Object.values(typed).every((n) => n <= 1) && Math.abs(sum - 1) < 0.0001;
  // Keep Excel's precision (33.3333333333333 stays a third), only dropping floating-point dust.
  const value = Object.fromEntries(Object.entries(typed).map(([k, n]) => [k, clean(fractions ? n : n / 100)])) as Record<PctField, number>;
  const allocation: StartingAllocation = {
    overhead: value.overhead, contingency: value.contingency,
    // Run and Fix are one type now, Maintenance (sean, 26 Nov 2026): an old file's Fix_Pct is added into it.
    split: { run: clean(value.run + value.fix), fix: 0, sustain: value.sustain, change: value.change, enabling: value.enabling },
  };
  const problems = validateAllocation(allocation);
  return problems.length ? { errors: problems } : { allocation, errors: [] };
}

/** 0.30000000000000004 → 0.3; keeps up to 10 decimal places. */
function clean(n: number): number {
  return Math.round(n * 1e10) / 1e10;
}
