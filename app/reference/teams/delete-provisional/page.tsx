import Link from "next/link";
import { eq } from "drizzle-orm";
import * as t from "@/src/infrastructure/db/schema";
import { sharedDb } from "@/app/lib/project";
import { DeleteProvisionalTeamsForm } from "../MasterTable";

export const dynamic = "force-dynamic";

/** FR-18q (sean, 22 Nov 2026; 1 Dec 2026: used ones too): asks before every Provisional team is deleted with all its data. */
export default async function ConfirmDeleteProvisional() {
  const teams = await (await sharedDb()).select({ id: t.teams.id }).from(t.teams).where(eq(t.teams.idStatus, "Provisional"));
  return (
    <>
      <p className="muted"><Link href="/reference/teams">← Teams</Link></p>
      <h2>Delete all provisional teams?</h2>
      {teams.length === 0 ? <p>There are no provisional teams.</p> : (
        <>
          <p>This deletes the {teams.length} teams whose ID status is Provisional from the master list and every project. It can&apos;t be undone.
            Confirmed teams stay. A provisional team is deleted even if a project uses it, together with all its data in every project:
            its memberships, the people who are only on that team and their leave, its FTE, defaults and overrides.</p>
          <DeleteProvisionalTeamsForm count={teams.length} />
        </>
      )}
      <p><Link href="/reference/teams">Cancel, keep the teams</Link></p>
    </>
  );
}
