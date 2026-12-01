import { getReleasePlan } from "@/src/application/releases";
import { getSprintCalendar } from "@/src/application/sprintCalendar";
import { listProjects } from "@/src/infrastructure/db/projectDatabases";
import { getDb, getProjectDb, today } from "@/src/infrastructure/db/appDb";
import { sharedDb } from "@/app/lib/project";
import { formatDate } from "@/app/lib/format";
import { ExtendSprintCalendarForm, SetUpSprintCalendarForm } from "./SetUpForm";

export const dynamic = "force-dynamic";

/** Reference data, Sprint calendar tab (sean, 15 Nov 2026): the one sprint calendar every project uses. */
export default async function SprintCalendar({ searchParams }: { searchParams: Promise<{ extended?: string; project?: string }> }) {
  const { extended, project: chosen } = await searchParams;
  const view = await getSprintCalendar(await sharedDb(), today());
  // FR-23 (sean, 1 Dec 2026): each project has its own releases, so the sprints show one project's Legal and Functional
  // release IDs. Starts on the first project that has a release plan. Releases need no team sync, so getProjectDb.
  const projects = (await listProjects(await getDb())).filter((p) => !p.archivedAt);
  const plans = await Promise.all(projects.map(async (p) => ({ project: p, plan: await getReleasePlan(await getProjectDb(p.id), await sharedDb(), today()) })));
  const shown = plans.find((x) => x.project.id === chosen) ?? plans.find((x) => x.plan.releases.length > 0) ?? null;
  const releasesFor = new Map((shown?.plan.sprints ?? []).map((s) => [s.id, s]));
  const none = <span className="empty">–</span>;
  if (!view.settings) {
    return (
      <>
        <h2>Sprint calendar</h2>
        <p className="muted">Not set up yet. Every project will use this calendar. Sprints are numbered from the first one (S001, S002…),
          and quarters follow the calendar year.</p>
        <SetUpSprintCalendarForm />
      </>
    );
  }
  const { firstSprintStart, sprintLengthDays, sprintPrefix } = view.settings;
  return (
    <>
      <h2>Sprint calendar</h2>
      <p>First sprint starts {formatDate(firstSprintStart)} · {sprintLengthDays}-day sprints · named {sprintPrefix}001, {sprintPrefix}002…</p>
      <p className="muted">Every project uses this calendar. Sprints and quarters are created automatically up to the end of next quarter.
        The calendar can&apos;t be changed once sprints exist, because plans and overrides are attached to them.</p>

      <h3>Extend the calendar</h3>
      <p className="muted">
        {view.extendedTo ? `Extended to the end of ${view.extendedTo}. ` : ""}
        Create sprints and quarters further ahead than the automatic range. Sprint numbers don&apos;t change, and every project gets the
        new sprints and quarters the next time a team planner is opened. An extension can only move later.
      </p>
      {extended && <p role="status" className="notice">Saved. The calendar now runs to the end of {extended}.</p>}
      <ExtendSprintCalendarForm choices={laterQuarters(view.quarters.at(-1)?.id ?? null, today())} />

      <form method="get" aria-label="Releases for" className="inline-form">
        <label>Releases for project{" "}
          <select name="project" defaultValue={shown?.project.id ?? ""}>
            <option value="">(none)</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>{" "}
        <button type="submit" className="secondary">Show</button>
      </form>
      {shown && shown.plan.releases.length === 0 && (
        <p className="muted">{shown.project.name} has no releases yet: paste its plan under Projects → {shown.project.name} → Releases and sprints.</p>
      )}
      <table className="members narrow">
        <caption>Sprints</caption>
        <thead><tr><th>Sprint</th><th>Starts</th><th>Ends</th><th>Quarter</th><th>Legal release ID</th><th>Functional release ID</th><th></th></tr></thead>
        <tbody>
          {view.sprints.map((s) => (
            <tr key={s.id} className={s.current ? "current" : ""}>
              <td>{s.id}</td><td>{formatDate(s.start)}</td><td>{formatDate(s.end)}</td><td>{s.parentId}</td>
              <td>{releasesFor.get(s.id)?.legal ?? none}</td><td>{releasesFor.get(s.id)?.functional ?? none}</td>
              <td>{s.current ? "Current" : ""}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="members narrow">
        <caption>Quarters</caption>
        <thead><tr><th>Quarter</th><th>Starts</th><th>Ends</th><th></th></tr></thead>
        <tbody>
          {view.quarters.map((q) => (
            <tr key={q.id}><td>{q.id}</td><td>{formatDate(q.start)}</td><td>{formatDate(q.end)}</td><td>{q.current ? "Current" : ""}</td></tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/** The quarters after `last`, up to the end of the tenth calendar year from today, e.g. ["2028-Q1", …, "2036-Q4"]. */
function laterQuarters(last: string | null, todayDate: string): string[] {
  const lastYear = Number(todayDate.slice(0, 4)) + 10;
  const choices: string[] = [];
  for (let year = Number(todayDate.slice(0, 4)); year <= lastYear; year++) {
    for (let q = 1; q <= 4; q++) {
      const id = `${year}-Q${q}`;
      if (!last || id > last) choices.push(id);
    }
  }
  return choices;
}
