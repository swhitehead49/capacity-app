import Link from "next/link";
import { notFound } from "next/navigation";
import { listCountryAdjustments } from "@/src/application/highLevel";
import { evenMonthShares } from "@/src/domain/capacity/highLevel";
import { sharedDb } from "@/app/lib/project";
import { CopyCountryForm, CountryAdjustmentForm } from "../CountryForms";

export const dynamic = "force-dynamic";

/** FR-22: set one country's annual days lost and spread them over the months (the twelve must total 100%). */
export default async function CountryAdjustment({ params }: { params: Promise<{ country: string }> }) {
  const { country } = await params;
  const all = await listCountryAdjustments(await sharedDb());
  const row = all.find((c) => c.country === country.toUpperCase());
  if (!row) notFound();
  const a = row.adjustment;
  const shares = a?.monthShares ?? evenMonthShares();
  const values = {
    publicHolidays: a ? String(a.publicHolidays) : "",
    personalHolidays: a ? String(a.personalHolidays) : "",
    sickDays: a ? String(a.sickDays) : "",
    ...Object.fromEntries(shares.map((s, i) => [`month${i + 1}`, String(Math.round(s * 10000) / 10000)])),
  };
  return (
    <>
      <p className="muted"><Link href="/reference/countries">← Countries</Link></p>
      <h2>{row.country}: days lost a year</h2>
      <CountryAdjustmentForm country={row.country} values={values} />
      <h3>Copy to other countries</h3>
      {a ? (
        <CopyCountryForm country={row.country} others={all.filter((c) => c.country !== row.country).map((c) => ({ country: c.country, hasSettings: c.adjustment !== null }))} />
      ) : <p className="muted">Save {row.country}&apos;s settings first, then you can copy them to other countries.</p>}
    </>
  );
}
