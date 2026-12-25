import { describe, expect, it, vi } from "vitest";
import page from "../../src/core/openApp.html?raw";

const APP = "a1a1a1a1-0000-4000-8000-000000000001";

/** Runs the script of the page in a browser that has kept something of the app. */
async function visit(search: string, change: (browser: { cacheNames: string[]; removeCache: (name: string) => Promise<boolean> }) => void = () => {}) {
    const log: string[] = [];
    const message = { textContent: "" };
    const browser = { cacheNames: ["mainaspx", "gcm_1"], removeCache: (name: string) => Promise.resolve(log.push(`cache ${name}`) > 0) };
    change(browser);
    const globals = {
        location: { search, replace: (url: string) => log.push(`go ${url}`) },
        navigator: { serviceWorker: { getRegistrations: () => Promise.resolve([{ unregister: () => Promise.resolve(log.push("worker")) }]) } },
        caches: { keys: () => Promise.resolve(browser.cacheNames), delete: (name: string) => browser.removeCache(name) },
        localStorage: { clear: () => log.push("local storage") },
        document: { getElementById: () => message },
    };
    const script = /<script>([\s\S]*)<\/script>/.exec(page)?.[1] ?? "";
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- The page is a file of its own, and this is its only script.
    new Function(...Object.keys(globals), script)(...Object.values(globals));
    await vi.waitFor(() => expect(log.some((line) => line.startsWith("go")) || message.textContent).toBeTruthy(), { timeout: 8000 });
    return { log, message: message.textContent };
}
const asking = (data: string) => `?data=${encodeURIComponent(data)}`;

describe("the page that opens an app with its current command bar", () => {
    it("empties the store of the app first, and then opens the list of the table", async () => {
        const { log } = await visit(asking(`app=${APP}&table=cmdkit_lab`));
        expect(log.at(-1)).toBe(`go /main.aspx?appid=${APP}&pagetype=entitylist&etn=cmdkit_lab`);
        expect(log).toEqual(expect.arrayContaining(["worker", "cache mainaspx", "cache gcm_1", "local storage"]));
    });

    it("goes on when another open tab holds on to the store", async () => {
        const { log } = await visit(asking(`app=${APP}&table=cmdkit_lab`), (browser) => (browser.removeCache = () => new Promise(() => {})));
        expect(log.slice(-2)).toEqual(["local storage", expect.stringMatching(/^go /)]);
    }, 10_000);

    it.each(["", asking("app=javascript:alert(1)&table=x"), asking(`app=${APP}&table=${encodeURIComponent("x&url=//evil.example")}`)])(
        "goes nowhere for anything else than an app and a table: %s",
        async (search) => {
            const { log, message } = await visit(search);
            expect(log).toEqual([]);
            expect(message).toContain("Command Toolkit");
        },
    );
});
