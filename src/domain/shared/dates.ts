// FR-21 (sean, 27 Nov 2026): every date in the app is shown as dd/mm/yyyy. Pure.

/** "2026-11-30" → "30/11/2026"; blank stays blank. Works on the text, so it never shifts with time zones. */
export function showDate(date: string | null | undefined): string {
  if (!date) return "";
  const [year, month, day] = date.slice(0, 10).split("-");
  return `${day}/${month}/${year}`;
}

const moment = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/London",
});

/** A moment (such as when a calendar was loaded) as "27/11/2026 14:05", in UK time. */
export function showDateTime(at: Date): string {
  return moment.format(at).replace(",", "");
}
