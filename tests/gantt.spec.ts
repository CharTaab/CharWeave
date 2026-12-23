import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  admin,
  enrollTestAdmin,
  identifier,
  testPassword,
} from "./fixture.mjs";

test("Gantt dates, responsive layout, and access follow project permissions", async ({
  page,
  browser,
  baseURL,
}) => {
  enrollTestAdmin();
  const login = await page.request.post("/api/v1/auth/login", {
    headers: { origin: baseURL! },
    data: admin,
  });
  expect(login.status()).toBe(200);
  const owner = (await login.json()).data;
  const send = async (
    path: string,
    data: unknown,
    method = "POST",
    extra: Record<string, string> = {},
  ) => {
    const response = await page.request.fetch(`/api/v1${path}`, {
      method,
      headers: { origin: baseURL!, "x-csrf-token": owner.csrfToken, ...extra },
      data,
    });
    expect(
      response.ok(),
      `${method} ${path}: ${await response.text()}`,
    ).toBeTruthy();
    return (await response.json()).data;
  };
  const id = identifier();
  const username = `gantt-${id}`;
  const initialPassword = testPassword();
  const viewer = await send("/admin/users", {
    username,
    password: initialPassword,
    displayName: "Gantt viewer",
    email: `${username}@example.test`,
  });
  const workspace = await send("/workspaces", {
    name: "Gantt test",
    slug: `gantt-${id}`,
  });
  const project = await send(`/workspaces/${workspace.id}/projects`, {
    name: "Timeline",
    key: `G${id}`,
  });
  const projectPath = `/projects/${project.id}`;
  await send(`/workspaces/${workspace.id}/members`, { username });
  await send(`${projectPath}/members`, { username, role: "viewer" });
  const create = (data: unknown) =>
    send(`${projectPath}/issues`, data, "POST", {
      "idempotency-key": randomUUID(),
    });
  const spanning = await create({
    title: `Long ${"W".repeat(150)}`,
    startDate: "2024-01-20",
    dueDate: "2024-03-10",
  });
  const dueOnly = await create({ title: "Due only", dueDate: "2024-02-15" });
  await create({ title: "Start only", startDate: "2024-02-29" });
  const unscheduled = await create({ title: "Not scheduled" });
  const hidden = await create({ title: "Private unscheduled issue" });
  const privateIssue = await create({
    title: "Private scheduled issue",
    startDate: "2024-02-01",
    dueDate: "2024-02-02",
  });
  const restrict = (issue: typeof hidden, readers: string[]) =>
    send(
      `/issues/${issue.id}/access`,
      { access: { restricted: true, readers }, password: admin.password },
      "PATCH",
      { "if-match": `"${issue.version}"` },
    );
  await restrict(hidden, [owner.user.id]);
  const shared = await restrict(privateIssue, [owner.user.id, viewer.id]);

  const url = `/?workspace=${workspace.id}&project=${project.id}&view=gantt&month=2024-02`;
  await page.goto(url);
  const timeline = page.getByRole("region", { name: "Gantt timeline" });
  await expect(
    timeline.locator(".gantt-issue").getByText(spanning.title),
  ).toBeVisible();
  const range = (title: string) =>
    timeline.getByRole("button", { name: new RegExp(title) }).last();
  await expect(range("Due only")).toHaveCSS("grid-column-start", "15");
  await expect(range("Due only")).toHaveCSS("grid-column-end", "16");
  await expect(range("Start only")).toHaveCSS("grid-column-start", "29");
  await expect(range("Start only")).toHaveCSS("grid-column-end", "30");
  await expect(
    timeline.locator(".gantt-bar").filter({ hasText: spanning.title }),
  ).toHaveCSS("grid-column-start", "1");
  await expect(
    timeline.locator(".gantt-bar").filter({ hasText: spanning.title }),
  ).toHaveCSS("grid-column-end", "30");
  await expect(
    page.getByRole("button", { name: new RegExp(unscheduled.key) }),
  ).toBeVisible();
  const chart = page.getByRole("region", { name: "Gantt chart" });
  await chart.getByRole("button", { name: "Previous month" }).click();
  await expect(
    timeline.locator(".gantt-bar").filter({ hasText: spanning.title }),
  ).toHaveCSS("grid-column-start", "20");
  await expect(
    timeline.locator(".gantt-bar").filter({ hasText: spanning.title }),
  ).toHaveCSS("grid-column-end", "32");
  await expect(
    timeline.locator(".gantt-issue").getByText("Due only"),
  ).toHaveCount(0);
  await chart.getByRole("button", { name: "Next month" }).click();
  await expect(
    timeline.locator(".gantt-issue").getByText("Due only"),
  ).toBeVisible();

  for (const width of [320, 375, 768, 1024, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 });
    const sizes = await timeline.evaluate((element) => {
      const label = [
        ...element.querySelectorAll<HTMLElement>(".gantt-issue span"),
      ].find((item) => item.textContent?.startsWith("Long "))!;
      const parent = label.parentElement!;
      return {
        viewport: document.documentElement.clientWidth,
        page: document.documentElement.scrollWidth,
        scroll: element.scrollWidth,
        client: element.clientWidth,
        labelRight: label.getBoundingClientRect().right,
        parentRight: parent.getBoundingClientRect().right,
      };
    });
    expect(sizes.page, `page overflow at ${width}px`).toBeLessThanOrEqual(
      sizes.viewport,
    );
    expect(
      sizes.labelRight,
      `issue label overflow at ${width}px`,
    ).toBeLessThanOrEqual(sizes.parentRight);
    if (width <= 768) expect(sizes.scroll).toBeGreaterThan(sizes.client);
  }
  await page.setViewportSize({ width: 375, height: 800 });
  await timeline.focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(() => timeline.evaluate((element) => element.scrollLeft))
    .toBeGreaterThan(0);

  const context = await browser.newContext();
  const reader = await context.newPage();
  const signedIn = await reader.request.post("/api/v1/auth/login", {
    headers: { origin: baseURL! },
    data: { username, password: initialPassword },
  });
  expect(signedIn.status()).toBe(200);
  const readerSession = (await signedIn.json()).data;
  const changePassword = await reader.request.post(
    "/api/v1/auth/password/change",
    {
      headers: { origin: baseURL!, "x-csrf-token": readerSession.csrfToken },
      data: { currentPassword: initialPassword, newPassword: testPassword() },
    },
  );
  expect(changePassword.status()).toBe(200);
  await reader.goto(url);
  const readerTimeline = reader.getByRole("region", { name: "Gantt timeline" });
  await expect(
    readerTimeline.locator(".gantt-issue").getByText("Private scheduled issue"),
  ).toBeVisible();
  await expect(reader.getByText("Private unscheduled issue")).toHaveCount(0);
  await readerTimeline
    .getByRole("button", { name: new RegExp(dueOnly.key) })
    .first()
    .click();
  await expect(
    reader
      .getByRole("dialog", { name: dueOnly.key })
      .getByRole("button", { name: "Edit issue" }),
  ).toHaveCount(0);
  await reader.keyboard.press("Escape");
  const denied = await reader.request.patch(`/api/v1/issues/${dueOnly.id}`, {
    headers: {
      origin: baseURL!,
      "x-csrf-token": (await changePassword.json()).data.csrfToken,
      "if-match": `"${dueOnly.version}"`,
    },
    data: { startDate: "2024-02-01" },
  });
  expect(denied.status()).toBe(403);
  await restrict(shared, [owner.user.id]);
  await reader.reload();
  await expect(readerTimeline.getByText("Private scheduled issue")).toHaveCount(
    0,
  );
  await expect(
    readerTimeline.locator(".gantt-issue").getByText("Due only"),
  ).toBeVisible();
  expect(
    (await reader.request.get(`/api/v1/issues/${privateIssue.id}`)).status(),
  ).toBe(404);
  await send(`${projectPath}/members/${viewer.id}`, undefined, "DELETE");
  const revoked = await reader.request.get(`/api/v1${projectPath}/issues`);
  expect([403, 404]).toContain(revoked.status());
  await reader.reload();
  await expect(reader.getByText("Due only")).toHaveCount(0);
  await context.close();
  for (let index = 0; index < 60; index++) {
    await create({ title: `Additional issue ${index}` });
  }
  await page.reload();
  await expect(
    timeline.locator(".gantt-issue").getByText(spanning.title),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Load more issues" }).click();
  await expect(
    timeline.locator(".gantt-issue").getByText(spanning.title),
  ).toBeVisible();
});
