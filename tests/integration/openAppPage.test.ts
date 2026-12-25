import { describe, expect, it, vi } from "vitest";
import page from "../../src/core/openApp.html?raw";

const APP = "a1a1a1a1-0000-4000-8000-000000000001";

/** Runs the script of the page in a browser that has kept something of the app. */
async function visit(search: string, workers: "one" | "none that ends" | "not supported" = "one") {
    const log: string[] = [];
    const message = { textContent: "" };
    const unregister = () => (workers === "one" ? Promise.resolve(log.push("worker")) : new Promise(() => {}));
    const globals = {
        location: { search, replace: (url: string) => log.push(`go ${url}`) },
        navigator: workers === "not supported" ? {} : { serviceWorker: { getRegistrations: () => Promise.resolve([{ unregister }]) } },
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
const LIST = `go /main.aspx?appid=${APP}&pagetype=entitylist&etn=cmdkit_lab`;

describe("the page that opens an app with its current command bar", () => {
    it("empties what the app has stored first, and then opens the list of the table", async () => {
        expect((await visit(asking(`app=${APP}&table=cmdkit_lab`))).log).toEqual(["worker", "local storage", LIST]);
    });

    it.each(["none that ends", "not supported"] as const)(
        "goes on when the service worker is %s",
        async (workers) => {
            expect((await visit(asking(`app=${APP}&table=cmdkit_lab`), workers)).log).toEqual(["local storage", LIST]);
        },
        10_000,
    );

    it.each(["", asking("app=javascript:alert(1)&table=x"), asking(`app=${APP}&table=${encodeURIComponent("x&url=//evil.example")}`)])(
        "goes nowhere for anything else than an app and a table: %s",
        async (search) => {
            const { log, message } = await visit(search);
            expect(log).toEqual([]);
            expect(message).toContain("Command Toolkit");
        },
    );
});
