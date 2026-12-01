import { eachDay, isWeekday, type DateRange } from "../capacity/workingWindow";
import { splitCsvLine, toIsoDate } from "../shared/csv";

// FR-23 (sean, 1 Dec 2026): a project's release plan. Each release has an ID, a kind (Legal or Functional), its
// development & test phase and that phase's dates. A sprint maps to the release of each kind that covers most of its
// working days. Pure.

export type ReleaseKind = "Legal" | "Functional";

export interface Release {
  releaseId: string;
  kind: ReleaseKind;
  phase: string;
  start: string;
  end: string;
}

/** An ID with "LEGAL" in it is a Legal release; any other is Functional. */
export function releaseKind(releaseId: string): ReleaseKind {
  return /legal/i.test(releaseId) ? "Legal" : "Functional";
}

/** The release plan as pasted from a spreadsheet: Release, Phase, Start, End per line (tabs or commas). */
export function parseReleaseList(text: string): { releases: Release[]; errors: string[] } {
  const releases: (Release & { line: number })[] = [];
  const errors: string[] = [];
  text.split(/\r?\n/).forEach((raw, i) => {
    const line = i + 1;
    if (!raw.trim()) return;
    const cells = (raw.includes("\t") ? raw.split("\t") : splitCsvLine(raw)).map((c) => c.trim());
    if (/^release$/i.test(cells[0] ?? "")) return; // the heading line
    const [releaseId = "", phase = "", rawStart = "", rawEnd = ""] = cells;
    if (!releaseId || !rawStart || !rawEnd) { errors.push(`Line ${line}: needs Release, Phase, Start and End`); return; }
    const start = toIsoDate(rawStart);
    const end = toIsoDate(rawEnd);
    const bad = [rawStart, rawEnd].filter((d, j) => !(j === 0 ? start : end));
    if (bad.length) { errors.push(...bad.map((d) => `Line ${line}: "${d}" is not a real date (use DD/MM/YYYY or YYYY-MM-DD)`)); return; }
    if (end! < start!) { errors.push(`Line ${line}: the end is before the start`); return; }
    const same = releases.find((r) => r.releaseId.toLowerCase() === releaseId.toLowerCase());
    if (same) { errors.push(`Line ${line}: ${releaseId} is also on line ${same.line}`); return; }
    releases.push({ line, releaseId, kind: releaseKind(releaseId), phase, start: start!, end: end! });
  });
  if (!releases.length && !errors.length) errors.push("There are no releases in the list");
  return { releases: errors.length ? [] : releases.map(({ line: _line, ...r }) => r), errors };
}

/** The Legal and Functional release for a sprint: of each kind, the one covering most of its working days (none = null). */
export function sprintReleases(sprint: DateRange, releases: Release[]): { legal: string | null; functional: string | null } {
  const days = eachDay(sprint).filter(isWeekday);
  const best = (kind: ReleaseKind) => {
    let pick: { id: string; days: number; start: string } | null = null;
    for (const r of releases.filter((x) => x.kind === kind)) {
      const covered = days.filter((d) => r.start <= d && d <= r.end).length;
      // most working days wins; on a tie, the later release (the one the sprint is moving into)
      if (covered > 0 && (!pick || covered > pick.days || (covered === pick.days && r.start > pick.start))) {
        pick = { id: r.releaseId, days: covered, start: r.start };
      }
    }
    return pick?.id ?? null;
  };
  return { legal: best("Legal"), functional: best("Functional") };
}
