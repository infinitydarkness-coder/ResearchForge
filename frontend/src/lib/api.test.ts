import { test, expect, vi, afterEach } from "vitest";
import { api, safeUrl } from "./api";
afterEach(() => {
  vi.unstubAllGlobals();
});
test("reject active links and credentials", () => {
  expect(safeUrl("javascript:alert(1)")).toBeNull();
  expect(safeUrl("https://me:pw@example.com")).toBeNull();
  expect(safeUrl("https://example.org")?.hostname).toBe("example.org");
});
test("send only the public request to Next", async () => {
  const request = vi.fn().mockResolvedValue(Response.json({ id: "abc" }));
  vi.stubGlobal("fetch", request);
  await api.start({ question: "test", depth: "lite" });
  expect(request.mock.calls[0][0]).toBe("/api/research");
  expect(request.mock.calls[0][1].headers).not.toHaveProperty("Authorization");
});
test("surface spending errors", async () => {
  vi.stubGlobal("fetch", async () =>
    Response.json({ detail: "budget_exceeded" }, { status: 402 }),
  );
  await expect(api.answer("question")).rejects.toThrow(/spending/);
});
