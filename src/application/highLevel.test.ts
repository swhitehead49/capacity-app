import { beforeEach, describe, expect, it } from "vitest";
import { evenMonthShares } from "../domain/capacity/highLevel";
import { seedDrgw } from "../infrastructure/db/fixtures";
import * as t from "../infrastructure/db/schema";
import { createTestDb, type Db } from "../infrastructure/db/testDb";
import { getTeamPlan } from "./getTeamPlan";
import {
  copyCountryAdjustment, fteOn, getCapacityMode, getTeamFte, listCountryAdjustments, saveCountryAdjustment, setCapacityMode, setTeamFte,
} from "./highLevel";

// FR-22 (sean, 1 Dec 2026): high-level mode. Decided 1 Dec: the mode is system-wide (Admin, Reference data), Detailed
// is switched off for now; a team's FTE is set from a date; each country's annual days are set once; a team uses its
// Base location's country; Unplanned and the rest of the split still apply.

const actor = "Capacity Admin";
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await seedDrgw(db); // T017 DRGW, based in DE; sprint S001 = 26 Oct – 8 Nov 2026
});

const de = { country: "DE", publicHolidays: "10", personalHolidays: "30", sickDays: "5", monthShares: evenMonthShares().map(String) };

describe("the capacity mode", () => {
  it("is Detailed until set; the Admin can switch to High level but not back while Detailed is switched off", async () => {
    expect(await getCapacityMode(db)).toBe("Detailed");
    expect(await setCapacityMode(db, actor, "High level")).toEqual({ ok: true });
    expect(await getCapacityMode(db)).toBe("High level");
    expect(await setCapacityMode(db, actor, "Detailed")).toEqual({ ok: false, errors: ["Detailed mode is switched off for now"] });
    expect((await db.select().from(t.auditLog)).at(-1)).toMatchObject({ entity: "system_settings", action: "change", after: { capacityMode: "High level" } });
  });
});

describe("country adjustments", () => {
  it("lists every country the system has, with its adjustment once saved", async () => {
    expect(await listCountryAdjustments(db)).toEqual([{ country: "DE", adjustment: null }]);
    expect(await saveCountryAdjustment(db, actor, de)).toEqual({ ok: true });
    const [row] = await listCountryAdjustments(db);
    expect(row?.adjustment).toMatchObject({ publicHolidays: 10, personalHolidays: 30, sickDays: 5, lostDays: 45 });
    expect(row?.adjustment?.factor).toBeCloseTo(0.1724, 4);
    expect(row?.adjustment?.monthShares).toHaveLength(12);
  });

  it("saving again replaces it, and logs before and after", async () => {
    await saveCountryAdjustment(db, actor, de);
    await saveCountryAdjustment(db, actor, { ...de, sickDays: "8" });
    expect((await listCountryAdjustments(db))[0]?.adjustment?.sickDays).toBe(8);
    expect((await db.select().from(t.auditLog)).at(-1)).toMatchObject({ entity: "country_adjustments", entityId: "DE", action: "change" });
  });

  it("refuses an unknown country, blanks and monthly percentages that don't add up to 100", async () => {
    expect(await saveCountryAdjustment(db, actor, { ...de, country: "XX" })).toEqual({ ok: false, errors: ["Unknown country XX"] });
    const result = await saveCountryAdjustment(db, actor, { ...de, sickDays: "", monthShares: ["20", ...Array(11).fill("8")] });
    expect(result).toEqual({ ok: false, errors: [
      "Sick days must be a number of days from 0 to 261",
      "The monthly percentages must add up to 100% (they add up to 108%)",
    ] });
    expect(await db.select().from(t.countryAdjustments)).toHaveLength(0);
  });
});

describe("copy a country's settings to other countries (sean, 1 Dec 2026)", () => {
  beforeEach(async () => {
    await db.insert(t.locations).values([
      { code: "AT", country: "AT", name: "Austria", standardHours: 40 },
      { code: "FR", country: "FR", name: "France", standardHours: 35 },
    ]);
  });

  it("copies the annual days and monthly split to each country ticked, replacing what they had, and logs it", async () => {
    await saveCountryAdjustment(db, actor, { ...de, country: "AT", sickDays: "9" });
    await saveCountryAdjustment(db, actor, { ...de, monthShares: ["20", ...Array(11).fill(String(80 / 11))] });
    expect(await copyCountryAdjustment(db, actor, { from: "DE", to: ["AT", "FR"] })).toEqual({ ok: true, count: 2 });
    const rows = await listCountryAdjustments(db);
    for (const country of ["AT", "FR"]) {
      expect(rows.find((r) => r.country === country)?.adjustment).toMatchObject({ publicHolidays: 10, personalHolidays: 30, sickDays: 5 });
      expect(rows.find((r) => r.country === country)?.adjustment?.monthShares[0]).toBe(20);
    }
    expect((await db.select().from(t.auditLog)).filter((a) => a.action === "copy from DE").map((a) => a.entityId)).toEqual(["AT", "FR"]);
  });

  it("refuses a country with nothing to copy, no countries ticked, or an unknown one", async () => {
    expect(await copyCountryAdjustment(db, actor, { from: "DE", to: ["AT"] })).toEqual({ ok: false, errors: ["DE has no settings to copy yet"] });
    await saveCountryAdjustment(db, actor, de);
    expect(await copyCountryAdjustment(db, actor, { from: "DE", to: [] })).toEqual({ ok: false, errors: ["Tick at least one country to copy to"] });
    expect(await copyCountryAdjustment(db, actor, { from: "DE", to: ["XX", "DE"] })).toEqual({ ok: false, errors: ["Unknown country XX", "DE can't be copied to itself"] });
  });
});

describe("team FTE", () => {
  it("is set from a date; the latest one on or before a day applies", async () => {
    expect(await setTeamFte(db, actor, { teamId: "T017", effectiveFrom: "2026-10-01", fte: "8.5", reason: "" })).toEqual({ ok: true });
    await setTeamFte(db, actor, { teamId: "T017", effectiveFrom: "2027-01-01", fte: "10", reason: "Two new starters" });
    const history = await getTeamFte(db, "T017");
    expect(history.map((h) => [h.effectiveFrom, h.fte])).toEqual([["2027-01-01", 10], ["2026-10-01", 8.5]]); // newest first
    expect(fteOn(history, "2026-09-30")).toBeNull();
    expect(fteOn(history, "2026-11-01")).toBe(8.5);
    expect(fteOn(history, "2027-01-01")).toBe(10);
  });

  it("refuses an FTE that isn't a number above 0, a missing date and an unknown team", async () => {
    expect(await setTeamFte(db, actor, { teamId: "T017", effectiveFrom: "", fte: "0", reason: "" })).toEqual({
      ok: false, errors: ["Effective from is needed", "FTE must be a number above 0"],
    });
    expect(await setTeamFte(db, actor, { teamId: "T999", effectiveFrom: "2026-10-01", fte: "2", reason: "" })).toEqual({ ok: false, errors: ["Unknown team T999"] });
  });
});

describe("the Team Planner in high-level mode", () => {
  beforeEach(async () => {
    await setCapacityMode(db, actor, "High level");
  });

  it("works capacity out from the team's FTE and its country's adjustment, then splits it as usual", async () => {
    await setTeamFte(db, actor, { teamId: "T017", effectiveFrom: "2026-10-01", fte: "8.5", reason: "" });
    await saveCountryAdjustment(db, actor, de);
    const s001 = (await getTeamPlan(db, { teamId: "T017", today: "2026-11-08" })).sprints[0]!;
    // S001: 5 October working days (Oct has 22) and 5 November ones (Nov has 21); each month loses 3.75 days.
    const expected = 8.5 * (5 * (1 - 3.75 / 22) + 5 * (1 - 3.75 / 21));
    expect(s001.allocatedFte).toBe(8.5);
    expect(s001.calendarAvailableDays).toBeCloseTo(expected, 9);
    expect(s001.run).toBeCloseTo(expected * 0.4, 9); // Maintenance 40%, as before
    expect(s001.status).toBe("Ready");
    expect(s001.headcount).toBe(0); // members don't count in this mode
  });

  it("a team without an FTE, or whose country has no adjustment yet, is flagged", async () => {
    let s001 = (await getTeamPlan(db, { teamId: "T017", today: "2026-11-08" })).sprints[0]!;
    expect(s001).toMatchObject({ calendarAvailableDays: 0, status: "Provisional", missing: ["FTE", "Country adjustment for DE"] });
    await setTeamFte(db, actor, { teamId: "T017", effectiveFrom: "2026-10-01", fte: "2", reason: "" });
    s001 = (await getTeamPlan(db, { teamId: "T017", today: "2026-11-08" })).sprints[0]!;
    expect(s001).toMatchObject({ calendarAvailableDays: 20, status: "Provisional", missing: ["Country adjustment for DE"] });
  });
});
