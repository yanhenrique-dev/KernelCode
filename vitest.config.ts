import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: [
      "src/test/locale.ts",
      "src/test/webStorage.ts",
      "src/test/happyDomSelection.ts",
    ],
    coverage: {
      provider: "v8",
      all: false,
      reporter: ["text-summary", "json-summary"],
      // Vitest measures the logic layers. UI components are exercised by the
      // browser fixture (tests/browser), not by this suite; counting a never-
      // mounted component here lets an untouched page erase a well-tested
      // model. The floors are calibrated for this population — see
      // docs/TESTING.md for the before/after of the 2026-11-16 re-scope.
      include: [
        "src/**/model/**/*.{ts,tsx}",
        "src/**/data/**/*.{ts,tsx}",
        "src/**/hooks/**/*.{ts,tsx}",
        "src/shared/lib/**/*.{ts,tsx}",
        "src/integrations/harness/core/**/*.{ts,tsx}",
      ],
      exclude: ["src/test/**", "src/**/*.test.{ts,tsx}", "src/**/*.d.ts"],
      thresholds: {
        lines: 83,
        statements: 83,
        functions: 80,
        branches: 81,
        "src/app/**": { lines: 72, functions: 55 },
        "src/features/sessions/**": { lines: 81 },
        "src/features/workspace/**": { lines: 87 },
        "src/integrations/harness/**": { lines: 65 },
        "src/shared/**": { lines: 94 },
      },
    },
  },
});
