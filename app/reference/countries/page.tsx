import Link from "next/link";
import { getCapacityMode, listCountryAdjustments } from "@/src/application/highLevel";
import { sharedDb } from "@/app/lib/project";
import { CapacityModeForm } from "./CountryForms";

export const dynamic = "force-dynamic";

const pct = (fraction: number) => `${Math.round(fraction * 1000) / 10}%`;

/** Reference data, Countries tab (FR-22, sean, 1 Dec 2026): the capacity mode, and each country's adjustment. */
export default async function Countries({ searchParams }: { searchParams: Promise<{ saved?: string; mode?: string; copied?: string }> }) {
  const { saved, mode: modeSaved, copied } = await searchParams;
  const shared = await sharedDb();
  const mode = await getCapacityMode(shared);
  const countries = await listCountryAdjustments(shared);
  return (
    <>
      <h2>Capacity mode</h2>
      <p className="muted">
        In high-level mode a team&apos;s capacity is its FTE (set on the team&apos;s Capacity tab), less its country&apos;s
        adjustment below. Team members, leave and public holiday calendars are not used.
      </p>
      {modeSaved && <p role="status" className="notice">Capacity mode saved.</p>}
      <CapacityModeForm mode={mode} />

      <h2>Countries</h2>
      <p className="muted">
        For each country, the days a person typically loses in a year. Out of 261 working days, they give the country&apos;s
        adjustment factor. A team uses the country of its base location.
      </p>
      {saved && <p role="status" className="notice">Saved {saved}.</p>}
      {copied && <p role="status" className="notice">Copied {copied.split(":")[0]}&apos;s settings to {copied.split(":")[1]?.split(",").join(", ")}.</p>}
      <table aria-label="Countries">
        <thead>
          <tr><th>Country</th><th>Public holidays</th><th>Personal holidays</th><th>Sick days</th><th>Days lost a year</th><th>Adjustment factor</th><th></th></tr>
        </thead>
        <tbody>
          {countries.length === 0 && <tr><td colSpan={7} className="empty">No countries yet: add a location first.</td></tr>}
          {countries.map(({ country, adjustment: a }) => (
            <tr key={country}>
              <td>{country}</td>
              {a ? (
                <>
                  <td>{a.publicHolidays}</td><td>{a.personalHolidays}</td><td>{a.sickDays}</td><td>{a.lostDays}</td><td>{pct(a.factor)}</td>
                </>
              ) : <td colSpan={5} className="empty">Not set yet</td>}
              <td><Link href={`/reference/countries/${country}`}>{a ? "Edit" : "Set"}</Link></td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
