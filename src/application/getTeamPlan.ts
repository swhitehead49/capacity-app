import { eq } from "drizzle-orm";
import type { AllocationSource } from "../domain/capacity/allocation";
import { highLevelCapacity } from "../domain/capacity/highLevel";
import { sprintReleases } from "../domain/releases/releases";
import { teamCapacity, type CapacityStatus } from "../domain/capacity/teamCapacity";
import { fteOn, getCapacityMode, getCountryAdjustment, getTeamFte } from "./highLevel";
import { planningHorizon } from "../domain/planning/periods";
import * as t from "../infrastructure/db/schema";
import { loadTeamCapacityInputs } from "../infrastructure/db/teamCapacityRepository";
import type { Db } from "../infrastructure/db/testDb";

export interface PlanRow {
  periodId: string;
  start: string;
  end: string;
  headcount: number;
  excludedPeople: number;
  allocatedFte: number;
  calendarAvailableDays: number;
  engineeringDays: number | null;
  contingencyDays: number | null;
  run: number | null;
  fix: number | null;
  sustain: number | null;
  enabling: number | null;
  change: number | null;
  splitSource: AllocationSource | null;
  status: Exclude<CapacityStatus, "Excluded">;
  editLevel: "Sprint override" | "Quarter override"; // what the Edit button opens
  /** FR-22: in high-level mode, what is missing for this period (e.g. "FTE"); empty in detailed mode. */
  missing: string[];
  /** FR-23: the project's Legal and Functional release for a sprint (null for quarters, or none). */
  legalRelease: string | null;
  functionalRelease: string | null;
}

/** UC01: everything the Team Planner shows for one team, as of `today`. */
export async function getTeamPlan(db: Db, query: { teamId: string; today: string }, holidayDb: Db = db) {
  const team = await db.query.teams.findFirst({ where: eq(t.teams.id, query.teamId) });
  if (!team) throw new Error(`Unknown team ${query.teamId}`);

  const periods = (await db.select().from(t.planningPeriods)).map((p) => ({
    id: p.id, type: p.type, start: p.startDate, end: p.endDate, parentId: p.parentPeriodId,
  }));
  const horizon = planningHorizon(query.today, periods);

  // FR-22 (sean, 1 Dec 2026): in high-level mode the team's entered FTE and its country's adjustment replace members.
  const highLevel = (await getCapacityMode(holidayDb)) === "High level";
  const fteHistory = highLevel ? await getTeamFte(db, team.id) : [];
  const adjustment = highLevel ? await getCountryAdjustment(holidayDb, team.baseLocation) : null;

  const releases = (await db.select().from(t.releases)).map((r) => ({ releaseId: r.releaseId, kind: r.kind, phase: r.phase, start: r.startDate, end: r.endDate }));

  // Everything for every period in one go (a fixed handful of queries), so a long calendar stays quick.
  const inputs = await loadTeamCapacityInputs(db, {
    teamId: team.id, periodIds: [...horizon.sprints, ...horizon.quarters].map((p) => p.id), mode: "Auto",
  }, holidayDb);

  const row = (periodId: string, editLevel: PlanRow["editLevel"]): PlanRow => {
    const input = inputs.get(periodId)!;
    const fte = fteOn(fteHistory, input.period.start);
    const missing = !highLevel ? [] : [
      ...(fte === null ? ["FTE"] : []),
      ...(adjustment ? [] : [team.baseLocation ? `Country adjustment for ${team.baseLocation}` : "Base location"]),
    ];
    const result = highLevel
      ? highLevelCapacity({ fte, period: input.period, adjustment, allocation: input.allocation })
      : teamCapacity(input);
    const counted = result.members.filter((m) => m.status !== "Excluded");
    return {
      periodId,
      start: input.period.start,
      end: input.period.end,
      headcount: result.headcount,
      excludedPeople: result.headcount - counted.length,
      allocatedFte: result.allocatedFte,
      calendarAvailableDays: result.calendarAvailableDays,
      engineeringDays: result.engineeringDays,
      contingencyDays: result.contingencyDays,
      run: result.run,
      fix: result.fix,
      sustain: result.sustain,
      enabling: result.enabling,
      change: result.change,
      splitSource: input.allocation.splitSource,
      status: counted.some((m) => m.status === "Provisional") || missing.length ? "Provisional"
        : input.allocation.split === null ? "Calendar capacity only"
        : "Ready",
      editLevel,
      missing,
      ...(() => {
        if (editLevel !== "Sprint override") return { legalRelease: null, functionalRelease: null };
        const r = sprintReleases(input.period, releases);
        return { legalRelease: r.legal, functionalRelease: r.functional };
      })(),
    };
  };

  return {
    team: { id: team.id, name: team.name },
    sprints: horizon.sprints.map((p) => row(p.id, "Sprint override")),
    quarters: horizon.quarters.map((p) => row(p.id, "Quarter override")),
  };
}
