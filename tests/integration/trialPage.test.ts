/** The page of the trial run as the environment gets it, with an app in it that is as small as possible. */
import { JSDOM } from "jsdom";
import { describe, expect, it, vi } from "vitest";
import page from "virtual:helper-page";
import type { Realm } from "../../src/helper/guard";

const APP = "a1a1a1a1-0000-4000-8000-000000000001";
const RECORD = "b2b2b2b2-0000-4000-8000-000000000001";
const BUTTON = "contoso.approve.Button";
const ORIGIN = "https://contoso.example";
const BAR = `<body><div role="menubar"><button data-id="order|NoRelationship|Form|${BUTTON}">Freigeben</button></div></body>`;
const ASKED = { app: APP, table: "order", record: RECORD, button: BUTTON, label: "Freigeben", rules: "Contoso.canApprove", actions: "Contoso.approve" };

/** The one of Node knows no page that an address could belong to. */
class PageRequest extends Request {
    constructor(input: RequestInfo, init?: RequestInit) {
        super(typeof input === "string" ? new URL(input, ORIGIN) : input, init);
    }
}

type Functions = Record<string, (...args: unknown[]) => unknown>;
interface Opened {
    asked?: Record<string, string>;
    /** The page of the app, as the server gives it. */
    app?: string;
    /** What the customer's script brings. */
    functions?: Functions;
}

async function openTrial({ asked = ASKED, app = BAR, functions = {} }: Opened = {}) {
    const ticks: Array<() => void> = [];
    const fetched: string[] = [];
    const copied: string[] = [];
    const url = `${ORIGIN}/WebResources/cmdkit_/open.html?data=${encodeURIComponent(new URLSearchParams(asked).toString())}`;
    const { window } = new JSDOM(page, {
        url,
        runScripts: "dangerously",
        beforeParse(created) {
            const window = created as unknown as Realm;
            const fetch = (request: Request) => {
                fetched.push(request.url);
                return Promise.resolve(new Response(app));
            };
            const setInterval = (tick: () => void) => ticks.push(tick);
            Object.assign(window, { fetch, Request: PageRequest, Response, setInterval });
            Object.defineProperty(window.navigator, "language", { value: "de-DE" });
            Object.defineProperty(window.navigator, "clipboard", { value: { writeText: (text: string) => Promise.resolve(copied.push(text)) } });
            // Unlike a browser, jsdom does not give a document the address of the page that has opened it.
            window.History.prototype.replaceState = () => {};
            const replaceChildren = Object.getOwnPropertyDescriptor(window.Element.prototype, "replaceChildren")?.value as typeof document.body.replaceChildren;
            window.Element.prototype.replaceChildren = function (...nodes) {
                replaceChildren.apply(this, nodes);
                const inner = this.querySelector("iframe")?.contentWindow;
                if (inner) (inner as Realm).History.prototype.replaceState = () => {};
            };
        },
    }) as unknown as { window: Realm };
    const { document } = window;
    await vi.waitFor(() => expect(ticks).toHaveLength(1));
    const inApp = document.querySelector("iframe")!.contentWindow as Realm;
    // The real app keeps the scripts of the customer in a frame of its own, and the browser says so when one has run.
    const holder = inApp.document.createElement("iframe");
    inApp.document.body.append(holder);
    const scripts = holder.contentWindow as Realm & { Contoso: Functions };
    scripts.Contoso = functions;
    const script = scripts.document.createElement("script");
    scripts.document.head.append(script);
    script.dispatchEvent(new scripts.Event("load"));
    return {
        window,
        inApp,
        scripts,
        fetched,
        copied,
        look: () => ticks[0]!(),
        panel: () => document.querySelector("aside")!.textContent,
        rows: () => [...document.querySelectorAll(".log li")].map((row) => [...row.children].slice(1).map((part) => part.textContent)),
        press: (name: string) => [...document.querySelectorAll("button")].find((button) => button.textContent === name)!.click(),
        /** A click on the button in the app, which then calls the function as the app does. */
        click: (...args: unknown[]) => {
            let result: unknown;
            const run = () => (result = scripts.Contoso.approve?.(...args));
            const button = inApp.document.querySelector("button")!;
            button.addEventListener("click", run, { once: true });
            button.click();
            return result;
        },
    };
}
const beacon = (realm: Realm, url: string, body = "x") => realm.navigator.sendBeacon(url, body);

describe("the page of the trial run", () => {
    it("runs the app with the record, and lets no page load in it beside the empty ones it needs", async () => {
        const { window, fetched } = await openTrial();
        expect(fetched).toEqual([expect.stringMatching(`^${ORIGIN}/main.aspx\\?appid=${APP}&pagetype=entityrecord&etn=order&id=${RECORD}&`)]);
        expect(window.document.querySelector("meta[http-equiv]")?.getAttribute("content")).toContain(`frame-src ${ORIGIN}/uclient/blank.htm;`);
        expect(window.document.querySelector("iframe")?.getAttribute("sandbox")).toBe("allow-scripts allow-same-origin allow-modals");
    });

    it("guards the app before its first script runs", async () => {
        const { inApp } = await openTrial({ app: `<head><script>window.sent = navigator.sendBeacon("/api/data/v9.2/orders", "{}")</script></head>${BAR}` });
        // jsdom has no beacon of its own, so only the guard can have answered.
        expect((inApp as unknown as { sent: boolean }).sent).toBe(true);
    });

    it("tells whether the button is in the bar, and marks it", async () => {
        const { window, inApp, look, panel } = await openTrial();
        const now = vi.spyOn(window.performance, "now").mockReturnValue(1000);
        const button = inApp.document.querySelector("button")!;
        expect(panel()).toContain("Die App startet");
        look();
        expect(panel()).toContain("Klick in der App auf „Freigeben“");
        expect(button.style.outline).not.toBe("");
        // Another button may begin with the same id.
        button.setAttribute("data-id", `order|NoRelationship|Form|${BUTTON}2`);
        now.mockReturnValue(5000);
        look();
        expect(panel()).toContain("Der Button ist nicht in der Leiste");
    });

    it("does not call the button missing while its conditions may still be on their way", async () => {
        const { window, look, panel } = await openTrial({ app: BAR.replace(BUTTON, "Mscrm.SavePrimary") });
        const now = vi.spyOn(window.performance, "now").mockReturnValue(1000);
        look();
        now.mockReturnValue(3000);
        look();
        expect(panel()).toContain("Die App startet");
        now.mockReturnValue(4500);
        look();
        expect(panel()).toContain("Der Button ist nicht in der Leiste");
    });

    it("says that the app does not start here when its page is out of reach", async () => {
        const { look, panel } = await openTrial({ app: "" });
        look();
        expect(panel()).toContain("Die App startet hier nicht");
    });

    it("shows what the own conditions answer, and how long they take", async () => {
        let answer: (isAllowed: boolean) => void = () => {};
        const { window, scripts, panel } = await openTrial({ functions: { canApprove: () => new Promise((resolve) => (answer = resolve)) } });
        expect(panel()).toContain("Contoso.canApproveDie App hat noch nicht danach gefragt.");
        const now = vi.spyOn(window.performance, "now").mockReturnValue(1000);
        const asked = scripts.Contoso.canApprove!();
        now.mockReturnValue(4200);
        answer(true);
        expect(await asked).toBe(true);
        expect(panel()).toContain("Contoso.canApprovetrue · 3,2 sSie braucht 3,2 s.");
    });

    it("warns about a condition that returns nothing, and about one that fails", async () => {
        const answers = [() => undefined, () => JSON.parse("{") as unknown];
        const { scripts, panel } = await openTrial({ functions: { canApprove: () => answers.shift()!() } });
        scripts.Contoso.canApprove!();
        expect(panel()).toMatch(/undefined · .*Sie gibt nichts zurück/);
        expect(() => scripts.Contoso.canApprove!()).toThrow(SyntaxError);
        expect(panel()).toMatch(/Contoso\.canApproveFehler in der Funktion: .*JSON/);
    });

    it("writes down what the click does and what it would have saved", async () => {
        const trial = await openTrial({
            functions: {
                async approve(form, text) {
                    trial.scripts.console.log("Freigabe für", text);
                    beacon(trial.scripts, "/api/data/v9.2/orders", '{"name":"A"}');
                    // The app writes too, but that is not about the button.
                    beacon(trial.inApp, "https://telemetry.example/collect");
                    await Promise.resolve();
                    return form;
                },
            },
        });
        const { window, inApp, click, rows } = trial;
        const result = () => window.document.querySelector(".log")!.previousElementSibling!.textContent;
        beacon(inApp, "https://telemetry.example/collect");
        beacon(inApp, "/api/data/v9.0/UpdateRecentItems");
        expect(rows()).toEqual([]);
        await click({ getAttribute() {} }, "Rahmenvertrag");
        expect(result()).toBe("Ohne Fehler durchgelaufenAbgefangen, würde in Produktion aber passieren: Datensatz anlegen");
        expect(rows()).toEqual([
            ["Klick", "Freigeben"],
            ["Funktion gestartet", 'Contoso.approve, bekommt formContext, "Rahmenvertrag"'],
            ["Konsole", "Freigabe für Rahmenvertrag"],
            ["Datensatz anlegen", 'orders: {"name":"A"}', "abgefangen"],
            ["Antwort nachgestellt", expect.stringContaining("Ab hier kann es in Produktion anders laufen")],
            ["Funktion fertig", expect.stringMatching(/^Contoso\.approve, gibt nach .* s formContext zurück$/)],
        ]);
    });

    it("names what would have been written", async () => {
        const trial = await openTrial({
            functions: {
                approve() {
                    const send = (method: string, url: string, body = "") => {
                        const request = new trial.scripts.XMLHttpRequest();
                        request.open(method, new URL(url, ORIGIN));
                        request.send(body);
                    };
                    send("PATCH", "/api/data/v9.2/orders(1)", '{ "state": 1 }');
                    send("DELETE", "/api/data/v9.2/orders(1)");
                    send("POST", "/api/data/v9.2/contoso_Approve");
                    send("POST", "/api/data/v9.2/$batch", `Content-Type: application/http\r\n\r\nPOST ${ORIGIN}/api/data/v9.2/tasks HTTP/1.1\r\n`);
                    send("POST", "https://flow.example/run", "{}");
                    trial.scripts.open("/order");
                },
            },
        });
        trial.click();
        const written = trial.rows().filter(([, , tag]) => tag === "abgefangen");
        expect(written.map(([kind, text]) => `${kind}: ${text}`).sort()).toEqual([
            "Aktion ausführen: contoso_Approve",
            "Datensatz löschen: orders(1)",
            'Datensatz ändern: orders(1): { "state": 1 }',
            "Etwas an eine fremde Adresse schicken: https://flow.example/run: {}",
            "Mehrere Anfragen auf einmal: POST tasks",
            `Seite öffnen: ${ORIGIN}/order`,
        ]);
    });

    it("says that it went wrong when the function fails, even after a while", async () => {
        const { click, rows, panel } = await openTrial({ functions: { approve: () => Promise.reject(new Error("Not allowed.")) } });
        await expect(click()).rejects.toThrow("Not allowed.");
        expect(rows().at(-1)).toEqual(["Fehler in der Funktion", "Contoso.approve: Not allowed."]);
        expect(panel()).toContain("Mit einem Fehler beendet");
    });

    it("says that no function started, whatever else the app does meanwhile", async () => {
        const { inApp, click, rows, panel } = await openTrial();
        click();
        beacon(inApp, "/api/data/v9.0/UpdateRecentItems");
        beacon(inApp, "/api/data/v9.0/orders");
        await vi.waitFor(() => expect(rows().at(-1)?.[0]).toBe("Keine Funktion gestartet"), { timeout: 4000 });
        expect(panel()).toContain("Mit einem Fehler beendet");
    });

    it("starts the log anew with the next click, and copies it", async () => {
        const { click, rows, press, copied } = await openTrial({ functions: { approve: () => 1 } });
        click();
        click();
        expect(rows()).toHaveLength(3);
        press("Protokoll kopieren");
        expect(copied).toEqual([expect.stringMatching(/^Freigeben\n.*Klick {2}Freigeben\n.*Funktion gestartet {2}Contoso\.approve\n.*Funktion fertig/)]);
    });

    it("takes nothing from its address that is not a name", async () => {
        const { window, panel } = await openTrial({ asked: { ...ASKED, label: "<b>A</b>", record: "1&etn=x", rules: "alert(1)" } });
        expect(panel()).toContain("Probelauf: <b>A</b>");
        expect(panel()).not.toContain("alert");
        expect(window.document.querySelector("aside b")).toBeNull();
    });
});
