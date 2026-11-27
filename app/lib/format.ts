import { showDate } from "@/src/domain/shared/dates";

/** FR-21: "2026-11-30" → "30/11/2026"; blank stays blank. */
export function formatDate(date: string | null): string {
  return showDate(date);
}

/** 0.9 → "90"; blank stays blank. */
export function percent(fraction: number | null): string {
  return fraction === null ? "" : String(Math.round(fraction * 10000) / 100);
}
