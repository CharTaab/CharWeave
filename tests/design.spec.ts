import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  admin,
  enrollTestAdmin,
  identifier,
  testPassword,
} from "./fixture.mjs";
import { authenticatorCode } from "./totp.mjs";

const desktop = { width: 1280, height: 900 };
const mobile = { width: 320, height: 700 };
const designOutput = process.env.CW_DESIGN_SCREENSHOTS;

async function audit(page: Page, name: string, viewports = [desktop, mobile]) {
  const modes = viewports.flatMap((viewport) => [
    { viewport, colorScheme: "light" as const },
    { viewport, colorScheme: "dark" as const },
  ]);
  for (const mode of modes) {
    await page.setViewportSize(mode.viewport);
    await page.emulateMedia({ colorScheme: mode.colorScheme });
    const layout = await page.evaluate(async () => {
      await document.fonts.ready;
      const root = document.documentElement;
      const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
      const style = getComputedStyle(root);
      return {
        pageWidth: root.scrollWidth,
        viewport: root.clientWidth,
        dialogWidth: dialog?.scrollWidth ?? 0,
        dialogClient: dialog?.clientWidth ?? 0,
        canvas: style.backgroundColor,
        font: style.getPropertyValue("--cw-font-body").trim(),
        wideScrollAreas: [
          ...document.querySelectorAll<HTMLElement>(".table-wrap"),
        ].filter((el) => el.scrollWidth > el.clientWidth).length,
        overflowingCalendarDays: [
          ...document.querySelectorAll<HTMLElement>(".calendar-day"),
        ].filter((el) => el.scrollWidth > el.clientWidth).length,
        projectNavigationRows: new Set(
          [...document.querySelectorAll(".view-tabs button")].map((el) =>
            Math.round(el.getBoundingClientRect().top),
          ),
        ).size,
        clippedMenus: [
          ...document.querySelectorAll(
            ".profile[open] .profile-menu, .status-menu[open] .status-options",
          ),
        ].filter((el) => {
          const menu = el.getBoundingClientRect();
          const bounds = dialog?.getBoundingClientRect();
          return (
            menu.left < (bounds?.left ?? 0) ||
            menu.right > (bounds?.right ?? root.clientWidth)
          );
        }).length,
      };
    });
    const label = `${name} · ${mode.colorScheme} ${mode.viewport.width}px`;
    expect.soft(layout.pageWidth, label).toBeLessThanOrEqual(layout.viewport);
    expect
      .soft(layout.dialogWidth, label)
      .toBeLessThanOrEqual(layout.dialogClient);
    expect
      .soft(layout.canvas, label)
      .toBe(
        mode.colorScheme === "dark" ? "rgb(18, 19, 22)" : "rgb(255, 255, 255)",
      );
    expect.soft(layout.font, label).toContain("Vazirmatn");
    expect.soft(layout.overflowingCalendarDays, label).toBe(0);
    expect.soft(layout.clippedMenus, label).toBe(0);
    if (mode.viewport.width === mobile.width) {
      expect.soft(layout.wideScrollAreas, label).toBe(0);
      if (name === "list") {
        expect.soft(layout.projectNavigationRows, label).toBeLessThanOrEqual(2);
      }
      if (name === "new-issue") {
        await page
          .getByRole("dialog")
          .getByLabel("Status", { exact: true })
          .evaluate((element) => element.scrollIntoView({ block: "center" }));
        const status = await page
          .getByRole("dialog")
          .getByLabel("Status", { exact: true })
          .boundingBox();
        const footer = await page
          .locator(".dialog .form-actions")
          .boundingBox();
        expect
          .soft(status && footer && status.y + status.height <= footer.y, label)
          .toBe(true);
      }
    }

    if (mode.colorScheme === (mode.viewport === mobile ? "dark" : "light")) {
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
        .analyze();
      expect
        .soft(
          result.violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map(({ target }) => target),
          })),
          label,
        )
        .toEqual([]);
    }

    if (designOutput) {
      await mkdir(designOutput, { recursive: true });
      await page.screenshot({
        path: join(
          designOutput,
          `${name}-${mode.viewport.width}-${mode.colorScheme}.png`,
        ),
      });
    }
  }
  await page.setViewportSize(viewports[0]);
  await page.emulateMedia({ colorScheme: "light" });
}

async function logIn(page: Page, username: string, password: string) {
  await page.getByLabel("Username").fill(username);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

test("workspace and project screens fit desktop and mobile", async ({
  page,
}) => {
  test.setTimeout(180000);
  await page.goto("/");
  const setup = await page.request.get("/api/v1/auth/setup");
  if ((await setup.json()).data.required) {
    await expect(
      page.getByRole("heading", { name: "Create the first administrator" }),
    ).toBeVisible();
    await audit(page, "setup");
  }
  enrollTestAdmin();
  await expect(
    page.getByRole("heading", { name: "Sign in to CharWeave" }),
  ).toBeVisible({ timeout: 12000 });
  await audit(page, "login");
  await logIn(page, admin.username, admin.password);

  const id = identifier();
  const workspace = `Operations and Customer Delivery ${id}`;
  const project = `Infrastructure improvements ${id}`;
  const issue = `Validate recovery for ${"W".repeat(90)}`;
  const longStatus = `Ready for verification ${"W".repeat(24)}`;
  const close = () =>
    page.getByRole("button", { name: "Close dialog" }).click();
  const dialog = () => page.getByRole("dialog");
  const profile = () =>
    page.locator("summary[aria-label='Account menu']").click();

  await page.getByRole("button", { name: "New workspace" }).click();
  await audit(page, "new-workspace");
  await dialog().getByLabel("Workspace name").fill(workspace);
  await dialog().getByLabel("Workspace slug").fill(`operations-${id}`);
  await dialog().getByRole("button", { name: "Create workspace" }).click();
  await expect(
    page.getByRole("heading", { name: "No projects yet" }),
  ).toBeVisible();
  await audit(page, "workspace-empty");
  await page.getByRole("button", { name: "Create project" }).click();
  await audit(page, "new-project");
  await dialog().getByLabel("Project name").fill(project);
  await dialog().getByLabel("Project key").fill(`D${id}`);
  await dialog()
    .getByLabel("Description")
    .fill("Coordinate the work required to ship the next release.");
  await dialog().getByRole("button", { name: "Create project" }).click();
  await expect(page.getByRole("heading", { name: project })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: project })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to main content" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.getByRole("button", { name: "New issue", exact: true }).click();
  await expect(dialog().getByLabel("Title", { exact: true })).toBeFocused();
  await audit(page, "new-issue");
  await dialog().getByLabel("Title", { exact: true }).fill(issue);
  await dialog()
    .getByLabel("Description")
    .fill("Confirm the deployment works on the supported hosts.");
  await dialog().getByLabel("Priority", { exact: true }).selectOption("high");
  const now = new Date();
  const dueDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-12`;
  await dialog().getByLabel("Due date", { exact: true }).fill(dueDate);
  await dialog().getByRole("button", { name: "Create issue" }).click();
  await expect(dialog().getByRole("heading", { name: issue })).toBeVisible();
  await audit(page, "issue-details");
  await dialog().getByRole("button", { name: "Edit issue" }).click();
  await audit(page, "edit-issue");
  await close();
  await expect(page.getByRole("button", { name: issue })).toBeVisible();
  await audit(page, "board");
  await page.getByRole("button", { name: "Add column", exact: true }).click();
  await audit(page, "add-column");
  await dialog().getByLabel("Column name").fill(longStatus);
  await dialog()
    .getByRole("button", { name: "Add column", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: longStatus, exact: true }),
  ).toBeVisible();
  await audit(page, "board-long-text");
  await page.getByRole("button", { name: issue, exact: true }).click();
  await dialog().getByLabel("Issue status", { exact: true }).click();
  await expect(
    dialog().getByRole("button", { name: longStatus, exact: true }),
  ).toBeVisible();
  await audit(page, "issue-status-menu");
  await dialog()
    .getByRole("button", { name: longStatus, exact: true })
    .press("Escape");
  await expect(
    dialog().getByLabel("Issue status", { exact: true }),
  ).toBeFocused();
  await expect(
    dialog().getByRole("button", { name: longStatus, exact: true }),
  ).toBeHidden();
  await close();
  await page.getByRole("button", { name: "Rename To do column" }).click();
  await audit(page, "rename-column");
  await close();
  await page.setViewportSize(mobile);
  const menu = page.getByRole("button", { name: "Open navigation" });
  await menu.click();
  await expect(
    page.getByRole("button", { name: "Close navigation" }),
  ).toBeFocused();
  await expect(page.locator("main")).toHaveAttribute("inert", "");
  await audit(page, "mobile-navigation", [mobile]);
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(() =>
      document.querySelector("main")?.contains(document.activeElement),
    ),
  ).toBe(false);
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await page.setViewportSize(desktop);

  await page.getByRole("button", { name: "List", exact: true }).click();
  await expect(page.getByRole("table")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Add column", exact: true }),
  ).toHaveCount(0);
  await audit(page, "list");
  await page.getByRole("button", { name: "Saved views" }).click();
  await dialog().getByRole("button", { name: "Save current view" }).click();
  await audit(page, "saved-view-form");
  await dialog()
    .getByLabel("View name")
    .fill(`Triage ${"W".repeat(84)}`);
  await dialog()
    .getByRole("button", { name: "Save view", exact: true })
    .click();
  await expect(
    dialog().getByRole("button", { name: /^Open Triage/ }),
  ).toBeVisible();
  await audit(page, "saved-views");
  await close();
  await page
    .getByRole("button", { name: "Select issues", exact: true })
    .click();
  await page
    .getByRole("checkbox", { name: `Select D${id.toUpperCase()}-1` })
    .check();
  await page.getByRole("button", { name: "Review selection (1/50)" }).click();
  await dialog()
    .getByLabel("New status", { exact: true })
    .selectOption({ label: longStatus });
  await audit(page, "bulk-edit");
  await dialog().getByRole("button", { name: "Preview update" }).click();
  await expect(
    dialog().getByRole("heading", { name: `Set status to ${longStatus}` }),
  ).toBeVisible();
  await audit(page, "bulk-preview");
  await dialog().getByRole("button", { name: "Back", exact: true }).click();
  await expect(
    dialog()
      .getByLabel("New status", { exact: true })
      .locator("option:checked"),
  ).toHaveText(longStatus);
  await dialog().getByRole("button", { name: "Preview update" }).click();
  await dialog().getByRole("button", { name: "Confirm update" }).click();
  await expect(
    dialog().getByRole("button", { name: "Done", exact: true }),
  ).toBeVisible();
  await audit(page, "bulk-result");
  await dialog().getByRole("button", { name: "Done", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search issues" })
    .fill("no matching issue");
  await expect(
    page.getByRole("heading", { name: "No matching issues" }),
  ).toBeVisible();
  await audit(page, "search-empty");
  await page.getByRole("button", { name: "Clear filters" }).click();

  await page.getByRole("button", { name: "Calendar", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Due-date calendar" }),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Due-date calendar" })
      .getByRole("button", { name: new RegExp(`D${id.toUpperCase()}-1`) }),
  ).toBeVisible();
  await audit(page, "issue-calendar");
  await page.getByRole("button", { name: "Gantt", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Gantt timeline" }),
  ).toBeVisible();
  await audit(page, "issue-gantt");
  await page.getByRole("button", { name: "Archive", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "No archived issues" }),
  ).toBeVisible();
  await audit(page, "issue-archive");
  await page.getByRole("button", { name: "List", exact: true }).click();

  await page.getByRole("button", { name: "Sprints", exact: true }).click();
  await expect(
    dialog().getByRole("button", { name: "New sprint" }),
  ).toBeVisible();
  await audit(page, "sprints");
  await dialog().getByRole("button", { name: "New sprint" }).click();
  await audit(page, "new-sprint");
  await close();
  await page.getByRole("button", { name: "Automation", exact: true }).click();
  await expect(
    dialog().getByRole("button", { name: "New rule", exact: true }),
  ).toBeVisible();
  await audit(page, "automation");
  await dialog().getByRole("button", { name: "New rule", exact: true }).click();
  await audit(page, "new-automation-rule");
  await close();

  await page.getByRole("button", { name: "Workspace members" }).click();
  await expect(
    dialog().getByRole("heading", { name: "Members", exact: true }),
  ).toBeVisible();
  await audit(page, "workspace-members");
  await close();
  await page.getByRole("button", { name: "Access", exact: true }).click();
  await audit(page, "project-access");
  await dialog().getByRole("button", { name: "New role", exact: true }).click();
  await audit(page, "custom-role");
  await close();
  await page.getByRole("button", { name: "Teams", exact: true }).click();
  await audit(page, "teams");
  await close();
  await profile();
  await page.getByRole("button", { name: "MCP connections" }).click();
  await expect(dialog().getByLabel("Connection name")).toBeVisible();
  await audit(page, "mcp-connections");
  await close();
  await profile();
  await audit(page, "profile-menu");
  await page.getByRole("button", { name: "Change password" }).press("Escape");
  await expect(page.getByLabel("Account menu")).toBeFocused();
  await profile();
  await page.getByRole("button", { name: "Change password" }).click();
  await audit(page, "change-password");
  await close();
});

test("account administration and sign-in screens fit desktop and mobile", async ({
  page,
  browser,
}) => {
  test.setTimeout(120000);
  enrollTestAdmin();
  await page.goto("/");
  await logIn(page, admin.username, admin.password);
  const id = identifier();
  const username = `design-reader-${id}`;
  const name = `Alexandra Montgomery ${"W".repeat(45)} ${id}`;
  const temporary = testPassword();
  const permanent = testPassword();
  const dialog = () => page.getByRole("dialog");
  const close = () =>
    dialog().getByRole("button", { name: "Close dialog" }).click();
  await page.getByRole("button", { name: "Administration" }).click();
  await expect(page.getByRole("table")).toBeVisible();
  await audit(page, "accounts");
  await page.getByRole("button", { name: "New account" }).click();
  await audit(page, "new-account");
  await dialog().getByLabel("Display name").fill(name);
  await dialog().getByLabel("Username").fill(username);
  await dialog().getByLabel("Email").fill(`${username}@example.test`);
  await dialog()
    .getByLabel("Temporary password", { exact: true })
    .fill(temporary);
  await dialog().getByRole("button", { name: "Create account" }).click();
  await page
    .getByRole("button", { name: `Manage ${name}` })
    .first()
    .click();
  await expect(
    dialog().getByRole("heading", { name, exact: true }),
  ).toBeVisible();
  await audit(page, "account-details");
  await dialog().getByRole("button", { name: "Edit account" }).click();
  await audit(page, "edit-account");
  await dialog().getByRole("button", { name: "Cancel" }).click();
  await dialog().getByRole("button", { name: "Activate account" }).click();
  await audit(page, "account-action");
  await dialog().getByLabel("Reason").fill("Design verification");
  await dialog().getByRole("button", { name: "Activate account" }).click();
  await expect(dialog().getByText("Active", { exact: true })).toBeVisible();
  await dialog().getByRole("button", { name: "Reset password" }).click();
  await audit(page, "reset-password");
  await close();
  await page.getByRole("button", { name: "Audit log" }).click();
  await expect(page.getByRole("table")).toBeVisible();
  await audit(page, "audit-log");

  const signInUrl = new URL("/", page.url()).href;
  await page.close();
  const memberContext = await browser.newContext({ viewport: desktop });
  const member = await memberContext.newPage();
  try {
    await member.goto(signInUrl);
    await logIn(member, username, temporary);
    await expect(
      member.getByRole("heading", { name: "Change your password" }),
    ).toBeVisible();
    await audit(member, "temporary-password");
    await member
      .getByLabel("Temporary password", { exact: true })
      .fill(temporary);
    await member.getByLabel("New password", { exact: true }).fill(permanent);
    await member
      .getByRole("button", { name: "Change password", exact: true })
      .click();
    await expect(
      member.getByRole("heading", { name: "No workspace access" }),
    ).toBeVisible();
    await audit(member, "workspaces-empty");
    await member.locator("summary[aria-label='Account menu']").click();
    await audit(member, "profile-long-name");
    await member
      .getByRole("button", { name: "Set up two-factor authentication" })
      .click();
    await audit(member, "mfa-password");
    await member
      .getByLabel("Current password", { exact: true })
      .fill(permanent);
    await member.getByRole("button", { name: "Get setup key" }).click();
    const setupKey = member.locator(".setup-key");
    await expect(setupKey).toBeVisible();
    await audit(member, "mfa-setup");
    await expect(member.getByLabel("Authenticator code")).toBeVisible();
    await member
      .getByLabel("Authenticator code")
      .fill(authenticatorCode((await setupKey.textContent())!));
    await member.getByRole("button", { name: "Verify and enable" }).click();
    await expect(
      member.getByRole("dialog", { name: "Save your recovery codes" }),
    ).toBeVisible();
    await audit(member, "recovery-codes");
    await expect(
      member.getByRole("button", { name: "Continue" }),
    ).toBeDisabled();
    await member.getByLabel("I saved my recovery codes").check();
    await member.getByRole("button", { name: "Continue" }).click();
    await member.locator("summary[aria-label='Account menu']").click();
    await member.getByRole("button", { name: "Sign out" }).click();
    await logIn(member, username, permanent);
    await expect(
      member.getByLabel("Authenticator or recovery code"),
    ).toBeVisible();
    await audit(member, "mfa-challenge");
  } finally {
    await memberContext.close();
  }
});

test("HTTPS offers optional authenticator setup in the account menu", async ({
  browser,
  baseURL,
}) => {
  test.skip(!baseURL?.startsWith("https://"), "Requires the HTTPS test stack.");
  const context = await browser.newContext({
    baseURL,
    viewport: desktop,
    ignoreHTTPSErrors: true,
  });
  try {
    const page = await context.newPage();
    await page.goto("/");
    enrollTestAdmin();
    await expect(
      page.getByRole("heading", { name: "Sign in to CharWeave" }),
    ).toBeVisible({ timeout: 12000 });
    await logIn(page, admin.username, admin.password);
    await page.getByRole("button", { name: "Administration" }).click();
    await expect(page.getByRole("table", { name: "Accounts" })).toBeVisible();
    await page.locator("summary[aria-label='Account menu']").click();
    await page
      .getByRole("button", { name: "Set up two-factor authentication" })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Set up two-factor authentication" }),
    ).toBeVisible();
    await audit(page, "mfa-opt-in");
    await page
      .getByLabel("Current password", { exact: true })
      .fill(admin.password);
    await page.getByRole("button", { name: "Get setup key" }).click();
    await expect(page.getByLabel("Authenticator code")).toBeVisible();
    await audit(page, "mfa-opt-in-setup");
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await expect(page.getByRole("table", { name: "Accounts" })).toBeVisible();
  } finally {
    await context.close();
  }
});
