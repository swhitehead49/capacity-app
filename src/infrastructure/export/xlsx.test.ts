import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { writeXlsx } from "./xlsx";

// FR-19d (sean, 2 Dec 2026): the capacity export is a real Excel file. These tests unzip it again and look inside.

/** Reads every file out of a zip (enough of the format for these tests). */
function unzip(zip: Buffer): Map<string, string> {
  const files = new Map<string, string>();
  const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const count = zip.readUInt16LE(end + 10);
  let at = zip.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    const method = zip.readUInt16LE(at + 10);
    const size = zip.readUInt32LE(at + 20);
    const nameLength = zip.readUInt16LE(at + 28);
    const extra = zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    const name = zip.subarray(at + 46, at + 46 + nameLength).toString("utf8");
    const local = zip.readUInt32LE(at + 42);
    const dataStart = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    const data = zip.subarray(dataStart, dataStart + size);
    files.set(name, (method === 8 ? inflateRawSync(data) : data).toString("utf8"));
    at += 46 + nameLength + extra;
  }
  return files;
}

describe("writeXlsx (FR-19d)", () => {
  const file = writeXlsx({
    sheet: "Capacity",
    columns: [
      { heading: "Sprint", kind: "text" },
      { heading: "Start", kind: "date" },
      { heading: "Available", kind: "number" },
    ],
    rows: [["S001", "2026-10-26", 12.345], ["S002 & <more>", null, null]],
  });
  const files = unzip(file);

  it("is a zip holding the parts Excel needs", () => {
    expect(file.subarray(0, 2).toString()).toBe("PK");
    for (const part of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/worksheets/sheet1.xml"]) {
      expect(files.has(part), part).toBe(true);
    }
    expect(files.get("xl/workbook.xml")).toContain('name="Capacity"');
  });

  it("writes the headings, text (made safe for XML), real numbers and real dates", () => {
    const sheet = files.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).toContain("<t>Sprint</t>");
    expect(sheet).toContain("<t>S002 &amp; &lt;more&gt;</t>");
    expect(sheet).toContain("<v>12.35</v>"); // numbers are rounded to 2 decimals
    expect(sheet).toContain("<v>46321</v>"); // 26/10/2026 as an Excel date number
  });

  it("leaves blank cells empty, filters the heading row and keeps it in view", () => {
    const sheet = files.get("xl/worksheets/sheet1.xml")!;
    expect(sheet).not.toContain("<v></v>");
    expect(sheet).toContain('<autoFilter ref="A1:C3"/>');
    expect(sheet).toContain('state="frozen"');
  });
});
