import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
test("protected workspace, settings, refresh and logout", async ({
  page,
  context,
}) => {
  test.setTimeout(90000);
  const [a] = JSON.parse(
    readFileSync("../backend/.venv/rf-fixtures.json", "utf8"),
  );
  if (!a.email.endsWith("@example.invalid"))
    throw new Error("Only synthetic accounts are permitted");
  await page.goto("/dashboard");
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  await page.screenshot({ path: "../docs/screenshots/auth-desktop.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByText("Create account", { exact: true }).click();
  await expect(
    page.getByText("Verify your email", { exact: false }),
  ).toBeVisible();
  await page.screenshot({ path: "../docs/screenshots/auth-mobile.png" });
  await page.getByText("Sign in", { exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(a.email);
  await page.getByLabel("Password", { exact: true }).fill(a.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  const settings = page
    .getByRole("button", { name: "Settings", exact: true })
    .first();
  await expect(settings).toBeVisible({ timeout: 18000 });
  expect(
    (await context.cookies()).some(
      (c) => c.httpOnly && c.name.startsWith("sb-"),
    ),
  ).toBe(true);
  await settings.click();
  const label = page.getByLabel("Display name");
  const name = "Synthetic tester " + Date.now();
  await label.fill(name);
  const saved = page.waitForResponse((r) => r.url().endsWith("/account/save"));
  await page.getByText("Apply preferences").click();
  expect((await saved).status()).toBe(200);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.reload();
  await settings.click({ timeout: 18000 });
  await expect(label).toHaveValue(name);
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible(
    { timeout: 18000 },
  );
  const res = await page.request.get("/api/account", {
    headers: { "X-ResearchForge": "web" },
  });
  expect(res.status()).toBe(401);
});
