"use server";

import { redirect } from "next/navigation";
import { setTeamFte } from "@/src/application/highLevel";
import { formProject, projectDb } from "@/app/lib/project";
import { failed, type FormState } from "@/app/lib/formState";

const ACTOR = "Capacity Admin";

/** FR-22: set the team's FTE from a date (high-level mode). */
export async function setTeamFteAction(previous: FormState, form: FormData): Promise<FormState> {
  const projectId = formProject(form);
  const teamId = String(form.get("teamId"));
  const read = (name: string) => String(form.get(name) ?? "");
  const result = await setTeamFte((await projectDb(projectId)).db, ACTOR, {
    teamId, effectiveFrom: read("effectiveFrom"), fte: read("fte"), reason: read("reason"),
  });
  if (!result.ok) return failed(previous, form, result.errors);
  redirect(`/p/${projectId}/teams/${teamId}/fte?saved=1`);
}
