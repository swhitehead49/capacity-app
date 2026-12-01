import Link from "next/link";
import { getReleasePlan } from "@/src/application/releases";
import { showDate } from "@/src/domain/shared/dates";
import { today } from "@/src/infrastructure/db/appDb";
import { projectDb, sharedDb } from "@/app/lib/project";
import { removeReleaseAction } from "./actions";
import { ReleaseForm } from "./ReleaseForm";

export const dynamic = "force-dynamic";

/**
 * FR-23 (sean, 1 Dec 2026): the project's release plan, and each sprint of the shared calendar with its Legal and
 * Functional release: of each kind, the release whose development & test phase covers most of the sprint's working days.
 */
export default async function ProjectReleases({ params, searchParams }: {
  params: Promise<{ projectId: string }>; searchParams: Promise<{ loaded?: string; removed?: string; error?: string }>;
}) {
  const { projectId } = await params;
  const { loaded, removed, error } = await searchParams;
  const { project, db } = await projectDb(projectId);
  const { releases, sprints } = await getReleasePlan(db, await sharedDb(), today());
  const none = <span className="empty">–</span>;
  return (
    <>
      <p className="muted"><Link href={`/reference/projects/${project.id}`}>← Set up {project.name}</Link></p>
      <h2>Releases for {project.name}</h2>
      <p className="muted">
        A release with LEGAL in its ID is a Legal release; any other is a Functional release. Each sprint gets the release
        of each kind whose development &amp; test phase covers most of its working days.
      </p>
      {loaded && <p role="status" className="notice">Loaded {loaded} release{loaded === "1" ? "" : "s"}.</p>}
      {removed && <p role="status" className="notice">Removed {removed}.</p>}
      {error && <div role="alert" className="errors">{error.split("\n").map((e) => <p key={e}>{e}</p>)}</div>}

      <table aria-label="Releases">
        <thead><tr><th>Release</th><th>Kind</th><th>Phase</th><th>Start</th><th>End</th><th></th></tr></thead>
        <tbody>
          {releases.length === 0 && <tr><td colSpan={6} className="empty">No releases yet: paste the release plan below.</td></tr>}
          {releases.map((r) => (
            <tr key={r.id}>
              <td>{r.releaseId}</td><td>{r.kind}</td><td>{r.phase}</td><td>{showDate(r.startDate)}</td><td>{showDate(r.endDate)}</td>
              <td>
                <form action={removeReleaseAction}>
                  <input type="hidden" name="projectId" value={project.id} />
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="releaseId" value={r.releaseId} />
                  <button type="submit" className="secondary" aria-label={`Remove ${r.releaseId}`}>Remove</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>Load the release plan</h3>
      <p className="muted">Copy the rows from the spreadsheet (with or without the heading row) and paste them here. Dates as
        DD/MM/YYYY. Loading replaces the whole plan above.</p>
      <ReleaseForm />

      <h3>Sprints and releases</h3>
      <table aria-label="Sprints and releases">
        <thead><tr><th>Sprint</th><th>Start</th><th>End</th><th>Legal release ID</th><th>Functional release ID</th></tr></thead>
        <tbody>
          {sprints.length === 0 && <tr><td colSpan={5} className="empty">No sprint calendar yet.</td></tr>}
          {sprints.map((s) => (
            <tr key={s.id} className={s.current ? "current" : undefined}>
              <td>{s.id}{s.current ? " (current)" : ""}</td><td>{showDate(s.start)}</td><td>{showDate(s.end)}</td>
              <td>{s.legal ?? none}</td><td>{s.functional ?? none}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
