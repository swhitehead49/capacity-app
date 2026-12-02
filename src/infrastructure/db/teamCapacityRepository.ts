import { and, desc, eq, gte, inArray, isNull, lte, or } from "drizzle-orm";
import { resolveAllocation, type AllocationSetting } from "../../domain/capacity/allocation";
import type { AvailabilityMode } from "../../domain/capacity/availability";
import type { Member, TeamCapacityInput } from "../../domain/capacity/teamCapacity";
import * as t from "./schema";
import type { Db } from "./testDb";

/**
 * Reads everything the capacity engine needs for one team and period from the database,
 * and turns it into the plain shape the domain expects. No calculation happens here.
 * Country holiday calendars are shared by all projects (sean, 15 Nov 2026), so they are read
 * from `holidayDb` (the top level); everything else comes from the project's own `db`.
 */
export async function loadTeamCapacityInput(
  db: Db,
  query: { teamId: string; periodId: string; mode: AvailabilityMode },
  holidayDb: Db = db,
): Promise<TeamCapacityInput> {
  const inputs = await loadTeamCapacityInputs(db, { teamId: query.teamId, periodIds: [query.periodId], mode: query.mode }, holidayDb);
  return inputs.get(query.periodId)!;
}

/**
 * The same for many periods of one team at once (sean, 2 Dec 2026: the planner and summary went slow once they showed
 * every sprint to the end of the calendar). It reads the team's data once, with a fixed handful of queries, however
 * many periods are asked for, then picks out each period's part in memory.
 */
export async function loadTeamCapacityInputs(
  db: Db,
  query: { teamId: string; periodIds: string[]; mode: AvailabilityMode },
  holidayDb: Db = db,
): Promise<Map<string, TeamCapacityInput>> {
  const result = new Map<string, TeamCapacityInput>();
  if (!query.periodIds.length) return result;
  const periods = await db.select().from(t.planningPeriods).where(inArray(t.planningPeriods.id, query.periodIds));
  const missing = query.periodIds.find((id) => !periods.some((p) => p.id === id));
  if (missing) throw new Error(`Unknown planning period ${missing}`);
  const first = periods.reduce((min, p) => (p.startDate < min ? p.startDate : min), periods[0]!.startDate);
  const last = periods.reduce((max, p) => (p.endDate > max ? p.endDate : max), periods[0]!.endDate);

  // All of the team's assignments; each period keeps the ones that overlap it (an empty date means open-ended).
  const allRows = await db
    .select()
    .from(t.assignments)
    .innerJoin(t.people, eq(t.assignments.personEmail, t.people.email))
    .leftJoin(t.locations, eq(t.people.locationCode, t.locations.code))
    .where(and(
      eq(t.assignments.teamId, query.teamId),
      or(isNull(t.assignments.startDate), lte(t.assignments.startDate, last)),
      or(isNull(t.assignments.endDate), gte(t.assignments.endDate, first)),
    ));

  const allEmails = [...new Set(allRows.map((r) => r.people.email))];
  const absenceRows = allEmails.length
    ? await db.select().from(t.absences).where(inArray(t.absences.personEmail, allEmails))
    : [];
  const allCountries = [...new Set(allRows.flatMap((r) => (r.locations ? [r.locations.country] : [])))];
  const allRegions = [...new Set(allRows.flatMap((r) => (r.locations ? [r.locations.code] : [])))];
  const allHolidays = allCountries.length
    ? await holidayDb.select().from(t.publicHolidays).where(and(
        inArray(t.publicHolidays.country, allCountries),
        gte(t.publicHolidays.date, first),
        lte(t.publicHolidays.date, last),
      ))
    : [];
  const calendars = await holidayDb.select().from(t.holidayCalendars);
  const allForecasts = allRegions.length
    ? await db.select().from(t.availabilityForecasts).where(inArray(t.availabilityForecasts.locationCode, allRegions))
    : [];
  const settings = await db.select().from(t.allocationSettings)
    .where(and(eq(t.allocationSettings.teamId, query.teamId), eq(t.allocationSettings.status, "Active")));

  for (const period of periods) {
    const range = { start: period.startDate, end: period.endDate };
    const rows = allRows.filter(({ assignments: a }) =>
      (a.startDate === null || a.startDate <= range.end) && (a.endDate === null || a.endDate >= range.start));
    const members: Member[] = rows.map(({ assignments: a, people: p, locations: loc }) => ({
      id: p.email,
      active: p.active,
      location: loc ? { country: loc.country, region: loc.code } : null,
      contractedHours: p.contractedHours,
      standardHours: loc?.standardHours ?? null,
      teamAllocation: a.teamAllocation,
      employment: { start: later(p.employmentStart, a.startDate), end: earlier(p.employmentEnd, a.endDate) },
      absences: absenceRows
        .filter((ab) => ab.personEmail === p.email)
        .map((ab) => ({ start: ab.startDate, end: ab.endDate, dayFraction: ab.dayFraction, status: ab.status })),
    }));
    const countries = new Set(rows.flatMap((r) => (r.locations ? [r.locations.country] : [])));
    const regions = new Set(rows.flatMap((r) => (r.locations ? [r.locations.code] : [])));
    const holidays = allHolidays.filter((h) => countries.has(h.country) && h.date >= range.start && h.date <= range.end);
    const forecasts = allForecasts.filter((f) => regions.has(f.locationCode));

    result.set(period.id, {
      period: range,
      mode: query.mode,
      members,
      holidays: holidays.map((h) => ({ date: h.date, country: h.country, regions: h.regions, name: h.name })),
      holidayCalendarsLoaded: calendars.map((c) => `${c.country}:${c.year}`),
      forecasts: forecasts.map((f) => ({ region: f.locationCode, month: f.month, availability: f.availability })),
      allocation: allocationFor(settings, period),
    });
  }
  return result;
}

/** The allocation for a period from the team's Active settings: its sprint override, quarter override and team default. */
function allocationFor(settings: (typeof t.allocationSettings.$inferSelect)[], period: typeof t.planningPeriods.$inferSelect) {
  const quarterId = period.type === "Quarter" ? period.id : period.parentPeriodId;
  const teamDefault = settings
    .filter((s) => s.level === "Team default" && s.effectiveFrom !== null && s.effectiveFrom <= period.startDate)
    .sort((a, b) => (b.effectiveFrom ?? "").localeCompare(a.effectiveFrom ?? ""))[0];
  const quarter = quarterId ? settings.find((s) => s.level === "Quarter override" && s.periodId === quarterId) : undefined;
  const sprint = period.type === "Sprint" ? settings.find((s) => s.level === "Sprint override" && s.periodId === period.id) : undefined;
  return resolveAllocation({ teamDefault: toSetting(teamDefault), quarter: toSetting(quarter), sprint: toSetting(sprint) });
}

/** The team default in force on a date: the latest Active one already effective. */
export async function findTeamDefault(db: Db, teamId: string, date: string) {
  const settings = t.allocationSettings;
  const [row] = await db.select().from(settings)
    .where(and(
      eq(settings.teamId, teamId), eq(settings.level, "Team default"),
      eq(settings.status, "Active"), lte(settings.effectiveFrom, date),
    ))
    .orderBy(desc(settings.effectiveFrom))
    .limit(1);
  return row;
}

function toSetting(row?: typeof t.allocationSettings.$inferSelect): AllocationSetting | undefined {
  if (!row) return undefined;
  return {
    status: row.status,
    overhead: row.overhead,
    contingency: row.contingency,
    split: { run: row.run, fix: row.fix, sustain: row.sustain, change: row.change, enabling: row.enabling },
  };
}

function later(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a > b ? a : b;
}

function earlier(a: string | null, b: string | null): string | null {
  if (!a) return b;
  if (!b) return a;
  return a < b ? a : b;
}
