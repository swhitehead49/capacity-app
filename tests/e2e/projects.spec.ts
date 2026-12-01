import { expect, test } from "@playwright/test";
import { asRole, createProject } from "./helpers";

// Projects (decided 15 Nov 2026): every screen belongs to a project, shown in the web address.
// The test seed adds a second project, "imaging", with one team (T900 Imaging Core).

test("you can switch project from the top bar", async ({ page }) => {
  await page.goto("/p/imaging/teams");
  await page.getByRole("banner").getByRole("link", { name: "Switch project" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await page.getByRole("link", { name: /Default/ }).click();
  await expect(page).toHaveURL(/\/p\/default$/);
  await expect(page.getByRole("banner")).toContainText("Default");
});

test("the top bar shows which project you are in", async ({ page }) => {
  await page.goto("/p/default/teams");
  await expect(page.getByRole("banner")).toContainText("Default");
});

test("each project only shows its own teams", async ({ page }) => {
  await page.goto("/p/imaging/teams");
  const teams = page.getByRole("table", { name: "All teams" });
  await expect(teams.getByRole("row", { name: /T900/ })).toContainText("Imaging Core");
  await expect(teams.getByRole("row", { name: /T017/ })).toHaveCount(0);
  await expect(page.getByRole("banner")).toContainText("Imaging");
});

test("links stay inside the project", async ({ page }) => {
  await page.goto("/p/imaging/teams");
  await page.getByRole("row", { name: /T900/ }).getByRole("link", { name: "Imaging Core" }).click();
  await expect(page).toHaveURL(/\/p\/imaging\/teams\/T900\/members$/);
  await expect(page.getByRole("heading", { name: "Imaging Core" })).toBeVisible();
});

test("an unknown project is not found", async ({ page }) => {
  const response = await page.goto("/p/no-such-project/teams");
  expect(response?.status()).toBe(404);
});

// Country holiday calendars live once, at the top level, and every project uses them (sean, 15 Nov 2026).
test("every project sees the same holiday calendars", async ({ page }) => {
  await page.context().addCookies([{ name: "capacity-role", value: "admin", domain: "localhost", path: "/" }]);
  await page.goto("/reference/public-holidays");
  await expect(page.getByText("shared by all projects")).toBeVisible();
  await expect(page.getByRole("table", { name: "Loaded calendars" }).getByRole("row", { name: /DE 2026/ })).toBeVisible();
});

// Projects, step 4 (sean, 15 Nov 2026): create, rename, archive and restore projects.
// sean, 15 Nov 2026: adding a project moved to a Projects tab in (system) Reference data, for the Admin.
test("an Admin adds a project on the Projects tab; managers then find it, empty", async ({ page }) => {
  await asRole(page, "admin");
  await page.goto("/reference");
  await page.getByRole("navigation", { name: "Reference data sections" }).getByRole("link", { name: "Projects" }).click();
  await expect(page).toHaveURL(/\/reference\/projects$/);
  await expect(page.getByRole("table", { name: "Projects" }).getByRole("row", { name: /Imaging/ })).toBeVisible();
  const form = page.getByRole("form", { name: "New project" });
  await form.getByLabel("Project name").fill("Cardiology");
  await form.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("status")).toContainText("Created Cardiology");
  // FR-18s: straight on to its setup, where nothing is ticked yet.
  await expect(page.getByRole("heading", { name: "Set up Cardiology" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Value streams in the project" }).getByRole("checkbox", { checked: true })).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Teams in the project" }).getByRole("checkbox", { checked: true })).toHaveCount(0);
  await page.getByRole("link", { name: "← Projects" }).click();
  await expect(page.getByRole("table", { name: "Projects" }).getByRole("row", { name: /Cardiology/ })).toBeVisible();

  await asRole(page, "manager");
  await page.goto("/projects");
  await page.getByRole("list", { name: "Projects" }).getByRole("link", { name: /Cardiology/ }).click();
  await expect(page.getByRole("banner")).toContainText("Cardiology");
  await page.goto("/p/cardiology/teams");
  await expect(page.getByText("0 active of 0")).toBeVisible();
});

test("Engineering managers can't add projects", async ({ page }) => {
  await page.goto("/projects");
  await expect(page.getByRole("form", { name: "New project" })).toHaveCount(0);
});

test("a project name that is already used is explained", async ({ page }) => {
  await asRole(page, "admin");
  await page.goto("/reference/projects");
  const form = page.getByRole("form", { name: "New project" });
  await form.getByLabel("Project name").fill("imaging");
  await form.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("alert", { name: "Problems saving" })).toContainText('There is already a project called "Imaging"');
});

const asManager = (page: import("@playwright/test").Page) =>
  page.context().addCookies([{ name: "capacity-role", value: "manager", domain: "localhost", path: "/" }]);

test("rename, archive and restore a project from its Project reference data", async ({ page }) => {
  await createProject(page, "Oncology");
  await page.goto("/p/oncology/teams");
  await page.getByRole("banner").getByRole("link", { name: "Project reference data" }).click();
  const rename = page.getByRole("form", { name: "Rename project" });
  await rename.getByLabel("Project name").fill("Oncology Services");
  await rename.getByRole("button", { name: "Rename" }).click();
  await expect(page.getByRole("banner")).toContainText("Oncology Services");

  await page.getByRole("button", { name: "Archive project" }).click();
  await expect(page).toHaveURL(/\/projects$/);
  await expect(page.getByRole("list", { name: "Projects" }).getByRole("link", { name: /Oncology/ })).toHaveCount(0);
  const archived = page.getByRole("table", { name: "Archived projects" }).getByRole("row", { name: /Oncology Services/ });
  await archived.getByRole("button", { name: "Restore" }).click();
  await expect(page.getByRole("list", { name: "Projects" }).getByRole("link", { name: /Oncology Services/ })).toBeVisible();
});

// sean, 15 Nov 2026: the menu across the top is the same on every page (per role), with a way back to the project home.
test("every Engineering manager page has the same top menu", async ({ page }) => {
  await page.goto("/p/imaging/teams");
  for (const address of ["/p/imaging", "/p/imaging/teams", "/p/imaging/project-reference", "/projects"]) {
    await page.goto(address);
    const bar = page.getByRole("banner");
    await expect(bar.getByRole("link")).toHaveText(["Capacity App", "Project home", "Team planning", "Capacity summary", "Project reference data", "Switch project"]);
    await expect(bar.getByRole("link", { name: "Project home" })).toHaveAttribute("href", "/p/imaging");
    await expect(bar).toContainText("Imaging");
    await expect(bar.getByRole("link", { name: "Team planning" })).toHaveAttribute("href", "/p/imaging/teams");
  }
});

test("the Admin side is project-agnostic: only Reference data, and no project pages", async ({ page }) => {
  await page.context().addCookies([{ name: "capacity-role", value: "admin", domain: "localhost", path: "/" }]);
  for (const address of ["/reference", "/reference/public-holidays", "/reference/locations/DE-BY"]) {
    await page.goto(address);
    await expect(page.getByRole("banner").getByRole("link")).toHaveText(["Capacity App", "Reference data"]);
    await expect(page.getByRole("banner")).not.toContainText("Imaging");
  }
  for (const address of ["/p/imaging/teams", "/projects", "/p/imaging/project-reference"]) {
    await page.goto(address);
    await expect(page).toHaveURL(/\/reference$/);
  }
});

test("an old Settings link opens the project's Project reference data", async ({ page }) => {
  await asManager(page);
  await page.goto("/p/imaging/settings");
  await expect(page).toHaveURL(/\/p\/imaging\/project-reference$/);
  await expect(page.getByRole("heading", { name: "Standard allocation for new teams" })).toBeVisible();
});


// FR-18y (sean, 22 Nov 2026): the Admin archives and restores any project, Default included, on the Projects tab.
test("the Admin archives and restores a project on Reference data → Projects", async ({ page }) => {
  await createProject(page, "Archive Me");
  await asRole(page, "admin");
  await page.goto("/reference/projects");
  await page.getByRole("button", { name: "Archive Archive Me" }).click();
  await expect(page.getByRole("status")).toContainText("Archived archive-me");
  await expect(page.getByRole("row", { name: /Archive Me/ })).toContainText("Archived");
  await page.getByRole("button", { name: "Restore Archive Me" }).click();
  await expect(page.getByRole("status")).toContainText("Restored archive-me");
  await expect(page.getByRole("button", { name: "Archive Default" })).toBeVisible(); // Default can be archived too
});

// FR-23 (sean, 1 Dec 2026): each project's release plan; every sprint gets its Legal and Functional release.
test.describe("Admin: a project's releases", () => {
  test.use({ storageState: "tests/e2e/admin-role.json" });

  test("paste the release plan; each sprint shows its Legal and Functional release", async ({ page }) => {
    await page.goto("/reference/projects/default");
    await page.getByRole("link", { name: "Releases and sprints" }).click();
    const form = page.getByRole("form", { name: "Load release plan" });
    await form.getByLabel(/Release plan/).fill(
      "Release\tPhase\tStart (Mon)\tEnd (Fri)\n84.45.00\t84.45.00 Development & Test\t12/10/2026\t22/01/2027\n84.44.07 LEGAL\t84.44.07 Development & Test\t11/01/2027\t19/02/2027",
    );
    await form.getByRole("button", { name: "Load release plan" }).click();
    await expect(page.getByRole("status")).toContainText("Loaded 2 releases");
    const sprints = page.getByRole("table", { name: "Sprints and releases" });
    await expect(sprints.getByRole("row", { name: /^S001/ })).toContainText("84.45.00");
    await expect(sprints.getByRole("row", { name: /^S007/ })).toContainText("84.44.07 LEGAL");
  });

  test("the Sprint calendar tab shows the project's release IDs for each sprint", async ({ page }) => {
    await page.goto("/reference/projects/default/releases");
    const form = page.getByRole("form", { name: "Load release plan" });
    await form.getByLabel(/Release plan/).fill("84.45.00\tDev\t12/10/2026\t22/01/2027\n84.44.07 LEGAL\tDev\t11/01/2027\t19/02/2027");
    await form.getByRole("button", { name: "Load release plan" }).click();
    await page.goto("/reference/sprint-calendar?project=default");
    const s007 = page.getByRole("table", { name: "Sprints" }).getByRole("row", { name: /^S007/ });
    await expect(s007).toContainText("84.44.07 LEGAL");
    await expect(s007).toContainText("84.45.00");
  });
});

// sean, 1 Dec 2026: the team's Capacity tab shows each sprint's Legal and Functional release too.
test("the Team Planner shows each sprint's releases", async ({ page }) => {
  await page.goto("/p/default/teams/T017");
  const sprints = page.getByRole("table", { name: "Sprints" });
  await expect(sprints.getByRole("columnheader", { name: "Legal release" })).toBeVisible();
  await expect(sprints.getByRole("columnheader", { name: "Functional release" })).toBeVisible();
});
