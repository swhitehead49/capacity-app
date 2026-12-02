import { describe, expect, it } from "vitest";
import { readStartingAllocation } from "./startingAllocation";

// sean, 2 Dec 2026: "import is failing, saying team capacity totals don't add up to 100% but they do".
const cells = (values: Partial<Record<string, string>>) => ({
  overhead: "", contingency: "", run: "", fix: "", sustain: "", change: "", enabling: "", ...values,
});

describe("readStartingAllocation", () => {
  it("keeps the precision Excel saves, so thirds that show as 100 in Total_Pct add up to 100", () => {
    const third = "33.3333333333333";
    const result = readStartingAllocation(cells({ overhead: third, run: third, change: "33.3333333333334" }));
    expect(result.errors).toEqual([]);
    expect(result.allocation?.overhead).toBeCloseTo(1 / 3, 6);
  });

  it("accepts values with up to two decimals that add up to 100, such as 33.33 + 33.33 + 33.34", () => {
    expect(readStartingAllocation(cells({ overhead: "33.33", run: "33.33", change: "33.34" })).errors).toEqual([]);
  });

  it("reads 20% and a comma decimal (12,5) as well as 20 and 12.5", () => {
    const result = readStartingAllocation(cells({ overhead: "20%", run: "12,5", sustain: "17.5", change: "50" }));
    expect(result.errors).toEqual([]);
    expect(result.allocation).toMatchObject({ overhead: 0.2, split: { run: 0.125, sustain: 0.175, change: 0.5 } });
  });

  it("reads fractions saved from %-formatted cells (0.2 = 20%) when every filled value is 1 or less and they add up to 1", () => {
    const result = readStartingAllocation(cells({ overhead: "0.2", run: "0.4", sustain: "0.16", change: "0.24" }));
    expect(result.errors).toEqual([]);
    expect(result.allocation).toMatchObject({ overhead: 0.2, split: { run: 0.4, sustain: 0.16, change: 0.24 } });
  });

  it("still refuses a split that really doesn't add up, saying the total", () => {
    expect(readStartingAllocation(cells({ overhead: "20", run: "50" })).errors[0]).toContain("they add up to 70%");
  });
});
