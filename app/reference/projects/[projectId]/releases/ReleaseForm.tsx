"use client";

import { ActionForm } from "@/app/lib/ActionForm";
import { loadReleasesAction } from "./actions";

/** FR-23: paste the release plan (Release, Phase, Start, End) straight from the spreadsheet. */
export function ReleaseForm() {
  return (
    <ActionForm action={loadReleasesAction} hidden={{}} values={{}} submitLabel="Load release plan" label="Load release plan">
      {(v) => (
        <label>Release plan (Release, Phase, Start, End: one release per line)
          <textarea name="plan" rows={10} defaultValue={v.plan} placeholder={"84.45.00\t84.45.00 Development & Test\t12/10/2026\t22/01/2027"} />
        </label>
      )}
    </ActionForm>
  );
}
