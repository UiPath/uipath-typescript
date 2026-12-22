import { configDefaults, defineConfig } from "vitest/config";
import { resolve } from "path";

const INTEGRATION_SUITES = "tests/integration/**/*.integration.test.ts";
const DATA_FABRIC_SCHEMA_SUITE =
  "tests/integration/shared/data-fabric/entities-schema.integration.test.ts";

export default defineConfig({
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
      "@tests": resolve(__dirname, "./tests"),
    },
  },
  test: {
    globals: true,
    environment: "node",
    // A call that normally answers within a second or two is sometimes held for 30-60 s
    // before the service answers it, on any service, so the default budget allows for that.
    testTimeout: 90000,
    hookTimeout: 90000,
    // Schema DDL (entity create/delete) breaks concurrent bulk inserts server-side
    // ("Insert bulk failed due to a schema change of the target table"), so that suite is
    // not excluded but moved to its own group that runs after the record-writing suites.
    // `include` is per-project: under `extends: true` a root `include` merges into both.
    projects: [
      {
        extends: true,
        test: {
          name: "integration",
          include: [INTEGRATION_SUITES],
          exclude: [...configDefaults.exclude, DATA_FABRIC_SCHEMA_SUITE],
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: {
          name: "integration-ddl",
          include: [DATA_FABRIC_SCHEMA_SUITE],
          sequence: { groupOrder: 1 },
        },
      },
    ],
    coverage: {
      provider: "v8",
      // Report every source file, as SonarCloud does, so a file no test imports shows at 0% instead of being left out
      include: ["src/**"],
      // Write coverage even when a test fails, so CI can still send it to SonarCloud
      reportOnFailure: true,
      reporter: ["text", "json", "html", "lcov"],
      reportsDirectory: "coverage-integration",
      exclude: [
        "node_modules/",
        "tests/",
        "dist/",
        "samples/**",
        "docs/**",
        "**/*.d.ts",
        "**/*.config.*",
        "**/index.ts",
      ],
    },
  },
});
