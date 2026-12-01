import { expect, test } from "@playwright/test";

// FR-22 (sean, 1 Dec 2026): high-level mode. The demo data stays in Detailed mode (switching is one-way while
// Detailed is switched off), so these tests set the inputs without switching the shared test system over.

test.describe("Admin: Reference data → Countries", () => {
  test.use({ storageState: "tests/e2e/admin-role.json" });

  test("shows the capacity mode, with Detailed switched off for choosing", async ({ page }) => {
    await page.goto("/reference/countries");
    const form = page.getByRole("form", { name: "Capacity mode" });
    await expect(form.getByLabel(/High level/)).toBeEnabled();
    await expect(form.getByLabel(/Detailed/)).toBeDisabled();
  });

  test("set a country's days lost a year: the factor and monthly total are worked out as you type", async ({ page }) => {
    await page.goto("/reference/countries");
    await page.getByRole("table", { name: "Countries" }).getByRole("row", { name: /^DE/ }).getByRole("link").click();
    const form = page.getByRole("form", { name: "Country adjustment" });
    await form.getByLabel("Public holidays (days a year)").fill("10");
    await form.getByLabel("Personal holidays (days a year)").fill("30");
    await form.getByLabel("Sick days (days a year)").fill("5");
    await expect(form.getByRole("status", { name: "Adjustment factor" })).toContainText("45 days lost a year ÷ 261 working days = adjustment factor 17.2%");
    await form.getByLabel("Aug %").fill("20");
    await expect(form.getByLabel("Total %")).toContainText("must be 100%");
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("alert", { name: "Problems saving" })).toContainText("must add up to 100%");
    await form.getByRole("button", { name: "Spread equally" }).click();
    await form.getByRole("button", { name: "Save" }).click();
    await expect(page).toHaveURL(/\/reference\/countries\?saved=DE$/);
    await expect(page.getByRole("table", { name: "Countries" }).getByRole("row", { name: /^DE/ })).toContainText("17.2%");
  });
});

test("an Engineering manager sets a team's FTE from a date", async ({ page }) => {
  await page.goto("/p/default/teams/T001/fte");
  const form = page.getByRole("form", { name: "Set FTE" });
  await form.getByLabel("FTE").fill("6.5");
  await form.getByLabel("Effective from").fill("2026-11-01");
  await form.getByRole("button", { name: "Save FTE" }).click();
  await expect(page.getByRole("region", { name: "FTE today" })).toContainText("6.5");
  await expect(page.getByRole("table", { name: "FTE history" })).toContainText("01/11/2026");
});

// sean, 1 Dec 2026: copy one country's settings to other countries.
test.describe("Admin: copy a country's settings", () => {
  test.use({ storageState: "tests/e2e/admin-role.json" });

  test("copies DE's settings to the countries ticked", async ({ page }) => {
    await page.goto("/reference/countries/DE");
    const set = page.getByRole("form", { name: "Country adjustment" });
    await set.getByLabel("Public holidays (days a year)").fill("10");
    await set.getByLabel("Personal holidays (days a year)").fill("30");
    await set.getByLabel("Sick days (days a year)").fill("5");
    await set.getByRole("button", { name: "Save" }).click();
    await page.goto("/reference/countries/DE");
    const copy = page.getByRole("form", { name: "Copy to other countries" });
    await copy.getByLabel("All countries").check();
    await copy.getByRole("button", { name: "Copy" }).click();
    await expect(page.getByRole("status")).toContainText("Copied DE's settings to IN");
    await expect(page.getByRole("table", { name: "Countries" }).getByRole("row", { name: /^IN/ })).toContainText("17.2%");
  });
});
