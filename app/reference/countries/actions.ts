"use server";

import { redirect } from "next/navigation";
import { copyCountryAdjustment, saveCountryAdjustment, setCapacityMode, type CapacityMode } from "@/src/application/highLevel";
import { sharedDb } from "@/app/lib/project";
import { failed, type FormState } from "@/app/lib/formState";

const ACTOR = "Capacity Admin";
const text = (form: FormData, name: string) => String(form.get(name) ?? "");

/** FR-22: the system-wide capacity mode. */
export async function setCapacityModeAction(previous: FormState, form: FormData): Promise<FormState> {
  const result = await setCapacityMode(await sharedDb(), ACTOR, text(form, "mode") as CapacityMode);
  if (!result.ok) return failed(previous, form, result.errors);
  redirect("/reference/countries?mode=1");
}

/** FR-22: a country's annual days lost and how they spread over the months. */
export async function saveCountryAdjustmentAction(previous: FormState, form: FormData): Promise<FormState> {
  const country = text(form, "country");
  const result = await saveCountryAdjustment(await sharedDb(), ACTOR, {
    country,
    publicHolidays: text(form, "publicHolidays"),
    personalHolidays: text(form, "personalHolidays"),
    sickDays: text(form, "sickDays"),
    monthShares: Array.from({ length: 12 }, (_, i) => text(form, `month${i + 1}`)),
  });
  if (!result.ok) return failed(previous, form, result.errors);
  redirect(`/reference/countries?saved=${encodeURIComponent(country.trim().toUpperCase())}`);
}

/** Copy this country's settings to the countries ticked (sean, 1 Dec 2026). */
export async function copyCountryAdjustmentAction(previous: FormState, form: FormData): Promise<FormState> {
  const from = text(form, "country");
  const to = form.getAll("to").map(String);
  const result = await copyCountryAdjustment(await sharedDb(), ACTOR, { from, to });
  if (!result.ok) return failed(previous, form, result.errors);
  redirect(`/reference/countries?copied=${encodeURIComponent(`${from}:${to.join(",")}`)}`);
}
