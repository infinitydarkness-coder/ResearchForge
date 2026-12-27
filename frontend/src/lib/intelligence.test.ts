import { expect, test, vi, afterEach } from "vitest";
import { available, analyze } from "./intelligence";
import type { Session, Source } from "./api";
const source: Source = {
  id: 1,
  title: "Fixture",
  url: "https://example.org/",
  passages: [],
  extraction: "extracted",
};
const session = {
  id: "abc",
  answers: [],
  result: { sources: [source] },
} as unknown as Session;
afterEach(() => {
  vi.unstubAllGlobals();
});
test("merge saved excerpts by URL without modifying history", () => {
  const merged = available(
    [session],
    [
      {
        ...source,
        url: source.url + "#details",
        passages: [{ origin: "markdown", text: "Excerpt" }],
      },
    ],
  );
  expect(merged).toHaveLength(1);
  expect(merged[0].passages).toHaveLength(1);
  expect(source.passages).toHaveLength(0);
});
test("retry an expired report as an isolated browser snapshot", async () => {
  const f = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({ detail: "job_not_found" }, { status: 404 }),
    )
    .mockResolvedValueOnce(Response.json({ total: 0 }));
  vi.stubGlobal("fetch", f);
  expect((await analyze(session, "coverage")).local).toBe(true);
  expect(f.mock.calls[1][0]).toBe("/api/snapshots/coverage");
});
test("do not retry authorization failures using client data", async () => {
  const f = vi
    .fn()
    .mockResolvedValue(
      Response.json({ detail: "unauthorized" }, { status: 401 }),
    );
  vi.stubGlobal("fetch", f);
  await expect(analyze(session, "timeline")).rejects.toThrow();
  expect(f).toHaveBeenCalledOnce();
});
