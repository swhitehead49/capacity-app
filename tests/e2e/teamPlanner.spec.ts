import { expect, test } from "@playwright/test";

// UC01 Team Planner, as agreed 8 Nov 2026. The test server runs with today = 8 Nov 2026
// and a fresh database seeded with the DRGW pilot team (scripts/seed.ts).

// sean, 16 Nov 2026: Team planning lists the project's teams; the planner is a team's Capacity tab.
test("Team planning lists the project's teams; Capacity opens a team's planner", async ({ page }) => {
  await page.goto("/p/default");
  await page.getByRole("banner").getByRole("link", { name: "Team planning" }).click();
  await expect(page).toHaveURL(/\/p\/default\/teams$/);
  await page.getByRole("table", { name: "All teams" }).getByRole("link", { name: "DRGW" }).click();
  await page.getByRole("navigation", { name: "Team sections" }).getByRole("link", { name: "Capacity" }).click();
  await expect(page).toHaveURL(/\/p\/default\/teams\/T017$/);
  await expect(page.getByRole("heading", { name: "DRGW" })).toBeVisible();
});

test("shows every sprint and quarter to the end of the calendar, with the capacity already known", async ({ page }) => {
  await page.goto("/p/default/teams/T017");

  const sprints = page.getByRole("table", { name: "Sprints" });
  // sean, 2 Dec 2026: every sprint to the end of the calendar: at least the end of next year (another test may extend it).
  await expect(sprints.getByRole("row", { name: /^S031/ })).toBeVisible(); // 20/12/2027
  const s001 = sprints.getByRole("row", { name: /S001/ });
  await expect(s001).toContainText("26/10/2026");
  await expect(s001).toContainText("72.5"); // available person-days
  await expect(s001).toContainText("58.0"); // engineering person-days
  await expect(s001).toContainText("Team default");

  const quarters = page.getByRole("table", { name: "Quarters" });
  await expect(quarters.getByRole("row", { name: /^2027-Q4/ })).toBeVisible();
  await expect(quarters.getByRole("row", { name: /2027-Q2/ })).toContainText("Provisional");
});

test("every period has an Edit link to its override", async ({ page }) => {
  await page.goto("/p/default/teams/T017");
  const edit = page.getByRole("table", { name: "Sprints" }).getByRole("row", { name: /S001/ }).getByRole("link", { name: "Edit" });
  await expect(edit).toHaveAttribute("href", "/p/default/teams/T017/periods/S001/edit");
});
