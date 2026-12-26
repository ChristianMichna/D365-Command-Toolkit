import { describe, expect, it, vi } from "vitest";
import page from "virtual:helper-page";

const APP = "a1a1a1a1-0000-4000-8000-000000000001";

/** Runs the script of the page in a browser that has kept something of the app. */
async function visit(search: string, workers: "one" | "none that ends" | "not supported" = "one", language = "en-US") {
    const log: string[] = [];
    const message = { textContent: "" };
    const unregister = () => (workers === "one" ? Promise.resolve(log.push("worker")) : new Promise(() => {}));
    const globals = {
        location: { search, replace: (url: string) => log.push(`go ${url}`) },
        navigator: workers === "not supported" ? { language } : { language, serviceWorker: { getRegistrations: () => Promise.resolve([{ unregister }]) } },
        localStorage: { clear: () => log.push("local storage") },
        window: {},
        document: { getElementById: () => message, documentElement: {} },
    };
    const script = /<script>([\s\S]*)<\/script>/.exec(page)?.[1] ?? "";
    // eslint-disable-next-line @typescript-eslint/no-implied-eval, @typescript-eslint/no-unsafe-call -- The page is a file of its own, and this is its only script.
    new Function(...Object.keys(globals), script)(...Object.values(globals));
    // A page that goes nowhere has said so at once.
    if (!message.textContent.startsWith("The Command") && !message.textContent.startsWith("Das Command"))
        await vi.waitFor(() => expect(log.at(-1)).toMatch(/^go/), { timeout: 8000 });
    return { log, message: message.textContent };
}
const asking = (data: string) => `?data=${encodeURIComponent(data)}`;
const LIST = `go /main.aspx?appid=${APP}&pagetype=entitylist&etn=cmdkit_lab`;

describe("the page that opens an app with its current command bar", () => {
    it("empties what the app has stored first, and then opens the list of the table", async () => {
        expect((await visit(asking(`app=${APP}&table=cmdkit_lab`))).log).toEqual(["worker", "local storage", LIST]);
    });

    it("opens the app itself for the bar at the very top, which belongs to no table", async () => {
        expect((await visit(asking(`app=${APP}`))).log).toEqual(["worker", "local storage", `go /main.aspx?appid=${APP}`]);
    });

    it.each(["none that ends", "not supported"] as const)(
        "goes on when the service worker is %s",
        async (workers) => {
            expect((await visit(asking(`app=${APP}&table=cmdkit_lab`), workers)).log).toEqual(["local storage", LIST]);
        },
        10_000,
    );

    it("speaks the language of the browser", async () => {
        const messageIn = async (language: string, search = "") => (await visit(search, "one", language)).message;
        expect(await messageIn("de-DE")).toMatch(/^Das Command Toolkit öffnet/);
        expect(await messageIn("fr-FR")).toMatch(/^The Command Toolkit opens/);
        expect(await messageIn("de", asking(`app=${APP}&table=cmdkit_lab`))).toMatch(/^Die App öffnet sich/);
    });

    it.each(["", asking("app=javascript:alert(1)&table=x"), asking(`app=${APP}&table=${encodeURIComponent("x&url=//evil.example")}`)])(
        "goes nowhere for anything else than an app and a table: %s",
        async (search) => {
            const { log, message } = await visit(search);
            expect(log).toEqual([]);
            expect(message).toContain("Command Toolkit");
        },
    );
});
