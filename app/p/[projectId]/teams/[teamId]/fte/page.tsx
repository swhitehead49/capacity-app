import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { fteOn, getCapacityMode, getTeamFte } from "@/src/application/highLevel";
import { showDate } from "@/src/domain/shared/dates";
import { getDb, today } from "@/src/infrastructure/db/appDb";
import * as t from "@/src/infrastructure/db/schema";
import { projectDb } from "@/app/lib/project";
import { FteForm } from "./FteForm";

export const dynamic = "force-dynamic";

/** FR-22 (sean, 1 Dec 2026): the team's FTE for high-level mode, set from a date, with its history. */
export default async function TeamFte({ params, searchParams }: {
  params: Promise<{ projectId: string; teamId: string }>; searchParams: Promise<{ saved?: string }>;
}) {
  const { projectId, teamId } = await params;
  const { saved } = await searchParams;
  const db = (await projectDb(projectId)).db;
  const team = await db.query.teams.findFirst({ where: eq(t.teams.id, teamId) });
  if (!team) notFound();
  const history = await getTeamFte(db, team.id);
  const now = fteOn(history, today());
  const mode = await getCapacityMode(await getDb());
  return (
    <>
      <p className="muted"><a href={`/p/${projectId}/teams/${team.id}`}>← Capacity</a></p>
      <h2>Team FTE</h2>
      <p className="muted">
        In high-level mode the team&apos;s capacity starts from this number, not from its members.
        {mode === "Detailed" && " The system is in detailed mode at the moment, so this is not used yet."}
      </p>
      {saved && <p role="status" className="notice">Saved.</p>}
      <section aria-label="FTE today"><p>FTE today: <strong>{now ?? "not set"}</strong></p></section>
      <FteForm teamId={team.id} today={today()} />
      <table aria-label="FTE history">
        <thead><tr><th>Effective from</th><th>FTE</th><th>Reason</th></tr></thead>
        <tbody>
          {history.length === 0 && <tr><td colSpan={3} className="empty">No FTE yet.</td></tr>}
          {history.map((h) => <tr key={h.id}><td>{showDate(h.effectiveFrom)}</td><td>{h.fte}</td><td>{h.reason ?? ""}</td></tr>)}
        </tbody>
      </table>
    </>
  );
}
