import { describe, expect, it } from "vitest";
import { parseReleaseList, sprintReleases } from "./releases";

// FR-23 (sean, 1 Dec 2026): a project's releases are Legal or Functional; each sprint gets a Legal release ID and a
// Functional release ID: the release of that kind whose development & test phase covers most of the sprint's working days.

const pasted = `Release\tPhase\tStart (Mon)\tEnd (Fri)
84.45.00\t84.45.00 Development & Test\t12/10/2026\t22/01/2027
84.44.07 LEGAL\t84.44.07 Development & Test\t11/01/2027\t19/02/2027
84.45.02\t84.45.02 Development & Test\t22/02/2027\t14/05/2027
Q2->Q3 2027 LEGAL\tQ2->Q3 Development & Test\t10/05/2027\t28/05/2027`;

describe("parseReleaseList", () => {
  it("reads the release plan as pasted from Excel (tabs), skipping the heading line; LEGAL in the ID makes it Legal", () => {
    expect(parseReleaseList(pasted)).toEqual({ errors: [], releases: [
      { releaseId: "84.45.00", kind: "Functional", phase: "84.45.00 Development & Test", start: "2026-10-12", end: "2027-01-22" },
      { releaseId: "84.44.07 LEGAL", kind: "Legal", phase: "84.44.07 Development & Test", start: "2027-01-11", end: "2027-02-19" },
      { releaseId: "84.45.02", kind: "Functional", phase: "84.45.02 Development & Test", start: "2027-02-22", end: "2027-05-14" },
      { releaseId: "Q2->Q3 2027 LEGAL", kind: "Legal", phase: "Q2->Q3 Development & Test", start: "2027-05-10", end: "2027-05-28" },
    ] });
  });

  it("also reads commas and YYYY-MM-DD, and lists every bad line", () => {
    expect(parseReleaseList("R1,Dev,2027-01-04,2027-01-29").releases).toHaveLength(1);
    expect(parseReleaseList("R1\tDev\t31/02/2027\t01/03/2027\nR2\tDev\t05/03/2027\t01/03/2027\nR3\n").errors).toEqual([
      'Line 1: "31/02/2027" is not a real date (use DD/MM/YYYY or YYYY-MM-DD)',
      "Line 2: the end is before the start",
      "Line 3: needs Release, Phase, Start and End",
    ]);
    expect(parseReleaseList("R1\tDev\t04/01/2027\t29/01/2027\nR1\tDev\t01/02/2027\t26/02/2027").errors).toEqual(["Line 2: R1 is also on line 1"]);
    expect(parseReleaseList("Release\tPhase\tStart\tEnd\n").errors).toEqual(["There are no releases in the list"]);
  });
});

describe("sprintReleases", () => {
  const releases = parseReleaseList(pasted).releases;

  it("a sprint inside a release's phase gets that release", () => {
    expect(sprintReleases({ start: "2026-11-09", end: "2026-11-22" }, releases)).toEqual({ legal: null, functional: "84.45.00" });
  });

  it("a sprint across two releases gets the one covering most of its working days", () => {
    // 18–31 Jan 2027: 5 working days in 84.45.00 (to Fri 22 Jan), 5 after it; Legal 84.44.07 covers all 10.
    expect(sprintReleases({ start: "2027-01-18", end: "2027-01-31" }, releases)).toEqual({ legal: "84.44.07 LEGAL", functional: "84.45.00" });
    // 15–28 Feb 2027: 5 working days in 84.45.02 (from Mon 22 Feb), and 5 in 84.44.07 LEGAL (to Fri 19 Feb).
    expect(sprintReleases({ start: "2027-02-15", end: "2027-02-28" }, releases)).toEqual({ legal: "84.44.07 LEGAL", functional: "84.45.02" });
  });

  it("a sprint in a gap between releases has none", () => {
    expect(sprintReleases({ start: "2027-02-01", end: "2027-02-14" }, releases)).toEqual({ legal: "84.44.07 LEGAL", functional: null });
  });
});
