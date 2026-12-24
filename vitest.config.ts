import { defineConfig } from "vitest/config";

export default defineConfig({
    test: {
        projects: [
            {
                test: {
                    name: "core",
                    include: ["tests/integration/**/*.test.ts", "tests/properties/**/*.test.ts", "tests/contract/fake.contract.test.ts"],
                    environment: "node",
                },
            },
            {
                test: { name: "live", include: ["tests/contract/live.contract.test.ts"], environment: "node", testTimeout: 60_000 },
            },
        ],
    },
});
