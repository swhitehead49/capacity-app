import { beforeEach, describe, expect, it } from "vitest";
import * as t from "../infrastructure/db/schema";
import { createTestDb, type Db } from "../infrastructure/db/testDb";
import { getReleasePlan, loadReleases, removeRelease } from "./releases";
import { getTeamPlan } from "./getTeamPlan";
import { seedDrgw } from "../infrastructure/db/fixtures";

// FR-23 (sean, 1 Dec 2026): each project has its own release plan; the sprint calendar is shared, so each sprint's
// Legal and Functional release are worked out per project from the plan's dates.

const actor = "Capacity Admin";
let project: Db;
let shared: Db;

beforeEach(async () => {
  shared = await createTestDb();
  project = await createTestDb();
  await shared.insert(t.timelineSettings).values({ id: 1, firstSprintStart: "2026-10-26", sprintLengthDays: 14, sprintPrefix: "S" });
});

const plan = "Release\tPhase\tStart (Mon)\tEnd (Fri)\n84.45.00\t84.45.00 Development & Test\t12/10/2026\t22/01/2027\n84.44.07 LEGAL\t84.44.07 Development & Test\t11/01/2027\t19/02/2027\n";

describe("project release plan", () => {
  it("loads a pasted plan, replacing the project's old one, and logs it", async () => {
    await project.insert(t.releases).values({ releaseId: "OLD", kind: "Functional", phase: "x", startDate: "2026-01-05", endDate: "2026-01-30" });
    expect(await loadReleases(project, actor, { text: plan })).toEqual({ ok: true, count: 2 });
    const { releases } = await getReleasePlan(project, shared, "2026-11-08");
    expect(releases.map((r) => [r.releaseId, r.kind, r.startDate, r.endDate])).toEqual([
      ["84.45.00", "Functional", "2026-10-12", "2027-01-22"],
      ["84.44.07 LEGAL", "Legal", "2027-01-11", "2027-02-19"],
    ]);
    expect((await project.select().from(t.auditLog)).at(-1)).toMatchObject({ entity: "releases", action: "load" });
  });

  it("refuses a bad plan and keeps the old one", async () => {
    await loadReleases(project, actor, { text: plan });
    expect(await loadReleases(project, actor, { text: "R1\tDev\t31/02/2027\t01/03/2027" })).toEqual({
      ok: false, errors: ['Line 1: "31/02/2027" is not a real date (use DD/MM/YYYY or YYYY-MM-DD)'],
    });
    expect(await project.select().from(t.releases)).toHaveLength(2);
  });

  it("lists each sprint of the shared calendar with its Legal and Functional release", async () => {
    await loadReleases(project, actor, { text: plan });
    const { sprints } = await getReleasePlan(project, shared, "2026-11-08");
    expect(sprints.find((s) => s.id === "S001")).toMatchObject({ start: "2026-10-26", legal: null, functional: "84.45.00" });
    expect(sprints.find((s) => s.id === "S007")).toMatchObject({ start: "2027-01-18", legal: "84.44.07 LEGAL", functional: "84.45.00" });
    expect(sprints.find((s) => s.id === "S008")).toMatchObject({ start: "2027-02-01", legal: "84.44.07 LEGAL", functional: null });
  });

  it("removes one release", async () => {
    await loadReleases(project, actor, { text: plan });
    const [first] = await project.select().from(t.releases);
    expect(await removeRelease(project, actor, { id: first!.id })).toEqual({ ok: true });
    expect(await project.select().from(t.releases)).toHaveLength(1);
  });
});

describe("the Team Planner shows each sprint's releases (sean, 1 Dec 2026)", () => {
  it("adds the Legal and Functional release ID to each sprint row; quarters have none", async () => {
    await seedDrgw(project); // T017 and sprint S001 (26 Oct – 8 Nov 2026)
    await loadReleases(project, actor, { text: plan });
    const teamPlan = await getTeamPlan(project, { teamId: "T017", today: "2026-11-08" });
    expect(teamPlan.sprints[0]).toMatchObject({ periodId: "S001", legalRelease: null, functionalRelease: "84.45.00" });
    expect(teamPlan.quarters[0]).toMatchObject({ legalRelease: null, functionalRelease: null });
  });
});
