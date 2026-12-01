import { asc, eq } from "drizzle-orm";
import { parseReleaseList, sprintReleases } from "../domain/releases/releases";
import * as t from "../infrastructure/db/schema";
import type { Db } from "../infrastructure/db/testDb";
import { getSprintCalendar } from "./sprintCalendar";

// FR-23 (sean, 1 Dec 2026): each project's release plan (Legal and Functional releases), set by the Admin on the
// project's setup pages. The sprint calendar is shared, so a sprint's releases are worked out per project by date.

export type ReleaseResult = { ok: true; count: number } | { ok: false; errors: string[] };

/** The project's releases (by start date) and every sprint of the shared calendar with its Legal and Functional release. */
export async function getReleasePlan(project: Db, shared: Db, today: string) {
  const releases = await project.select().from(t.releases).orderBy(asc(t.releases.startDate), asc(t.releases.releaseId));
  const plan = releases.map((r) => ({ releaseId: r.releaseId, kind: r.kind, phase: r.phase, start: r.startDate, end: r.endDate }));
  const calendar = await getSprintCalendar(shared, today);
  const sprints = calendar.sprints.map((s) => ({ id: s.id, start: s.start, end: s.end, current: s.current, ...sprintReleases(s, plan) }));
  return { releases, sprints };
}

/** Load a release plan as pasted (Release, Phase, Start, End), replacing the project's plan. All or nothing. */
export async function loadReleases(project: Db, actor: string, request: { text: string }): Promise<ReleaseResult> {
  const { releases, errors } = parseReleaseList(request.text);
  if (errors.length) return { ok: false, errors };
  const before = await project.select().from(t.releases);
  await project.transaction(async (tx) => {
    await tx.delete(t.releases);
    await tx.insert(t.releases).values(releases.map((r) => ({ releaseId: r.releaseId, kind: r.kind, phase: r.phase, startDate: r.start, endDate: r.end })));
    await tx.insert(t.auditLog).values({ actor, entity: "releases", entityId: "plan", action: "load", before, after: releases });
  });
  return { ok: true, count: releases.length };
}

/** Remove one release from the project's plan. */
export async function removeRelease(project: Db, actor: string, request: { id: number }): Promise<{ ok: true } | { ok: false; errors: string[] }> {
  const release = await project.query.releases.findFirst({ where: eq(t.releases.id, request.id) });
  if (!release) return { ok: false, errors: ["That release no longer exists"] };
  await project.transaction(async (tx) => {
    await tx.delete(t.releases).where(eq(t.releases.id, release.id));
    await tx.insert(t.auditLog).values({ actor, entity: "releases", entityId: release.releaseId, action: "remove", before: release, after: null });
  });
  return { ok: true };
}
