import { defineConfig } from "vite";

/** The entry for AI agents: one CommonJS file next to the window, because PPTB loads it in Node. It ends in .cjs, because package.json says "module". */
export default defineConfig({
    publicDir: false,
    build: {
        outDir: "dist",
        emptyOutDir: false,
        target: "node20",
        lib: { entry: "src/headless.ts", formats: ["cjs"], fileName: () => "headless.cjs" },
    },
});
