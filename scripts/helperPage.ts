import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build, type Plugin } from "vite";

const file = (name: string) => fileURLToPath(new URL(`../src/helper/${name}`, import.meta.url));

async function buildPage(): Promise<string> {
    const [result] = [
        await build({
            configFile: false,
            logLevel: "silent",
            publicDir: false,
            build: { write: false, minify: false, target: "es2022", lib: { entry: file("page.ts"), formats: ["iife"], name: "helper" } },
        }),
    ].flat();
    if (!result || !("output" in result)) throw new Error("The helper page could not be built.");
    const script = result.output[0].code.replaceAll("</script", "<\\/script");
    const html = await readFile(file("page.html"), "utf8");
    return html.replace("<!-- script -->", () => `<script>\n${script}</script>`);
}

/** Makes the page the tool brings into an environment available as one text: `import page from "virtual:helper-page"`. */
export function helperPage(): Plugin {
    return {
        name: "helper-page",
        resolveId: (id) => (id === "virtual:helper-page" ? `\0${id}` : undefined),
        async load(id) {
            if (id !== "\0virtual:helper-page") return;
            for (const name of ["page.html", "page.ts", "trial.ts", "guard.ts", "functions.ts", "texts.ts"]) this.addWatchFile(file(name));
            return `export default ${JSON.stringify(await buildPage())}`;
        },
        /** `npm run dev` has the page too, with a small stand-in for the app. */
        configureServer({ middlewares }) {
            const pages: Record<string, () => Promise<string>> = {
                "/WebResources/cmdkit_/open.html": buildPage,
                "/main.aspx": () => readFile(new URL("demoApp.html", import.meta.url), "utf8"),
                "/uclient/blank.htm": () => Promise.resolve("<!doctype html>"),
            };
            middlewares.use((request, response, next) => {
                const page = pages[(request.url ?? "").replace(/\?.*/s, "")];
                if (!page) return next();
                page().then((html) => response.setHeader("Content-Type", "text/html;charset=utf-8").end(html), next);
            });
        },
    };
}
