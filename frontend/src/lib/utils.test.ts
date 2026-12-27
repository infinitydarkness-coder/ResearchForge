import { expect, test } from "vitest";
import { cn } from "./utils";

test("component overrides replace conflicting Tailwind utilities", () => {
  expect(cn("p-2 font-medium", false && "hidden", "p-4")).toBe(
    "font-medium p-4",
  );
});
