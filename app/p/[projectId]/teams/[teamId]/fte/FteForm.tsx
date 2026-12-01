"use client";

import { ActionForm } from "@/app/lib/ActionForm";
import { setTeamFteAction } from "./actions";

export function FteForm({ teamId, today }: { teamId: string; today: string }) {
  return (
    <ActionForm action={setTeamFteAction} hidden={{ teamId }} values={{ effectiveFrom: today }} submitLabel="Save FTE" label="Set FTE">
      {(v) => (
        <div className="grid">
          <label>FTE<input name="fte" type="number" step="any" min="0" defaultValue={v.fte} /></label>
          <label>Effective from<input name="effectiveFrom" type="date" defaultValue={v.effectiveFrom} /></label>
          <label>Reason<input name="reason" defaultValue={v.reason} /></label>
        </div>
      )}
    </ActionForm>
  );
}
