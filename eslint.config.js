// @ts-check
import js from "@eslint/js";
import { defineConfig } from "eslint/config";
import boundaries from "eslint-plugin-boundaries";
import reactHooks from "eslint-plugin-react-hooks";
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
        files: ["src/**/*.{ts,tsx}"],
        plugins: { boundaries, "react-hooks": /** @type {any} */ (reactHooks) },
        settings: {
            "boundaries/elements": [
                { type: "core", pattern: "src/core/**" },
                { type: "app", pattern: "src/app/**" },
                { type: "ui", pattern: "src/ui/**" },
                { type: "adapters", pattern: "src/adapters/**" },
                { type: "helper", pattern: "src/helper/**" },
            ],
            "import/resolver": { typescript: true },
        },
        rules: {
            ...reactHooks.configs.recommended.rules,
            "boundaries/dependencies": [
                "error",
                {
                    default: "disallow",
                    policies: [
                        layer("core", ["core"]),
                        layer("helper", ["helper"]),
                        layer("adapters", ["core", "adapters"]),
                        layer("app", ["core", "app"]),
                        layer("ui", ["core", "app", "ui"]),
                    ],
                },
            ],
            // Core and app never touch the host, the DOM or the network.
            "no-restricted-globals": ["error", "window", "document", "fetch", "localStorage", "toolboxAPI", "dataverseAPI"],
        },
    },
    { files: ["src/adapters/**", "src/helper/**", "src/ui/**", "src/main.tsx", "src/headless.ts"], rules: { "no-restricted-globals": "off" } },
    {
        files: ["tests/**", "scripts/**", "*.config.{js,ts}"],
        languageOptions: { globals: { ...globals.node } },
        rules: { "@typescript-eslint/no-non-null-assertion": "off" },
    },
);
