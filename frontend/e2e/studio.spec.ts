import { test, expect, type Page } from "@playwright/test";
const passage = {
  origin: "markdown",
  text: "This domain is for use in documentation examples without needing permission.",
};
const source = {
  id: 1,
  url: "https://example.org/",
  title: "Example Domain",
  extraction: "extracted",
  passages: [passage],
};
const finding = {
  text: passage.text + " [[1]]",
  source_ids: [1],
  status: "Supported",
  unresolved: [],
  matches: [{ source_id: 1, passage, relation: "exact" }],
  conflicting: false,
};
const report = {
  sources: [source],
  findings: [finding],
  candidate_gaps: [],
  conflicts: [],
  limitations: [],
  warnings: ["Mocked browser test · Text matching only."],
  disagreements: [],
};
const job = {
  id: "11111111-1111-4111-a111-111111111111",
  request: {
    question: "What is the purpose of example domains?",
    depth: "standard",
  },
  stage: "searching",
  progress: 10,
  plan: {
    intent: "overview",
    steps: [
      "Search sources",
      "Extract passages",
      "Analyze",
      "Verify citations",
    ],
  },
  result: null,
};
async function mock(page: Page, stall = false) {
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname;
    const json = path.endsWith("health")
      ? { status: "ok" }
      : path.endsWith("answer")
        ? report
        : path.endsWith("cancel")
          ? { ...job, stage: "cancelled" }
          : path.endsWith("research") || stall
            ? job
            : { ...job, stage: "completed", progress: 100, result: report };
    return route.fulfill({ json });
  });
}
async function shot(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(800);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({ path: "../docs/screenshots/" + name + ".png" });
}
for (const [size, width, height] of [
  ["desktop", 1440, 900],
  ["mobile", 390, 844],
  ["tablet", 820, 1024],
] as const) {
  test(size + " workflow", async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mock(page);
    await page.goto("/");
    await shot(page, "home-" + size);
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.getByText(/Inspect exact/)).toBeVisible();
    await page.getByRole("link", { name: /Get started/i }).click();
    await expect(page.getByText(/No research sessions/)).toBeVisible();
    await page.getByText("Quantum computing", { exact: true }).click();
    await expect(page.locator("textarea")).toHaveValue(/quantum/);
    await page.locator("textarea").fill(job.request.question);
    await shot(page, "dashboard-" + size);
    await page.getByRole("button", { name: "Start research" }).click();
    await expect(page.getByText("Key findings")).toBeVisible();
    await page.getByLabel("Inspect citation 1").first().click();
    await expect(page.getByText("Evidence inspector")).toBeVisible();
    await expect(page.getByText("Original source")).toHaveAttribute(
      "href",
      source.url,
    );
    await page.getByRole("button", { name: "Save", exact: true }).click();
    if (width < 1121) {
      await shot(page, "evidence-" + size);
      await page.getByLabel("Dismiss evidence").click();
    }
    await shot(page, "workspace-" + size);
    await page.getByLabel("Follow-up question").fill("What is documented?");
    await page.getByLabel("Ask follow-up").click();
    await expect(page.getByText("View follow-up sources")).toBeVisible();
    if (width < 901) await page.getByLabel("Open menu").click();
    await page.getByRole("button", { name: "Saved sources" }).click();
    await expect(page.getByRole("link", { name: source.title })).toBeVisible();
  });
}
test("progress, cancellation and retry", async ({ page }) => {
  await mock(page, true);
  await page.goto("/workspace");
  await page.locator("textarea").fill("Test");
  await page.getByLabel("Start research").click();
  await expect(page.locator("progress")).toHaveAttribute("value", "10");
  await page.getByText("Cancel research").click();
  await expect(page.getByText("Research cancelled.")).toBeVisible();
  await page.route("**/api/research", (route) =>
    route.fulfill({ status: 429, json: { detail: "rate_limited" } }),
  );
  await page.getByLabel("Start research").click();
  await expect(page.locator(".error[role=alert]")).toContainText(
    "Request limit",
  );
});
test("local proxy readiness and closed routes", async ({ request }) => {
  const headers = { "X-ResearchForge": "web" };
  expect((await request.get("/api/health", { headers })).ok()).toBeTruthy();
  expect((await request.get("/api/health")).status()).toBe(403);
  expect(
    (await request.get("/api/research/anything", { headers })).status(),
  ).toBe(404);
  expect(
    (await request.get("/api/research/" + job.id, { headers })).status(),
  ).toBe(404);
});
