import { expect, test } from "@playwright/test";
import { admin, enrollTestAdmin, identifier } from "./fixture.mjs";

test("issue access, CSV import, reports, and notifications work from the UI", async ({
  page,
  baseURL,
}) => {
  enrollTestAdmin();
  const session = await page.request.post("/api/v1/auth/login", {
    headers: { origin: baseURL! },
    data: admin,
  });
  expect(session.status()).toBe(200);
  const { data: signedIn } = await session.json();
  const post = async (
    path: string,
    data: unknown,
    more: Record<string, string> = {},
  ) => {
    const response = await page.request.post(`/api/v1${path}`, {
      headers: {
        origin: baseURL!,
        "x-csrf-token": signedIn.csrfToken,
        ...more,
      },
      data,
    });
    expect(response.status()).toBe(201);
    return (await response.json()).data;
  };
  const id = identifier();
  const workspace = await post("/workspaces", {
    name: "Roadmap browser test",
    slug: `roadmap-ui-${id}`,
  });
  const project = await post(`/workspaces/${workspace.id}/projects`, {
    name: "Roadmap features",
    key: `R${id}`,
  });
  const issue = await post(
    `/projects/${project.id}/issues`,
    { title: "Restrict this issue" },
    { "idempotency-key": id },
  );
  await page.goto(
    `/?workspace=${workspace.id}&project=${project.id}&issue=${issue.id}`,
  );
  const details = page.getByRole("dialog", { name: issue.key });
  await details.getByRole("button", { name: "Issue access" }).click();
  await details
    .getByLabel("Who can read this issue?")
    .selectOption("restricted");
  await details
    .getByLabel("Current password", { exact: true })
    .fill(admin.password);
  await details.getByRole("button", { name: "Save issue access" }).click();
  await expect(details.getByText("Restricted", { exact: true })).toBeVisible();
  await details.getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("button", { name: "Import CSV" }).click();
  const importing = page.getByRole("dialog", {
    name: "Import issues from CSV",
  });
  await importing.getByLabel("CSV file").setInputFiles({
    name: "tasks.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "External ID,Title,Priority\nBROWSER-1,Imported from the browser,high",
    ),
  });
  await importing.getByRole("button", { name: "Preview CSV" }).click();
  await expect(
    importing.getByText("1 of 1 rows ready to import."),
  ).toBeVisible();
  await importing.getByRole("button", { name: "Import ready rows" }).click();
  await expect(importing.getByText("1 issue imported.")).toBeVisible();
  await importing.getByRole("button", { name: "Done" }).click();
  await expect(
    page.getByRole("button", { name: "Imported from the browser" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Sprints", exact: true }).click();
  await page.getByRole("button", { name: "Agile reports" }).click();
  const reports = page.getByRole("dialog", { name: "Agile reports" });
  await expect(
    reports.getByRole("heading", { name: "Cycle time" }),
  ).toBeVisible();
  await reports.getByText("Cumulative flow over the last 30 days").click();
  await expect(
    reports.getByRole("table", { name: "Cumulative flow" }),
  ).toBeVisible();
  await expect(
    reports.getByRole("img", { name: "Cumulative flow trends" }),
  ).toBeVisible();
  await reports.getByRole("button", { name: "Close dialog" }).click();
  await page
    .getByRole("dialog", { name: "Sprints" })
    .getByRole("button", { name: "Close dialog" })
    .click();

  await page.getByLabel("Account menu").click();
  await page.getByRole("button", { name: /^Notifications/ }).click();
  const inbox = page.getByRole("dialog", { name: "Notifications" });
  await inbox.getByText("Notification preferences").click();
  const mention = inbox.getByRole("checkbox", { name: "Mentions" });
  await mention.uncheck();
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/notifications/preferences") &&
      response.request().method() === "PATCH",
  );
  await inbox.getByRole("button", { name: "Save preferences" }).click();
  expect((await saved).status()).toBe(200);
  await page.setViewportSize({ width: 320, height: 700 });
  expect(
    await inbox.evaluate((dialog) => dialog.scrollWidth),
  ).toBeLessThanOrEqual(320);
});
