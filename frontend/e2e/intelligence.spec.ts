import { test, expect, type Page } from "@playwright/test";
const first = "The example model reached 80% accuracy";
const second = "The study used a held-out sample";
const third = "The evaluation was randomized";
const limit = "Limitations: Our study was limited to one dataset.";
const sources = [
  [
    "Baseline evaluation",
    "Published: 2021-01-11",
    "Methodology: Cross-validation",
    "Results: " + first,
    second,
    limit,
    "Dataset: Test A",
    "Metric: Accuracy",
  ],
  [
    "Replication cohort",
    "Published: 2023",
    "Methodology: Independent validation",
    "Results: " + first.replace("80", "72"),
    third.replace("was", "was not"),
    "Dataset: Test B",
    "Metric: Accuracy",
  ],
  [
    "Methods review",
    second,
    first,
    first.replace("80", "72"),
    "Future work: Validation in real-world settings remains open.",
  ],
].map(([title, ...lines], i) => ({
  title,
  url: "https://example.org/test-" + i,
  id: i + 1,
  extraction: "extracted",
  passages: lines.map((text) => ({ origin: "markdown", text })),
}));
const findings = [
  first,
  second,
  third,
  "The study used a held-out sample; There were three groups",
  "The model was deployed in production",
].map((text, i) => ({
  text,
  source_ids: [i === 2 ? 2 : 1],
  status: "Insufficient Evidence",
  matches: [],
  unresolved: [],
  conflicting: false,
}));
const session = {
  id: "70000000-0000-4000-8000-000000000005",
  time: 1694214015120,
  answers: [],
  stage: "completed",
  request: {
    question: "Test fixture · Comparing evaluation methods",
    depth: "standard",
  },
  result: {
    sources,
    findings,
    limitations: [],
    candidate_gaps: [],
    conflicts: [],
    warnings: [],
    disagreements: [],
  },
};
async function capture(page: Page, name: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    window.scrollTo({ top: 0, behavior: "instant" });
  });
  await page.waitForTimeout(350);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: "../docs/screenshots/" + name + ".png",
    fullPage: true,
  });
}
for (const [label, width, height] of [
  ["desktop", 1440, 960],
  ["mobile", 390, 844],
] as const) {
  test(label + " offline intelligence", async ({ page }) => {
    test.setTimeout(65000);
    await page.setViewportSize({ width, height });
    await page.addInitScript(
      (j) => localStorage.setItem("rf.jobs", JSON.stringify([j])),
      session,
    );
    await page.route("**/api/research", (r) => r.abort());
    await page.route("**/api/answer", (r) => r.abort());
    await page.goto("/matrix");
    await expect(
      page.getByText("Server session expired", { exact: false }),
    ).toBeVisible();
    await expect(page.locator("tbody tr")).toHaveCount(5);
    await capture(page, "matrix-" + label);
    await page.getByLabel("Claim status").selectOption("Contradictions");
    await expect(page.locator("tbody tr")).toHaveCount(2);
    await page.getByLabel("Matrix source").selectOption("3");
    await page.locator("tbody button").first().press("Enter");
    await expect(page.getByRole("dialog")).toContainText("Mixed Evidence");
    await expect(page.getByRole("dialog")).toContainText("72%");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.goto("/verification");
    await page.getByLabel("Research finding").selectOption("0");
    await page.getByRole("checkbox").first().check();
    await page.getByRole("checkbox").nth(1).check();
    await page.getByText("Verify claim").click();
    await expect(page.locator(".verdict")).toHaveText("Mixed Evidence");
    await capture(page, "verification-" + label);
    await page.goto("/compare");
    await page.getByRole("checkbox").first().check();
    await page.getByRole("checkbox").nth(1).check();
    await page.getByText("Compare papers").click();
    await expect(page.getByText(/Do not rank/)).toBeVisible();
    await capture(page, "compare-" + label);
    await page.getByText("Cross-validation", { exact: true }).click();
    await expect(page.getByRole("dialog")).toContainText(
      "Methodology: Cross-validation",
    );
    await page.keyboard.press("Escape");
    await page.goto("/gaps");
    await expect(page.getByLabel("Bookmark gap").first()).toBeVisible();
    await page.getByLabel("Bookmark gap").first().click();
    await page.getByText("Saved only").click();
    await expect(page.locator("article")).toHaveCount(1);
    await page.locator("summary").first().click();
    await capture(page, "gaps-" + label);
    await page.getByText("Research this gap").click();
    await expect(page.getByLabel("Research question")).not.toHaveValue("");
    await page.goto("/timeline");
    await expect(page.locator("time")).toHaveText(["2021-01-11", "2023"]);
    await capture(page, "timeline-" + label);
    await page.locator(".milestones button").first().click();
    await expect(page.getByRole("dialog")).toContainText("Published: 2021");
    await page.goto("/coverage");
    await expect(page.locator(".ring strong")).toHaveText("20%");
    await page.getByRole("button", { name: /Mixed Evidence/ }).click();
    await expect(page.locator("blockquote")).toHaveText(first);
    await capture(page, "coverage-" + label);
  });
}
