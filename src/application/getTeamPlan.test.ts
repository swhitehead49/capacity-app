import { beforeEach, describe, expect, it } from "vitest";
import { generateQuarters, generateSprints } from "../domain/planning/periods";
import { seedDrgw } from "../infrastructure/db/fixtures";
import * as t from "../infrastructure/db/schema";
import { createTestDb, type Db } from "../infrastructure/db/testDb";
import { getTeamPlan } from "./getTeamPlan";

// UC01 (Team Planner, as agreed 8 Nov 2026): one row per sprint and quarter in the horizon,
// each showing the capacity already known and what to open for editing.

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await seedDrgw(db); // adds 2026-Q4 and S001
  const extraQuarters = generateQuarters({ from: "2027-01-01", count: 8 });
  const extraSprints = generateSprints({ firstStart: "2026-10-26", lengthDays: 14, count: 52, prefix: "S" }).slice(1);
  await db.insert(t.planningPeriods).values(
    [...extraQuarters, ...extraSprints].map((p) => ({
      id: p.id, type: p.type, startDate: p.start, endDate: p.end, parentPeriodId: p.parentId,
    })),
  );
});

describe("getTeamPlan for DRGW on 8 Nov 2026", () => {
  it("lists every sprint in the calendar (sean, 2 Dec 2026), then the quarters", async () => {
    const plan = await getTeamPlan(db, { teamId: "T017", today: "2026-11-08" });
    expect(plan.team).toEqual({ id: "T017", name: "DRGW" });
    expect(plan.sprints.map((r) => r.periodId)).toHaveLength(52);
    expect(plan.quarters.map((r) => r.periodId)).toHaveLength(9); // 2026-Q4 to 2028-Q4, all the calendar has
  });

  it("shows the known capacity for the current sprint", async () => {
    const plan = await getTeamPlan(db, { teamId: "T017", today: "2026-11-08" });
    const s001 = plan.sprints[0];
    expect(s001).toMatchObject({ periodId: "S001", start: "2026-10-26", end: "2026-11-08", splitSource: "Team default" });
    expect(s001?.allocatedFte).toBeCloseTo(8.06);
    expect(s001?.calendarAvailableDays).toBeCloseTo(72.54);
    expect(s001?.engineeringDays).toBeCloseTo(58.032);
  });

  it("says which override a period would edit", async () => {
    const plan = await getTeamPlan(db, { teamId: "T017", today: "2026-11-08" });
    expect(plan.sprints[0]?.editLevel).toBe("Sprint override");
    expect(plan.quarters[0]?.editLevel).toBe("Quarter override");
  });

  it("shows a quarter override where one is Active", async () => {
    await db.insert(t.allocationSettings).values({
      teamId: "T017", level: "Quarter override", periodId: "2027-Q1", status: "Active",
      overhead: null, run: 0.4, fix: 0.2, sustain: 0.1, change: 0.3,
    });
    const plan = await getTeamPlan(db, { teamId: "T017", today: "2026-11-08" });
    expect(plan.quarters[1]).toMatchObject({ periodId: "2027-Q1", splitSource: "Quarter override" });
  });

  it("flags periods with no holiday calendar loaded as Provisional", async () => {
    const plan = await getTeamPlan(db, { teamId: "T017", today: "2026-11-08" });
    expect(plan.quarters.find((q) => q.periodId === "2027-Q2")?.status).toBe("Provisional");
  });

  it("fails clearly for an unknown team", async () => {
    await expect(getTeamPlan(db, { teamId: "T999", today: "2026-11-08" })).rejects.toThrow("Unknown team T999");
  });
});

// Country holiday calendars live once, at the top level, and every project uses them (sean, 15 Nov 2026).
describe("shared holiday calendars", () => {
  it("a project's planner uses the calendars kept at the top level, not its own", async () => {
    const query = { teamId: "T017", today: "2026-11-08" };
    const withOwn = (await getTeamPlan(db, query)).sprints.find((r) => r.periodId === "S001");

    const shared = await createTestDb();
    await shared.insert(t.publicHolidays).values(
      (await db.select().from(t.publicHolidays)).map(({ date, country, regions, name }) => ({ date, country, regions, name })),
    );
    await shared.insert(t.holidayCalendars).values({ country: "DE", year: 2026, source: "OpenHolidays API" });
    await db.delete(t.publicHolidays);
    await db.delete(t.holidayCalendars);

    const withShared = (await getTeamPlan(db, query, shared)).sprints.find((r) => r.periodId === "S001");
    expect(withShared?.calendarAvailableDays).toBeCloseTo(withOwn!.calendarAvailableDays);
    expect(withShared?.status).toBe(withOwn?.status);
  });
});
