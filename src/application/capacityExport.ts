import * as t from "../infrastructure/db/schema";
import type { Db } from "../infrastructure/db/testDb";
import type { XlsxColumn } from "../infrastructure/export/xlsx";
import { breakdown, teamPlans } from "./capacitySummary";
import { listProjectTeams } from "./projectValueStreams";

// FR-19d (sean, 2 Dec 2026): one capacity export to Excel. A long flat list, one row per sprint and team in the project
// (retired teams left out, like the Capacity summary), so it can be pivoted in Excel by sprint, value stream and team.
// Days are person-days; the categories add up to Available, as on the Capacity summary.

export interface ExportRow {
  sprint: string; quarter: string | null; start: string; end: string;
  legalRelease: string | null; functionalRelease: string | null;
  valueStream: string | null; teamId: string; teamName: string; teamType: string | null; country: string | null;
  status: string; people: number; fte: number;
  available: number; organisational: number; unplanned: number; maintenance: number; technicalImprovements: number;
  change: number; enabling: number; notAllocated: number; functional: number; nonFunctional: number;
}

/** The columns in order: the row field, the heading (the app's own labels) and the kind of Excel cell. */
export const EXPORT_COLUMNS: (XlsxColumn & { field: keyof ExportRow })[] = [
  { field: "sprint", heading: "Sprint", kind: "text" },
  { field: "quarter", heading: "Quarter", kind: "text" },
  { field: "start", heading: "Sprint start", kind: "date" },
  { field: "end", heading: "Sprint end", kind: "date" },
  { field: "legalRelease", heading: "Legal release", kind: "text" },
  { field: "functionalRelease", heading: "Functional release", kind: "text" },
  { field: "valueStream", heading: "Value stream", kind: "text", width: 24 },
  { field: "teamId", heading: "Team ID", kind: "text" },
  { field: "teamName", heading: "Team name", kind: "text", width: 32 },
  { field: "teamType", heading: "Team type", kind: "text", width: 16 },
  { field: "country", heading: "Country", kind: "text" },
  { field: "status", heading: "Status", kind: "text", width: 14 },
  { field: "people", heading: "People", kind: "number" },
  { field: "fte", heading: "FTE", kind: "number" },
  { field: "available", heading: "Available", kind: "number" },
  { field: "organisational", heading: "Organisational", kind: "number" },
  { field: "unplanned", heading: "Unplanned", kind: "number" },
  { field: "maintenance", heading: "Maintenance", kind: "number" },
  { field: "technicalImprovements", heading: "Technical improvements", kind: "number" },
  { field: "change", heading: "Change", kind: "number" },
  { field: "enabling", heading: "Enabling/Training", kind: "number" },
  { field: "notAllocated", heading: "Not allocated", kind: "number" },
  { field: "functional", heading: "Functional total", kind: "number" },
  { field: "nonFunctional", heading: "Non-functional total", kind: "number" },
];

/** `toQuarter` (e.g. "2027-Q4", sean 2 Dec 2026): only sprints in that quarter or earlier; left out = the whole calendar. */
export async function getCapacityExport(db: Db, query: { today: string; toQuarter?: string | null }, holidayDb: Db = db): Promise<ExportRow[]> {
  const { today, toQuarter } = query;
  const teams = (await listProjectTeams(db, today)).filter((x) => !x.status.startsWith("Retired"));
  const plans = await teamPlans(db, teams.map((x) => x.id), today, holidayDb);
  const quarterOf = new Map((await db.select().from(t.planningPeriods)).map((p) => [p.id, p.parentPeriodId]));

  const rows = teams.flatMap((team, i) => plans[i]!.sprints.map((row): ExportRow => {
    const days = breakdown(row);
    const maintenance = days.run + days.fix; // Fix is merged into Maintenance (FR-12a)
    return {
      sprint: row.periodId, quarter: quarterOf.get(row.periodId) ?? null, start: row.start, end: row.end,
      legalRelease: row.legalRelease, functionalRelease: row.functionalRelease,
      valueStream: team.valueStream, teamId: team.id, teamName: team.name, teamType: team.teamType, country: team.baseLocation,
      status: row.status, people: row.headcount, fte: row.allocatedFte,
      available: days.available, organisational: days.overhead, unplanned: days.contingency, maintenance,
      technicalImprovements: days.sustain, change: days.change, enabling: days.enabling, notAllocated: days.notAllocated,
      functional: days.sustain + days.change,
      nonFunctional: maintenance + days.overhead,
    };
  }));
  return rows
    .filter((r) => !toQuarter || (r.quarter !== null && r.quarter <= toQuarter)) // "2027-Q1" < "2027-Q4" < "2028-Q1"
    .sort((a, b) => a.start.localeCompare(b.start) || a.teamId.localeCompare(b.teamId));
}

/** The rows as Excel cells, in column order. */
export function exportCells(rows: ExportRow[]) {
  return rows.map((row) => EXPORT_COLUMNS.map((c) => row[c.field]));
}
