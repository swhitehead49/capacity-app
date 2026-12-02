import { beforeEach, describe, expect, it } from "vitest";
import { generateQuarters, generateSprints } from "../domain/planning/periods";
import { seedDrgw } from "../infrastructure/db/fixtures";
import * as t from "../infrastructure/db/schema";
import { createTestDb, type Db } from "../infrastructure/db/testDb";
import { EXPORT_COLUMNS, getCapacityExport } from "./capacityExport";
import { getCapacitySummary } from "./capacitySummary";

// FR-19d (sean, 2 Dec 2026): one capacity export to Excel, a long flat list with one row per sprint and team,
// so it can be pivoted by sprint, value stream and team: total, functional and non-functional totals and every category.

const today = "2026-11-08";
let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await seedDrgw(db); // T017 DRGW, 10 people, an Active default, in the project
  const extraQuarters = generateQuarters({ from: "2027-01-01", count: 8 });
  const extraSprints = generateSprints({ firstStart: "2026-10-26", lengthDays: 14, count: 52, prefix: "S" }).slice(1);
  await db.insert(t.planningPeriods).values([...extraQuarters, ...extraSprints].map((p) => ({
    id: p.id, type: p.type, startDate: p.start, endDate: p.end, parentPeriodId: p.parentId,
  })));
  await db.insert(t.teams).values([
    { id: "T002", name: "Payments", valueStream: "Platform", teamType: "Mission Team", baseLocation: "DE", included: true },
    { id: "T003", name: "Elsewhere", valueStream: "Platform", included: false },
  ]);
  await db.insert(t.people).values({ email: "x@example.com", locationCode: "DE-BY", contractedHours: 40 });
  await db.insert(t.assignments).values({ personEmail: "x@example.com", teamId: "T002", teamAllocation: 1 });
});

describe("getCapacityExport (FR-19d)", () => {
  it("has one row per sprint for each team in the project, sorted by sprint then team", async () => {
    const rows = await getCapacityExport(db, { today });
    const s001 = rows.filter((r) => r.sprint === "S001");
    expect(s001.map((r) => r.teamId)).toEqual(["T002", "T017"]); // T003 is not in the project
    expect(rows.every((r) => r.sprint.startsWith("S"))).toBe(true); // sprints only, no quarter rows
    expect(rows.length % 2).toBe(0);
  });

  it("runs to the last sprint of the calendar, not just to the end of next quarter (sean, 2 Dec 2026)", async () => {
    const sprints = [...new Set((await getCapacityExport(db, { today })).map((r) => r.sprint))];
    expect(sprints.at(-1)).toBe("S052");
  });

  it("can stop at a chosen end quarter: only sprints in that quarter or before (sean, 2 Dec 2026)", async () => {
    const rows = await getCapacityExport(db, { today, toQuarter: "2027-Q1" });
    const quarters = [...new Set(rows.map((r) => r.quarter))];
    expect(quarters).toEqual(["2026-Q4", "2027-Q1"]);
    expect(rows.at(-1)?.sprint).toBe("S012"); // starts 29/03/2027, the last sprint starting in 2027-Q1
  });

  it("names the sprint's quarter, dates, value stream and team", async () => {
    const row = (await getCapacityExport(db, { today })).find((r) => r.sprint === "S001" && r.teamId === "T002")!;
    expect(row).toMatchObject({
      quarter: "2026-Q4", start: "2026-10-26", end: "2026-11-08",
      valueStream: "Platform", teamName: "Payments", teamType: "Mission Team", country: "DE", people: 1,
    });
  });

  it("a team's categories add up to its available days, and the totals match the Capacity summary", async () => {
    const rows = (await getCapacityExport(db, { today })).filter((r) => r.sprint === "S001");
    for (const r of rows) {
      const parts = r.organisational + r.unplanned + r.maintenance + r.technicalImprovements + r.change + r.enabling + r.notAllocated;
      expect(parts).toBeCloseTo(r.available);
      expect(r.functional).toBeCloseTo(r.technicalImprovements + r.change);
      expect(r.nonFunctional).toBeCloseTo(r.maintenance + r.organisational);
    }
    const summary = (await getCapacitySummary(db, { today, scope: { kind: "all" } })).sprints.find((r) => r.periodId === "S001")!;
    const sum = (key: keyof (typeof rows)[number]) => rows.reduce((total, r) => total + (r[key] as number), 0);
    expect(sum("available")).toBeCloseTo(summary.available);
    expect(sum("functional")).toBeCloseTo(summary.functional);
    expect(sum("nonFunctional")).toBeCloseTo(summary.nonFunctional);
    expect(sum("notAllocated")).toBeCloseTo(summary.notAllocated);
    expect(rows.find((r) => r.teamId === "T002")!.notAllocated).toBeCloseTo(rows.find((r) => r.teamId === "T002")!.available);
  });

  it("every column has a heading in the app's own words", () => {
    expect(EXPORT_COLUMNS.map((c) => c.heading)).toEqual([
      "Sprint", "Quarter", "Sprint start", "Sprint end", "Legal release", "Functional release",
      "Value stream", "Team ID", "Team name", "Team type", "Country", "Status", "People", "FTE",
      "Available", "Organisational", "Unplanned", "Maintenance", "Technical improvements", "Change",
      "Enabling/Training", "Not allocated", "Functional total", "Non-functional total",
    ]);
  });
});
