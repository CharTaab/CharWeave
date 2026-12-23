import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  admin,
  enrollTestAdmin,
  identifier,
  testPassword,
} from "./fixture.mjs";

test("signed-in users create and move issues across board and list views", async ({
  page,
}) => {
  const uid = identifier();
  const workspace = `Engineering ${uid}`;
  const project = `Product foundation ${uid}`;
  const key = `C${uid.toUpperCase()}`;
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (
      message.type() === "error" &&
      /Content Security Policy/i.test(message.text())
    )
      errors.push(message.text());
  });

  await page.goto("/?mcp=access");
  const setup = await page.request.get("/api/v1/auth/setup");
  expect(setup.ok()).toBeTruthy();
  const { required } = (await setup.json()).data;
  if (required) {
    await expect(
      page.getByRole("heading", { name: "Create the first administrator" }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Check setup" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toHaveCount(0);
  }
  enrollTestAdmin();
  await expect(
    page.getByRole("heading", { name: "Sign in to CharWeave" }),
  ).toBeVisible({ timeout: 12000 });
  const loginA11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(loginA11y.violations.map(({ id }) => id)).toEqual([]);
  await expect(
    page.getByText("Sign in to choose what your model client can access."),
  ).toBeVisible();
  await page.getByLabel("Username").fill(admin.username);
  await page.getByLabel("Password", { exact: true }).fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  const afterSignIn = page.getByRole("dialog", { name: "MCP connections" });
  await expect(afterSignIn).toBeVisible();
  await afterSignIn.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "New workspace" }).click();
  await page.getByLabel("Workspace name").fill(workspace);
  await page.getByLabel("Workspace slug").fill(`engineering-${uid}`);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create workspace" })
    .click();
  await expect(
    page.getByRole("heading", { name: "No projects yet" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Teams", exact: true }).click();
  const teams = page.getByRole("dialog", { name: "Workspace teams" });
  await teams.getByLabel("Team name").fill("Product delivery");
  await teams.getByRole("button", { name: "Create team" }).click();
  await teams.getByLabel("Username").fill(admin.username);
  await teams.getByLabel("Team role").selectOption("lead");
  await teams.getByRole("button", { name: "Save member" }).click();
  await expect(teams.getByText("@test-admin", { exact: true })).toBeVisible();
  await teams.getByLabel("Team name").fill("Platform delivery");
  await teams.getByRole("button", { name: "Save name" }).click();
  await expect(
    teams.getByRole("button", { name: "Platform delivery" }),
  ).toBeAttached();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.getByLabel("Project name").fill(project);
  await page.getByLabel("Project key").fill(key);
  await page
    .getByLabel("Description")
    .fill("Delivery work for the product foundation.");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Create project" })
    .click();
  await expect(page.getByRole("heading", { name: project })).toBeVisible();

  await page.getByRole("button", { name: "Add column" }).click();
  await page.getByLabel("Column name").fill("Planning");
  await page.getByLabel("Status category").selectOption("in_progress");
  await page.getByRole("button", { name: "Add column" }).last().click();
  await expect(
    page.getByRole("region", { name: "Planning", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Rename Planning column" }).click();
  await page.getByLabel("Column name").fill("Ready for review");
  await page.getByRole("button", { name: "Save name" }).click();
  await expect(
    page.getByRole("region", { name: "Ready for review", exact: true }),
  ).toBeVisible();

  await page.getByLabel("Account menu").click();
  await page.getByRole("button", { name: "MCP connections" }).click();
  const connections = page.getByRole("dialog", { name: "MCP connections" });
  await connections.getByLabel("Connection name").fill("Read-only board");
  await connections
    .getByRole("checkbox", { name: "Read board columns" })
    .check();
  await connections.getByRole("button", { name: "Create connection" }).click();
  await expect(connections.getByText(/Connection created/)).toBeVisible();
  await expect(
    connections.getByRole("button", { name: "Done" }),
  ).toBeDisabled();
  await connections.getByLabel("I saved the connection token").check();
  await connections.getByRole("button", { name: "Done" }).click();
  page.once("dialog", (dialog) => void dialog.accept());
  await connections
    .getByRole("button", { name: "Revoke Read-only board" })
    .click();
  await expect(
    connections.getByRole("button", { name: "Revoke Read-only board" }),
  ).toHaveCount(0);
  await expect(connections.getByLabel("Connection token")).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "New issue", exact: true }).click();
  await page
    .getByLabel("Title", { exact: true })
    .fill("Ship the first workspace");
  await page
    .getByRole("dialog")
    .getByLabel("Description")
    .fill("Test the first-run workflow.");
  await page.getByRole("dialog").getByLabel("Priority").selectOption("high");
  const today = new Date();
  const dueDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-12`;
  const startDate = `${dueDate.slice(0, 7)}-01`;
  await page.getByRole("dialog").getByLabel("Start date").fill(startDate);
  await page.getByRole("dialog").getByLabel("Due date").fill(dueDate);
  await page
    .getByRole("dialog")
    .getByLabel("Assignee")
    .selectOption({ label: admin.username });
  await page.getByRole("button", { name: "Create issue" }).click();
  await expect(page.getByRole("dialog", { name: `${key}-1` })).toBeVisible();
  await page.getByLabel("Add a comment").fill("Ready for the next review.");
  await page.getByRole("button", { name: "Post comment" }).click();
  await expect(
    page.getByRole("region", { name: "Issue comments" }),
  ).toContainText("Ready for the next review.");
  const status = page.getByLabel("Issue status");
  await status.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "In progress", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("In progress");
  await page.getByRole("button", { name: "Edit issue" }).click();
  await page
    .getByLabel("Title", { exact: true })
    .fill("Ship the workspace foundation");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByRole("heading", { name: "Ship the workspace foundation" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  const card = page
    .getByRole("region", { name: "In progress", exact: true })
    .locator("article");
  const priorityMenu = card.getByLabel(
    `Change priority for ${key}-1, current priority High`,
    { exact: true },
  );
  await priorityMenu.press("Enter");
  await card
    .getByRole("button", { name: "Urgent", exact: true })
    .press("Enter");
  await expect(
    card.getByLabel(`Change priority for ${key}-1, current priority Urgent`, {
      exact: true,
    }),
  ).toBeFocused();
  await card.dragTo(page.getByRole("region", { name: "Done", exact: true }));
  await expect(
    page
      .getByRole("region", { name: "Done", exact: true })
      .getByRole("button", { name: "Ship the workspace foundation" }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page
      .getByRole("region", { name: "Done", exact: true })
      .getByRole("button", { name: "Ship the workspace foundation" }),
  ).toBeVisible();
  const done = page.getByRole("region", { name: "Done", exact: true });
  await expect(
    done.getByLabel(`Change priority for ${key}-1, current priority Urgent`, {
      exact: true,
    }),
  ).toBeVisible();
  const moveMenu = done.getByLabel(`Move ${key}-1`);
  await moveMenu.focus();
  await page.keyboard.press("Enter");
  const moved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/transition") &&
      response.request().method() === "POST",
  );
  await done
    .getByRole("button", { name: "Ready for review", exact: true })
    .press("Enter");
  expect((await moved).ok()).toBeTruthy();
  const review = page.getByRole("region", {
    name: "Ready for review",
    exact: true,
  });
  await review.getByLabel(`Move ${key}-1`).press("Enter");
  const restored = page.waitForResponse(
    (response) =>
      response.url().endsWith("/transition") &&
      response.request().method() === "POST",
  );
  await review
    .getByRole("button", { name: "Done", exact: true })
    .press("Enter");
  expect((await restored).ok()).toBeTruthy();
  const boardA11y = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(boardA11y.violations.map(({ id }) => id)).toEqual([]);

  await page.getByRole("button", { name: "List", exact: true }).click();
  await page
    .getByLabel("Filter by assignee")
    .selectOption({ label: "Unassigned" });
  await expect(
    page.getByRole("heading", { name: "No matching issues" }),
  ).toBeVisible();
  await page
    .getByLabel("Filter by assignee")
    .selectOption({ label: "Assigned to me" });
  await expect(
    page.getByRole("row", { name: /Ship the workspace foundation.*Done/ }),
  ).toBeVisible();
  await page
    .getByRole("textbox", { name: "Search issues" })
    .fill("wrong result");
  await expect(
    page.getByRole("heading", { name: "No matching issues" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByRole("table")).toBeVisible();

  await page.getByRole("button", { name: "Access", exact: true }).click();
  await page.getByRole("button", { name: "New role" }).click();
  await page.getByLabel("Role name").fill("Checklist reviewer");
  await page.getByLabel("Change checklists").check();
  await page.getByRole("button", { name: "Save role" }).click();
  await expect(
    page
      .getByLabel("Project role")
      .locator("option")
      .filter({ hasText: "Checklist reviewer" }),
  ).toHaveCount(1);
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Sprints", exact: true }).click();
  await page.getByRole("button", { name: "New sprint" }).click();
  await page.getByLabel("Sprint name").fill("Release sprint");
  await page.getByLabel("Sprint goal").fill("Deliver the release");
  await page.getByLabel("Start date").fill("2026-12-01");
  await page.getByLabel("End date").fill("2026-12-12");
  await page.getByRole("button", { name: "Create sprint" }).click();
  await expect(
    page.getByRole("heading", { name: "Release sprint" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Start sprint" }).click();
  await expect(
    page.getByRole("dialog").getByText("active", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Automation", exact: true }).click();
  await page.getByRole("button", { name: "New rule", exact: true }).click();
  await page.getByLabel("Rule name").fill("Prioritize new issues");
  await page.getByLabel("New priority").selectOption("urgent");
  await page.getByRole("button", { name: "Create rule" }).click();
  await expect(
    page.getByText("Prioritize new issues", { exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  await page
    .getByRole("button", { name: /Ship the workspace foundation/ })
    .click();
  await page
    .getByLabel("Sprint", { exact: true })
    .selectOption({ label: "Release sprint" });
  await page.getByRole("button", { name: "Add subtask" }).click();
  await page.getByLabel("Subtask title").fill("Review the release");
  await page.getByRole("button", { name: "Create subtask" }).click();
  await expect(
    page.getByRole("region", { name: "Issue subtasks" }),
  ).toContainText("Review the release");
  await page.getByRole("button", { name: "Add checklist" }).click();
  await page.getByLabel("Checklist name").fill("Acceptance");
  await page.getByRole("button", { name: "Create checklist" }).click();
  await page.getByLabel("Checklist item").fill("Confirm the build");
  await page.getByRole("button", { name: "Add item" }).click();
  const checklistItem = page.getByRole("checkbox", {
    name: "Confirm the build",
  });
  await checklistItem.click();
  await expect(checklistItem).toBeChecked();
  await expect(page.getByText("1/1 complete")).toBeVisible();
  await page.getByRole("button", { name: "Add attachment" }).click();
  await page.getByLabel("File", { exact: true }).setInputFiles({
    name: "release.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Release notes"),
  });
  await page.getByRole("button", { name: "Upload file" }).click();
  const attachment = page.getByRole("link", { name: /release.txt/ });
  await expect(attachment).toBeVisible();
  const download = page.waitForEvent("download");
  await attachment.click();
  expect((await download).suggestedFilename()).toBe("release.txt");
  await page.getByRole("button", { name: "Duplicate issue" }).click();
  const duplicate = page.getByRole("dialog", { name: `${key}-3` });
  await expect(duplicate).toBeVisible();
  await expect(duplicate.getByText("0/1 complete")).toBeVisible();
  await expect(duplicate.getByText("No attachments yet.")).toBeVisible();
  await duplicate.getByText("Issue activity", { exact: true }).click();
  await expect(
    duplicate.getByText("Duplicated the issue", { exact: false }),
  ).toBeVisible();
  page.once("dialog", (dialog) => void dialog.accept());
  await duplicate.getByRole("button", { name: "Archive issue" }).click();
  await expect(
    duplicate.getByText("Archived issue", { exact: true }),
  ).toBeVisible();
  await expect(
    duplicate.getByRole("button", { name: "Edit issue" }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await page.getByRole("button", { name: new RegExp(`${key}-3`) }).click();
  await duplicate.getByRole("button", { name: "Restore issue" }).click();
  await expect(
    duplicate.getByRole("button", { name: "Edit issue" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("heading", { name: "No archived issues" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  const calendar = page.getByRole("region", { name: "Due-date calendar" });
  await expect(
    calendar.getByRole("button", { name: new RegExp(`${key}-3`) }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Gantt", exact: true }).click();
  const gantt = page.getByRole("region", { name: "Gantt chart" });
  const timeline = gantt.getByRole("region", { name: "Gantt timeline" });
  const bar = timeline.getByRole("button", {
    name: new RegExp(`${key}-3:.*${startDate} to ${dueDate}`),
  });
  await expect(bar).toBeVisible();
  await gantt.getByRole("button", { name: "Next month" }).click();
  await expect(
    gantt.getByText("No loaded issues scheduled for this month."),
  ).toBeVisible();
  await gantt.getByRole("button", { name: "Today" }).click();
  await bar.click();
  await expect(page.getByRole("dialog", { name: `${key}-3` })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await calendar.getByRole("button", { name: "Next month" }).click();
  await expect(calendar.getByText("No issues due this month.")).toBeVisible();
  await calendar.getByRole("button", { name: "Today" }).click();
  await expect(
    calendar.getByRole("button", { name: new RegExp(`${key}-3`) }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Gantt", exact: true }).click();
  const savedViewsButton = page.getByRole("button", { name: "Saved views" });
  await savedViewsButton.click();
  const savedViews = page.getByRole("dialog", { name: "Saved views" });
  await savedViews.getByRole("button", { name: "Save current view" }).click();
  await savedViews.getByLabel("View name").fill("Upcoming delivery");
  await savedViews
    .getByRole("button", { name: "Save view", exact: true })
    .click();
  await savedViews
    .getByRole("button", { name: "Pin Upcoming delivery" })
    .click();
  await expect(
    savedViews.getByRole("button", { name: "Unpin Upcoming delivery" }),
  ).toBeFocused();
  await savedViews
    .getByRole("button", { name: "Unpin Upcoming delivery" })
    .press("Escape");
  await expect(savedViews).toBeHidden();
  await page.getByRole("button", { name: "Board", exact: true }).click();
  await savedViewsButton.click();
  await savedViews
    .getByRole("button", { name: "Open Upcoming delivery" })
    .click();
  await expect(gantt).toBeVisible();
  const issueDownload = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export CSV" }).click();
  expect((await issueDownload).suggestedFilename()).toBe(`${key}-issues.csv`);
  await page.getByRole("button", { name: "List", exact: true }).click();
  const grouping = page.getByLabel("Group by", { exact: true });
  await grouping.selectOption("assignee");
  await expect(
    page.getByRole("table", { name: "Issues in Unassigned" }),
  ).toBeVisible();
  await savedViewsButton.click();
  await savedViews
    .getByRole("button", { name: "Edit Upcoming delivery" })
    .click();
  await savedViews.getByLabel("View name").fill("Triage");
  await savedViews.getByLabel("Use current view and filters").check();
  await savedViews.getByRole("button", { name: "Save changes" }).click();
  await expect(
    savedViews.getByRole("button", { name: "Open Triage" }),
  ).toBeVisible();
  await savedViews.getByRole("button", { name: "Close dialog" }).click();
  await grouping.selectOption("");
  await savedViewsButton.click();
  await savedViews.getByRole("button", { name: "Open Triage" }).click();
  await expect(grouping).toHaveValue("assignee");
  await expect(
    page.getByRole("table", { name: "Issues in Unassigned" }),
  ).toBeVisible();
  const bulk = page.getByRole("dialog", { name: "Bulk issue update" });
  const reviewBulk = async (...numbers: number[]) => {
    await page
      .getByRole("button", { name: "Select issues", exact: true })
      .click();
    for (const number of numbers)
      await page
        .getByRole("checkbox", { name: `Select ${key}-${number}` })
        .check();
    await page
      .getByRole("button", { name: `Review selection (${numbers.length}/50)` })
      .click();
  };
  const confirmBulk = async (count: number, summary: string) => {
    await bulk.getByRole("button", { name: "Preview update" }).click();
    await expect(
      bulk.getByText(`${count} of ${count} issues ready to update.`),
    ).toBeVisible();
    await expect(bulk.getByRole("heading", { name: summary })).toBeVisible();
    await bulk.getByRole("button", { name: "Confirm update" }).click();
    await expect(
      bulk.getByText(`${count} of ${count} issues updated.`),
    ).toBeVisible();
    await bulk.getByRole("button", { name: "Done", exact: true }).click();
  };
  await reviewBulk(1, 3);
  await bulk.getByLabel("Action", { exact: true }).selectOption("priority");
  await bulk.getByLabel("New priority", { exact: true }).selectOption("low");
  await confirmBulk(2, "Set priority to Low");
  await expect(
    page
      .getByRole("row")
      .filter({ hasText: `${key}-3` })
      .getByText("Low", { exact: true }),
  ).toBeVisible();

  await reviewBulk(3);
  await bulk.getByLabel("Action", { exact: true }).selectOption("assignee");
  await bulk
    .getByLabel("New assignee", { exact: true })
    .selectOption({ label: admin.username });
  await confirmBulk(1, `Assign to ${admin.username}`);
  await expect(
    page
      .getByRole("table", { name: `Issues in ${admin.username}` })
      .getByText(`${key}-3`, { exact: true }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Board", exact: true }).click();
  await reviewBulk(3);
  await bulk
    .getByLabel("New status", { exact: true })
    .selectOption("in_progress");
  await confirmBulk(1, "Set status to In progress");
  await expect(
    page
      .getByRole("region", { name: "In progress", exact: true })
      .getByText(`${key}-3`, { exact: true }),
  ).toBeVisible();

  await reviewBulk(3);
  await bulk.getByLabel("Action", { exact: true }).selectOption("archive");
  await confirmBulk(1, "Archive issues");
  await expect(page.getByText(`${key}-3`, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await reviewBulk(3);
  await confirmBulk(1, "Restore issues");
  await expect(
    page.getByRole("heading", { name: "No archived issues" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByText(`${key}-3`, { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Open navigation" }).click();
  await expect(
    page.getByRole("complementary", { name: "Workspace navigation" }),
  ).toBeVisible();
  await page
    .getByRole("complementary", { name: "Workspace navigation" })
    .getByRole("button", { name: "Close navigation" })
    .click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await page.locator("summary[aria-label='Account menu']").click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(
    page.getByRole("heading", { name: "Sign in to CharWeave" }),
  ).toBeVisible();
  expect(errors).toEqual([]);
});

test("an administrator can edit, activate, deactivate and reactivate an account", async ({
  page,
  browser,
}) => {
  enrollTestAdmin();
  const suffix = identifier();
  const username = `browser-user-${suffix}`;
  const initial = testPassword();
  const permanent = testPassword();
  await page.goto("/");
  await page.getByLabel("Username").fill(admin.username);
  await page.getByLabel("Password", { exact: true }).fill(admin.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByRole("button", { name: "Administration" }).click();
  await page.getByRole("button", { name: "New account" }).click();
  await page.getByLabel("Display name").fill(`New User ${suffix}`);
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Email").fill(`${username}@example.test`);
  await page.getByLabel("Temporary password", { exact: true }).fill(initial);
  await page.getByRole("button", { name: "Create account" }).click();
  const manage = page.getByRole("button", {
    name: `Manage New User ${suffix}`,
  });
  await expect(
    page.getByRole("row", {
      name: new RegExp(`New User ${suffix}.*Awaiting activation`),
    }),
  ).toBeVisible();
  await manage.click();
  await page.getByRole("button", { name: "Edit account" }).click();
  await page.getByLabel("Display name").fill(`Verified User ${suffix}`);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    page.getByRole("heading", { name: `Verified User ${suffix}` }),
  ).toBeVisible();

  async function changeAccountState(action: string, reason: string) {
    await page.getByRole("button", { name: action }).click();
    await page.getByLabel("Reason").fill(reason);
    await page.getByRole("button", { name: action }).click();
  }
  await changeAccountState("Activate account", "Onboarding approved");
  await expect(
    page.getByRole("dialog").getByText("Active", { exact: true }),
  ).toBeVisible();

  const readerContext = await browser.newContext();
  try {
    const reader = await readerContext.newPage();
    await reader.goto(new URL("/", page.url()).href);
    async function signIn(password: string) {
      await reader.getByLabel("Username").fill(username);
      await reader.getByLabel("Password", { exact: true }).fill(password);
      await reader.getByRole("button", { name: "Sign in" }).click();
    }
    await signIn(initial);
    await expect(
      reader.getByRole("heading", { name: "Change your password" }),
    ).toBeVisible();
    await reader
      .getByLabel("Temporary password", { exact: true })
      .fill(initial);
    await reader.getByLabel("New password", { exact: true }).fill(permanent);
    await reader
      .getByRole("button", { name: "Change password", exact: true })
      .click();
    await expect(
      reader.getByRole("heading", { name: "No workspace access" }),
    ).toBeVisible();
    // Reopen the account to show the version updated by the first password change.
    await page.getByRole("button", { name: "Close dialog" }).click();
    await page
      .getByRole("button", { name: `Manage Verified User ${suffix}` })
      .click();
    await expect(
      page.getByRole("dialog").getByText("Active", { exact: true }),
    ).toBeVisible();
    await changeAccountState("Deactivate account", "Access review");
    await expect(
      page.getByRole("dialog").getByText("Deactivated", { exact: true }),
    ).toBeVisible();
    await reader.reload();
    await expect(
      reader.getByRole("heading", { name: "Sign in to CharWeave" }),
    ).toBeVisible();
    await signIn(permanent);
    await expect(reader.getByRole("alert")).toContainText(
      "username or password is invalid or expired",
    );
    await changeAccountState("Reactivate account", "Access review complete");
    await expect(
      page.getByRole("dialog").getByText("Active", { exact: true }),
    ).toBeVisible();
    await signIn(permanent);
    await expect(
      reader.getByRole("heading", { name: "No workspace access" }),
    ).toBeVisible();
    await expect(
      reader.getByRole("button", { name: "Administration" }),
    ).toHaveCount(0);
  } finally {
    await readerContext.close();
  }

  await page.getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Audit log" }).click();
  await expect(
    page
      .getByRole("row", { name: /Account deactivated.*Access review/ })
      .first(),
  ).toBeVisible();
});
