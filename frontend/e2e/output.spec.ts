import { test, expect, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
const samples = "../docs/samples";
async function capture(page: Page, name: string) {
  await page.evaluate(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    if (document.activeElement instanceof HTMLElement)
      document.activeElement.blur();
  });
  await page.waitForTimeout(480);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({ path: "../docs/screenshots/" + name + ".png" });
}
for (const [label, width, height] of [
  ["desktop", 1500, 970],
  ["mobile", 390, 844],
  ["tablet", 820, 1024],
] as const) {
  test(label + " graph and publication", async ({ page }) => {
    test.setTimeout(45000);
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width, height });
    await page.goto("/graph");
    await page.getByText("Explore synthetic demo").click();
    await expect(page.locator(".vertex").first()).toBeVisible();
    await expect(page.locator(".react-flow__minimap rect")).toHaveCount(
      await page.locator(".vertex").count(),
    );
    await capture(page, "graph-" + label);
    await page
      .getByRole("button", { name: "Evidence path", exact: true })
      .click();
    await page
      .locator(".vertex")
      .filter({ hasText: "canopy reduced" })
      .first()
      .click();
    await expect(page.locator(".graphInspector")).toContainText("opposes");
    await page.getByLabel("Bookmark node").click();
    await capture(page, "inspector-" + label);
    await page.getByLabel("Close inspector").click();
    await page
      .getByRole("button", { name: "Contradictions", exact: true })
      .click();
    await expect(
      page.locator(".vertex").filter({ hasText: "Disputed claim" }),
    ).toHaveCount(1);
    await page
      .getByRole("button", { name: "Gap discovery", exact: true })
      .click();
    await expect(
      page
        .locator(".vertex")
        .filter({ hasText: "Suggested direction" })
        .first(),
    ).toBeVisible();
    await page.getByLabel("Reset layout").click();
    if (label === "desktop") {
      mkdirSync(samples, { recursive: true });
      await page.locator(".graphDownloads summary").click();
      for (const ext of ["SVG", "PNG", "JSON"]) {
        const downloading = page.waitForEvent("download");
        await page
          .getByRole("button", { name: ext, exact: true })
          .first()
          .click();
        const download = await downloading;
        await download.saveAs(
          samples + "/synthetic-graph." + ext.toLowerCase(),
        );
      }
    }
    await page.goto("/reports");
    await page.getByText("Explore synthetic demo").click();
    await expect(page.locator(".sheet")).toContainText("Citation verification");
    await page
      .getByLabel("Author", { exact: true })
      .fill("Synthetic demonstration");
    await expect(page.locator(".sheet")).toContainText(
      "Synthetic demonstration",
    );
    await capture(page, "report-" + label);
    if (label === "desktop") {
      await page.getByLabel("Evidence coverage", { exact: true }).check();
      await page.getByLabel("Research timeline", { exact: true }).check();
      await page.getByLabel("Knowledge graph", { exact: true }).check();
      await expect(page.locator(".sheet")).toContainText("Knowledge graph");
      for (const ext of ["pdf", "md", "json"]) {
        await page.getByLabel("Export format").selectOption(ext);
        const downloading = page.waitForEvent("download");
        await page
          .getByRole("button", { name: "Download", exact: true })
          .click();
        const download = await downloading;
        await download.saveAs(samples + "/synthetic-report." + ext);
      }
    }
    await page
      .getByRole("combobox", { name: "Template" })
      .selectOption("brief");
    await expect(page.locator(".sheet")).toContainText("Executive summary");
    await page.getByLabel("Field pilot", { exact: true }).uncheck();
    await expect(page.locator(".sheet")).not.toContainText("/synthetic/2");
    await page.getByRole("combobox", { name: "Template" }).selectOption("gaps");
    await expect(page.locator(".sheet")).toContainText(
      "Proposed methodologies",
    );
  });
}
test("loading and recovery", async ({ page }) => {
  let offline = true;
  await page.route("**/api/snapshots/graph", async (route) => {
    if (offline) {
      await new Promise((r) => setTimeout(r, 500));
      await route.fulfill({ status: 502, json: { detail: "offline" } });
    } else await route.continue();
  });
  await page.goto("/graph");
  await expect(
    page.getByText("No completed sessions in this browser"),
  ).toBeVisible();
  await page.getByText("Explore synthetic demo").click();
  await expect(page.locator(".skeleton")).toBeVisible();
  offline = false;
  await page.getByText("Retry").click();
  await expect(page.locator(".vertex").first()).toBeVisible();
});
