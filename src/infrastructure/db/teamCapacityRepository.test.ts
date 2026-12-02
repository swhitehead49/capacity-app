import { beforeEach, describe, expect, it } from "vitest";
import { teamCapacity } from "../../domain/capacity/teamCapacity";
import * as t from "./schema";
import { loadTeamCapacityInput, loadTeamCapacityInputs } from "./teamCapacityRepository";
import { generateSprints } from "../../domain/planning/periods";
import { createTestDb, type Db } from "./testDb";
import { seedDrgw } from "./fixtures";

// Step 3: the same DRGW sprint as teamCapacity.test.ts, but stored in a real (in-memory)
// Postgres database and loaded back. If this passes, the database and the engine agree.

let db: Db;

beforeEach(async () => {
  db = await createTestDb();
  await seedDrgw(db);
});

describe("loadTeamCapacityInput", () => {
  it("loads DRGW for S001 and gives the same answer as the engine test", async () => {
    const input = await loadTeamCapacityInput(db, { teamId: "T017", periodId: "S001", mode: "Auto" });
    const result = teamCapacity(input);
    expect(result.headcount).toBe(10);
    expect(result.allocatedFte).toBeCloseTo(8.06);
    expect(result.scheduledDays).toBeCloseTo(80.6);
    expect(result.calendarAvailableDays).toBeCloseTo(72.54);
    expect(result.engineeringDays).toBeCloseTo(58.032);
  });

  it("uses an Active quarter override for a sprint inside that quarter (FR-12)", async () => {
    await db.insert(t.allocationSettings).values({
      teamId: "T017", level: "Quarter override", periodId: "2026-Q4", status: "Active",
      overhead: 0.2, contingency: 0, run: 0.3, fix: 0.2, sustain: 0.1, change: 0.2, reason: "Release quarter",
    });
    const input = await loadTeamCapacityInput(db, { teamId: "T017", periodId: "S001", mode: "Auto" });
    expect(input.allocation.splitSource).toBe("Quarter override");
    expect(input.allocation.overheadSource).toBe("Quarter override"); // one 100%: the override gives every number
  });

  it("leaves out someone whose assignment ended before the sprint (BR-22)", async () => {
    await db.insert(t.people).values({ email: "left@example.com", locationCode: "DE-RP", contractedHours: 40 });
    await db.insert(t.assignments).values({
      personEmail: "left@example.com", teamId: "T017", teamAllocation: 1, endDate: "2026-09-30",
    });
    const input = await loadTeamCapacityInput(db, { teamId: "T017", periodId: "S001", mode: "Auto" });
    expect(input.members).toHaveLength(10);
  });

  it("fails clearly for an unknown period", async () => {
    await expect(loadTeamCapacityInput(db, { teamId: "T017", periodId: "S999", mode: "Auto" }))
      .rejects.toThrow("Unknown planning period S999");
  });

  // sean, 2 Dec 2026: the capacity pages hung once they showed every sprint to the end of the calendar, because each
  // period was read with its own set of queries. Now a team's periods are read together; each still gets only its part.
  it("loads many periods at once, each with only its own members and override", async () => {
    const more = generateSprints({ firstStart: "2026-10-26", lengthDays: 14, count: 8, prefix: "S" }).slice(1);
    await db.insert(t.planningPeriods).values(more.map((p) => ({ id: p.id, type: p.type, startDate: p.start, endDate: p.end, parentPeriodId: p.parentId })));
    await db.insert(t.people).values({ email: "new@example.com", locationCode: "DE-RP", contractedHours: 40 });
    await db.insert(t.assignments).values({ personEmail: "new@example.com", teamId: "T017", teamAllocation: 1, startDate: "2027-01-01" });
    await db.insert(t.allocationSettings).values({
      teamId: "T017", level: "Sprint override", periodId: "S002", status: "Active",
      overhead: 0.2, contingency: 0, run: 0.3, fix: 0.2, sustain: 0.1, change: 0.2, reason: "Hardening",
    });
    const ids = ["S001", "S002", "S004", "S006", "2026-Q4"];
    const inputs = await loadTeamCapacityInputs(db, { teamId: "T017", periodIds: ids, mode: "Auto" });
    expect([...inputs.keys()].sort()).toEqual([...ids].sort());
    expect(inputs.get("S004")!.members).toHaveLength(10); // 07/12/2026 – 20/12/2026: before the new person starts on 01/01
    expect(inputs.get("S006")!.members).toHaveLength(11);
    expect(inputs.get("S002")!.allocation.splitSource).toBe("Sprint override");
    expect(inputs.get("S001")!.allocation.splitSource).toBe("Team default");
    expect(inputs.get("S001")).toEqual(await loadTeamCapacityInput(db, { teamId: "T017", periodId: "S001", mode: "Auto" }));
    expect(teamCapacity(inputs.get("S001")!).calendarAvailableDays).toBeCloseTo(72.54);
  });
});
