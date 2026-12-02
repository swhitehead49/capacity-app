import { EXPORT_COLUMNS, exportCells, getCapacityExport } from "@/src/application/capacityExport";
import { ensurePeriods } from "@/src/application/ensurePeriods";
import { writeXlsx } from "@/src/infrastructure/export/xlsx";
import { getDb, today } from "@/src/infrastructure/db/appDb";
import { projectDb } from "@/app/lib/project";

export const dynamic = "force-dynamic";

/** FR-19d (sean, 2 Dec 2026): downloads the project's capacity as an Excel file, one row per sprint and team. */
export async function GET(_request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const { project, db } = await projectDb(projectId);
  const shared = await getDb();
  await ensurePeriods(db, today(), shared);
  const rows = await getCapacityExport(db, { today: today() }, shared);
  const file = writeXlsx({ sheet: "Capacity", columns: EXPORT_COLUMNS, rows: exportCells(rows) });
  const name = `Capacity ${project.name} ${today()}.xlsx`.replace(/[^\w .&()-]/g, "");
  return new Response(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
