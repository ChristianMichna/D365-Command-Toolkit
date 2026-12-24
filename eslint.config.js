// @ts-check
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import boundaries from "eslint-plugin-boundaries";
import globals from "globals";
import tseslint from "typescript-eslint";

/**
 * One layer rule of the architecture: elements of `from` may only import the listed types.
 * @param {string} from
 * @param {string[]} to
 */
const layer = (from, to) => ({ from: { element: { type: from } }, allow: { to: { element: { types: to } } } });

export default defineConfig(
    { ignores: ["dist", "node_modules", ".claude", "coverage"] },
    js.configs.recommended,
    ...tseslint.configs.strictTypeChecked,
    {
        languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
        rules: {
            "@typescript-eslint/restrict-template-expressions": ["error", { allowNumber: true }],
            "@typescript-eslint/no-confusing-void-expression": "off",
        },
    },
    {
        files: ["src/**/*.ts"],
        plugins: { boundaries },
        settings: {
            "boundaries/elements": [
                { type: "core", pattern: "src/core/**" },
                { type: "app", pattern: "src/app/**" },
                { type: "adapters", pattern: "src/adapters/**" },
            ],
            "import/resolver": { typescript: true },
        },
        rules: {
            "boundaries/dependencies": [
                "error",
                {
                    default: "disallow",
                    policies: [layer("core", ["core"]), layer("adapters", ["core", "adapters"]), layer("app", ["core", "app"])],
                },
            ],
            // Core and app never touch the host, the DOM or the network.
            "no-restricted-globals": ["error", "window", "document", "fetch", "localStorage", "toolboxAPI", "dataverseAPI"],
        },
    },
    { files: ["src/adapters/**"], rules: { "no-restricted-globals": "off" } },
    {
        files: ["tests/**", "*.config.{js,ts}"],
        languageOptions: { globals: { ...globals.node } },
        rules: { "@typescript-eslint/no-non-null-assertion": "off" },
    },
);
