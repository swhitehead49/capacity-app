import { describe, expect, it } from "vitest";
import { generateQuarters, generateSprints, periodsNeeded, planningHorizon } from "./periods";

// FR-08: generate sprints and quarters.
// Team Planner horizon (agreed 8 Nov 2026): sprints from the current one to the end of next quarter;
// quarters from the current one to the end of next calendar year.

const sprints = generateSprints({ firstStart: "2026-10-26", lengthDays: 14, count: 52, prefix: "S" });
const quarters = generateQuarters({ from: "2026-10-01", count: 12 });

describe("generateSprints", () => {
  it("numbers sprints and makes them 14 days long", () => {
    expect(sprints[0]).toEqual({ id: "S001", type: "Sprint", start: "2026-10-26", end: "2026-11-08", parentId: "2026-Q4" });
    expect(sprints[1]).toMatchObject({ id: "S002", start: "2026-11-09", end: "2026-11-22" });
  });

  it("links each sprint to the quarter it starts in", () => {
    expect(sprints.find((s) => s.start === "2027-01-04")?.parentId).toBe("2027-Q1");
  });
});

describe("generateQuarters", () => {
  it("makes calendar quarters", () => {
    expect(quarters[0]).toEqual({ id: "2026-Q4", type: "Quarter", start: "2026-10-01", end: "2026-12-31", parentId: null });
    expect(quarters[1]).toMatchObject({ id: "2027-Q1", start: "2027-01-01", end: "2027-03-31" });
  });
});

describe("planningHorizon on 8 Nov 2026", () => {
  const horizon = planningHorizon("2026-11-08", [...quarters, ...sprints]);

  it("starts with the current sprint", () => {
    expect(horizon.sprints[0]?.id).toBe("S001");
  });

  // sean, 2 Dec 2026: every sprint and quarter to the end of the calendar (it used to stop sprints at next quarter).
  it("runs sprints and quarters to the end of the calendar", () => {
    expect(horizon.sprints).toHaveLength(sprints.length);
    expect(horizon.sprints.at(-1)?.id).toBe("S052");
    expect(horizon.quarters).toHaveLength(quarters.length);
  });

  it("drops finished sprints", () => {
    const later = planningHorizon("2026-11-20", [...quarters, ...sprints]);
    expect(later.sprints[0]?.id).toBe("S002");
  });
});

// Decision 8 Nov 2026: periods are created automatically, on demand, from the timeline settings.
describe("periodsNeeded", () => {
  const timeline = { firstSprintStart: "2026-10-26", sprintLengthDays: 14, sprintPrefix: "S" };

  // sean, 2 Dec 2026: sprints are created as far ahead as quarters (end of next year), so capacity can be shown that far.
  it("on 8 Nov 2026 covers sprints to the end of 2027 (S001–S031) and 2026-Q4 to 2027-Q4", () => {
    const needed = periodsNeeded("2026-11-08", timeline);
    expect(needed.filter((p) => p.type === "Sprint").map((p) => p.id).at(-1)).toBe("S031"); // 20 Dec 2027 – 2 Jan 2028
    expect(needed.filter((p) => p.type === "Quarter").map((p) => p.id))
      .toEqual(["2026-Q4", "2027-Q1", "2027-Q2", "2027-Q3", "2027-Q4"]);
  });

  it("grows as time passes, and sprint numbers never change", () => {
    const later = periodsNeeded("2027-06-01", timeline);
    expect(later.find((p) => p.id === "S001")).toMatchObject({ start: "2026-10-26" });
    expect(later.filter((p) => p.type === "Sprint").at(-1)?.start ?? "").toBe("2028-12-18"); // last sprint starting by 31 Dec 2028
    expect(later.filter((p) => p.type === "Quarter").at(-1)?.id).toBe("2028-Q4");
  });

  // sean, 15 Nov 2026: the Admin can extend the calendar further ahead, e.g. to 2029-Q4.
  it("an extension creates every sprint and quarter up to the end of that quarter", () => {
    const needed = periodsNeeded("2026-11-08", { ...timeline, extendTo: "2029-12-31" });
    expect(needed.filter((p) => p.type === "Quarter").map((p) => p.id).at(-1)).toBe("2029-Q4");
    const lastSprint = needed.filter((p) => p.type === "Sprint").at(-1)!;
    expect(lastSprint.start <= "2029-12-31" && lastSprint.end >= "2029-12-31").toBe(true);
  });

  it("an extension never shortens the automatic horizon", () => {
    expect(periodsNeeded("2026-11-08", { ...timeline, extendTo: "2026-12-31" }))
      .toEqual(periodsNeeded("2026-11-08", timeline));
  });
});
