"use server";

import { redirect } from "next/navigation";
import { loadReleases, removeRelease } from "@/src/application/releases";
import { formProject, projectDb } from "@/app/lib/project";
import { failed, type FormState } from "@/app/lib/formState";

const ACTOR = "Capacity Admin";
const page = (projectId: string, params: Record<string, string>) =>
  `/reference/projects/${encodeURIComponent(projectId)}/releases?${new URLSearchParams(params)}`;

/** FR-23: load the project's release plan as pasted, replacing the old one. */
export async function loadReleasesAction(previous: FormState, form: FormData): Promise<FormState> {
  const projectId = formProject(form);
  const result = await loadReleases((await projectDb(projectId)).db, ACTOR, { text: String(form.get("plan") ?? "") });
  if (!result.ok) return failed(previous, form, result.errors);
  redirect(page(projectId, { loaded: String(result.count) }));
}

/** FR-23: remove one release. */
export async function removeReleaseAction(form: FormData) {
  const projectId = String(form.get("projectId") ?? "");
  const result = await removeRelease((await projectDb(projectId)).db, ACTOR, { id: Number(form.get("id")) });
  redirect(page(projectId, result.ok ? { removed: String(form.get("releaseId") ?? "") } : { error: result.errors.join("\n") }));
}
