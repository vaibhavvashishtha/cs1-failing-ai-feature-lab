import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
// @lab points at the repo root so the hidden tests (unpacked into .grader/) import the same files the visible tests do.
export default defineConfig({
  resolve: { alias: { "@lab": fileURLToPath(new URL(".", import.meta.url)) } },
  test: { testTimeout: 5000, include: ["tests/**/*.test.ts", ".grader/tests/**/*.test.ts"] },
});
