import { asc, desc, eq } from "drizzle-orm";
import { countryLostDays, validateCountryAdjustment, type CountryAdjustment } from "../domain/capacity/highLevel";
import { countriesOf } from "../domain/organisation/baseCountry";
import * as t from "../infrastructure/db/schema";
import type { Db } from "../infrastructure/db/testDb";

// FR-22 (sean, 1 Dec 2026): high-level mode. The mode and the country adjustments are system-wide, so they live in the
// shared (Default) database; a team's FTE belongs to the project, like its default allocation.

export type CapacityMode = "High level" | "Detailed";
export type Result = { ok: true } | { ok: false; errors: string[] };

/** The system's capacity mode. No setting = Detailed (a new system, the demo). */
export async function getCapacityMode(shared: Db): Promise<CapacityMode> {
  const row = await shared.query.systemSettings.findFirst();
  return row?.capacityMode ?? "Detailed";
}

/** Decided 1 Dec 2026: Detailed mode is switched off for now, so only High level can be chosen. */
export async function setCapacityMode(shared: Db, actor: string, mode: CapacityMode): Promise<Result> {
  if (mode !== "High level") return { ok: false, errors: ["Detailed mode is switched off for now"] };
  const before = await getCapacityMode(shared);
  if (before === mode) return { ok: true };
  await shared.transaction(async (tx) => {
    await tx.insert(t.systemSettings).values({ id: 1, capacityMode: mode })
      .onConflictDoUpdate({ target: t.systemSettings.id, set: { capacityMode: mode } });
    await tx.insert(t.auditLog).values({ actor, entity: "system_settings", entityId: "1", action: "change", before: { capacityMode: before }, after: { capacityMode: mode } });
  });
  return { ok: true };
}

export interface CountryAdjustmentView extends CountryAdjustment {
  lostDays: number;
  factor: number;
}

/** Every country the system has (from its locations), A–Z, with its adjustment once saved. */
export async function listCountryAdjustments(shared: Db): Promise<{ country: string; adjustment: CountryAdjustmentView | null }[]> {
  const countries = countriesOf(await shared.select().from(t.locations));
  const saved = new Map((await shared.select().from(t.countryAdjustments)).map((r) => [r.country, r]));
  return countries.map((country) => {
    const row = saved.get(country);
    return { country, adjustment: row ? view(row) : null };
  });
}

/** The saved adjustment for one country, or null. */
export async function getCountryAdjustment(shared: Db, country: string | null): Promise<CountryAdjustment | null> {
  if (!country) return null;
  const row = await shared.query.countryAdjustments.findFirst({ where: eq(t.countryAdjustments.country, country) });
  return row ? view(row) : null;
}

/** Save a country's annual days lost and its monthly shares (as typed). Replaces what was there. */
export async function saveCountryAdjustment(
  shared: Db, actor: string,
  request: { country: string; publicHolidays: string; personalHolidays: string; sickDays: string; monthShares: string[] },
): Promise<Result> {
  const country = request.country.trim().toUpperCase();
  const countries = countriesOf(await shared.select().from(t.locations));
  if (!countries.includes(country)) return { ok: false, errors: [`Unknown country ${request.country.trim()}`] };
  const adjustment: CountryAdjustment = {
    publicHolidays: readNumber(request.publicHolidays),
    personalHolidays: readNumber(request.personalHolidays),
    sickDays: readNumber(request.sickDays),
    monthShares: request.monthShares.map((s) => readNumber(s) ?? Number.NaN),
  };
  const errors = validateCountryAdjustment(adjustment);
  if (errors.length) return { ok: false, errors };

  const row = {
    country,
    publicHolidays: adjustment.publicHolidays!, personalHolidays: adjustment.personalHolidays!, sickDays: adjustment.sickDays!,
    monthShares: adjustment.monthShares,
  };
  const before = await shared.query.countryAdjustments.findFirst({ where: eq(t.countryAdjustments.country, country) });
  await shared.transaction(async (tx) => {
    await tx.insert(t.countryAdjustments).values(row).onConflictDoUpdate({ target: t.countryAdjustments.country, set: row });
    await tx.insert(t.auditLog).values({ actor, entity: "country_adjustments", entityId: country, action: before ? "change" : "add", before: before ?? null, after: row });
  });
  return { ok: true };
}

/** Copy one country's annual days and monthly split to other countries, replacing theirs (sean, 1 Dec 2026). */
export async function copyCountryAdjustment(
  shared: Db, actor: string, request: { from: string; to: string[] },
): Promise<{ ok: true; count: number } | { ok: false; errors: string[] }> {
  const from = request.from.trim().toUpperCase();
  const source = await shared.query.countryAdjustments.findFirst({ where: eq(t.countryAdjustments.country, from) });
  if (!source) return { ok: false, errors: [`${from} has no settings to copy yet`] };
  const to = [...new Set(request.to.map((c) => c.trim().toUpperCase()).filter(Boolean))];
  if (!to.length) return { ok: false, errors: ["Tick at least one country to copy to"] };
  const countries = countriesOf(await shared.select().from(t.locations));
  const errors = [
    ...to.filter((c) => !countries.includes(c)).map((c) => `Unknown country ${c}`),
    ...(to.includes(from) ? [`${from} can't be copied to itself`] : []),
  ];
  if (errors.length) return { ok: false, errors };
  const before = new Map((await shared.select().from(t.countryAdjustments)).map((r) => [r.country, r]));
  await shared.transaction(async (tx) => {
    for (const country of to) {
      const row = { ...source, country };
      await tx.insert(t.countryAdjustments).values(row).onConflictDoUpdate({ target: t.countryAdjustments.country, set: row });
      await tx.insert(t.auditLog).values({ actor, entity: "country_adjustments", entityId: country, action: `copy from ${from}`, before: before.get(country) ?? null, after: row });
    }
  });
  return { ok: true, count: to.length };
}

/** A team's FTE history, newest first. */
export async function getTeamFte(db: Db, teamId: string) {
  return db.select().from(t.teamFte).where(eq(t.teamFte.teamId, teamId)).orderBy(desc(t.teamFte.effectiveFrom), desc(t.teamFte.id));
}

/** The FTE that applies on a day: the latest one from that day or before; null when none has started. */
export function fteOn(history: { effectiveFrom: string; fte: number }[], day: string): number | null {
  const applies = history.filter((h) => h.effectiveFrom <= day).sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  return applies[0]?.fte ?? null;
}

/** Set a team's FTE from a date (decided 1 Dec 2026: set once with an effective date, not per sprint). */
export async function setTeamFte(
  db: Db, actor: string, request: { teamId: string; effectiveFrom: string; fte: string; reason: string },
): Promise<Result> {
  const team = await db.query.teams.findFirst({ where: eq(t.teams.id, request.teamId) });
  if (!team) return { ok: false, errors: [`Unknown team ${request.teamId}`] };
  const errors: string[] = [];
  const effectiveFrom = request.effectiveFrom.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(effectiveFrom)) errors.push("Effective from is needed");
  const fte = readNumber(request.fte);
  if (fte === null || !(fte > 0) || fte > 10000) errors.push("FTE must be a number above 0");
  if (errors.length) return { ok: false, errors };
  const row = { teamId: team.id, effectiveFrom, fte: fte!, reason: request.reason.trim() || null };
  await db.transaction(async (tx) => {
    await tx.insert(t.teamFte).values(row);
    await tx.insert(t.auditLog).values({ actor, entity: "team_fte", entityId: team.id, action: "add", before: null, after: row });
  });
  return { ok: true };
}

/** FTE for every team, as of a day (for lists). */
export async function ftesOn(db: Db, day: string): Promise<Map<string, number | null>> {
  const rows = await db.select().from(t.teamFte).orderBy(asc(t.teamFte.effectiveFrom));
  const byTeam = new Map<string, { effectiveFrom: string; fte: number }[]>();
  for (const r of rows) byTeam.set(r.teamId, [...(byTeam.get(r.teamId) ?? []), r]);
  return new Map([...byTeam].map(([team, history]) => [team, fteOn(history, day)]));
}

function view(row: typeof t.countryAdjustments.$inferSelect): CountryAdjustmentView {
  const adjustment = { publicHolidays: row.publicHolidays, personalHolidays: row.personalHolidays, sickDays: row.sickDays, monthShares: row.monthShares };
  const { days, factor } = countryLostDays(adjustment);
  return { ...adjustment, lostDays: days, factor };
}

function readNumber(raw: string | null | undefined): number | null {
  const text = (raw ?? "").trim().replace(/%$/, "");
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}
