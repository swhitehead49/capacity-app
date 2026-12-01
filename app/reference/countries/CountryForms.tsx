"use client";

import { useState } from "react";
import { ActionForm, type Values } from "@/app/lib/ActionForm";
import { copyCountryAdjustmentAction, saveCountryAdjustmentAction, setCapacityModeAction } from "./actions";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WORKING_DAYS_A_YEAR = 261;
const num = (s: string | undefined) => (s === undefined || s.trim() === "" ? 0 : Number(s));
const show = (n: number, places = 2) => (Number.isFinite(n) ? String(Math.round(n * 10 ** places) / 10 ** places) : "–");

/** FR-22: High level or Detailed. Detailed is switched off for now (sean, 1 Dec 2026). */
export function CapacityModeForm({ mode }: { mode: string }) {
  return (
    <ActionForm action={setCapacityModeAction} hidden={{}} values={{ mode }} submitLabel="Save mode" label="Capacity mode">
      {(v) => (
        <div className="grid">
          <label className="check"><input type="radio" name="mode" value="High level" defaultChecked={v.mode === "High level"} /> High level: each team&apos;s FTE, less its country&apos;s adjustment</label>
          <label className="check"><input type="radio" name="mode" value="Detailed" defaultChecked={v.mode === "Detailed"} disabled /> Detailed: from team members, their leave and public holidays (switched off for now)</label>
        </div>
      )}
    </ActionForm>
  );
}

/** The three annual numbers and the twelve monthly percentages, with the factor, days and total worked out as you type. */
export function CountryAdjustmentForm({ country, values }: { country: string; values: Values }) {
  return (
    <ActionForm action={saveCountryAdjustmentAction} hidden={{ country }} values={values} submitLabel="Save" label="Country adjustment">
      {(v) => <Fields v={v} />}
    </ActionForm>
  );
}

function Fields({ v }: { v: Values }) {
  const [annual, setAnnual] = useState({ publicHolidays: v.publicHolidays ?? "", personalHolidays: v.personalHolidays ?? "", sickDays: v.sickDays ?? "" });
  const [shares, setShares] = useState(Array.from({ length: 12 }, (_, i) => v[`month${i + 1}`] ?? ""));
  const lostDays = num(annual.publicHolidays) + num(annual.personalHolidays) + num(annual.sickDays);
  const total = shares.reduce((sum, s) => sum + num(s), 0);
  const adds = Math.abs(total - 100) <= 0.01;
  const annualField = (name: keyof typeof annual, label: string) => (
    <label>{label}<input name={name} type="number" step="any" min="0" value={annual[name]}
      onChange={(e) => setAnnual({ ...annual, [name]: e.target.value })} /></label>
  );
  return (
    <>
      <div className="grid">
        {annualField("publicHolidays", "Public holidays (days a year)")}
        {annualField("personalHolidays", "Personal holidays (days a year)")}
        {annualField("sickDays", "Sick days (days a year)")}
      </div>
      <p role="status" aria-label="Adjustment factor">
        {show(lostDays)} days lost a year ÷ {WORKING_DAYS_A_YEAR} working days = adjustment factor <strong>{show((lostDays / WORKING_DAYS_A_YEAR) * 100, 1)}%</strong>
      </p>
      <table aria-label="Months" className="compact">
        <thead><tr><th>Month</th><th>% of the year&apos;s lost days</th><th>Days lost</th></tr></thead>
        <tbody>
          {MONTHS.map((month, i) => (
            <tr key={month}>
              <td>{month}</td>
              <td><input name={`month${i + 1}`} aria-label={`${month} %`} type="number" step="any" min="0" value={shares[i]}
                onChange={(e) => setShares(shares.map((s, j) => (j === i ? e.target.value : s)))} /></td>
              <td>{show((lostDays * num(shares[i])) / 100)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><th>Total</th><td aria-label="Total %" className={adds ? "ok" : "bad"}>{show(total)}%{adds ? "" : " (must be 100%)"}</td><td>{show((lostDays * total) / 100)}</td></tr>
        </tfoot>
      </table>
      <p className="muted hint">
        Each month starts at an equal share (8.33%). Move days to the months people are away, for example more in August.
      </p>
      <button type="button" className="secondary" onClick={() => setShares(Array.from({ length: 12 }, () => String(Math.round((100 / 12) * 10000) / 10000)))}>
        Spread equally
      </button>
    </>
  );
}

/** Copy this country's settings to others; those that already have their own are replaced (sean, 1 Dec 2026). */
export function CopyCountryForm({ country, others }: { country: string; others: { country: string; hasSettings: boolean }[] }) {
  const [ticked, setTicked] = useState<string[]>([]);
  const all = others.map((o) => o.country);
  const replacing = others.filter((o) => o.hasSettings && ticked.includes(o.country)).map((o) => o.country);
  return (
    <ActionForm action={copyCountryAdjustmentAction} hidden={{ country }} values={{}} submitLabel="Copy" label="Copy to other countries">
      {() => (
        <>
          <label className="check">
            <input type="checkbox" checked={ticked.length === all.length && all.length > 0}
              onChange={(e) => setTicked(e.target.checked ? all : [])} /> All countries
          </label>
          <div className="grid">
            {others.map((o) => (
              <label key={o.country} className="check">
                <input type="checkbox" name="to" value={o.country} checked={ticked.includes(o.country)}
                  onChange={(e) => setTicked(e.target.checked ? [...ticked, o.country] : ticked.filter((c) => c !== o.country))} />
                {" "}{o.country}{o.hasSettings ? " (has its own settings)" : ""}
              </label>
            ))}
          </div>
          {replacing.length > 0 && (
            <p role="note" className="errors">This replaces the settings {replacing.join(", ")} already {replacing.length === 1 ? "has" : "have"}.</p>
          )}
        </>
      )}
    </ActionForm>
  );
}
