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
const ASKED = {
    app: APP,
    table: "order",
    record: RECORD,
    button: BUTTON,
    label: "Freigeben",
    place: "form",
    rules: "Contoso.canApprove",
    actions: "Contoso.approve",
};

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
    /** What waits for seconds. */
    const slow: Array<() => void> = [];
    const fetched: string[] = [];
    const copied: string[] = [];
    const tabs: string[] = [];
    const url = `${ORIGIN}/WebResources/cmdkit_/open.html?data=${encodeURIComponent(new URLSearchParams(asked).toString())}`;
    const { window } = new JSDOM(page, {
        url,
        runScripts: "dangerously",
        beforeParse(created) {
            const window = created as unknown as Realm;
            const fetch = (request: RequestInfo) => {
                fetched.push(new PageRequest(request).url);
                return Promise.resolve(new Response(app));
            };
            const wait = window.setTimeout.bind(window);
            const setTimeout = (run: () => void, ms = 0) => (ms < 1000 ? wait(run, ms) : slow.push(run));
            const setInterval = (tick: () => void) => ticks.push(tick);
            Object.assign(window, { open: (page: string) => void tabs.push(page), fetch, Request: PageRequest, Response, setInterval, setTimeout });
            Object.defineProperty(window.navigator, "language", { value: "de-DE" });
            Object.defineProperty(window.navigator, "clipboard", { value: { writeText: (text: string) => Promise.resolve(copied.push(text)) } });
            // jsdom cannot load what a page has made itself. The page it loads instead is there at once. And it does not give a document the address of the page that has opened it.
            window.URL.createObjectURL = () => "about:blank?made";
            const showAddress = ({ target }: Event) => {
                const inner = (target as HTMLIFrameElement).contentWindow as Realm;
                inner.History.prototype.replaceState = (_, __, address) =>
                    Object.defineProperty(inner.document, "URL", { value: new URL(address ?? "", ORIGIN).href, configurable: true });
                setTimeout(() => (target as Element).dispatchEvent(new window.Event("load")));
            };
            window.document.addEventListener("load", showAddress, { capture: true, once: true });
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
    /** What stands under the heading of the log. */
    const below = (what: string) => {
        let part: Element | null = [...document.querySelectorAll("h2")].find(({ textContent }) => textContent === "Protokoll des Klicks") ?? null;
        while (part && !part.matches(what)) part = part.nextElementSibling;
        return part;
    };
    return {
        window,
        inApp,
        scripts,
        fetched,
        copied,
        tabs,
        look: () => ticks[0]!(),
        /** The seconds are over that the functions have to start. */
        waitLong: () => slow.splice(0).forEach((run) => run()),
        panel: () => document.querySelector("aside")!.textContent,
        result: () => below("[role=status]")!.textContent,
        rows: () => [...below("ol")!.children].map((row) => [...row.children].slice(1).map((part) => part.textContent)),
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
        const { window, inApp, fetched } = await openTrial();
        expect(fetched).toEqual([expect.stringMatching(`^${ORIGIN}/main.aspx\\?appid=${APP}&pagetype=entityrecord&etn=order&id=${RECORD}&`)]);
        for (const { document } of [window, inApp])
            expect(document.querySelector("meta[http-equiv]")?.getAttribute("content")).toContain(`frame-src ${ORIGIN}/uclient/blank.htm;`);
        // In the empty page every frame starts with, going back would load the app anew. Only a browser shows that.
        expect(window.document.querySelector("iframe")?.getAttribute("src")).toBe("about:blank?made");
        expect(window.document.querySelector("iframe")?.getAttribute("sandbox")).toBe(
            "allow-scripts allow-same-origin allow-modals allow-forms allow-downloads",
        );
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

    it("finds a bar that has room for no command", async () => {
        const { window, look, panel } = await openTrial({ app: '<body><div role="menubar"><button data-id="OverflowButton">⋮</button></div></body>' });
        const now = vi.spyOn(window.performance, "now").mockReturnValue(1000);
        look();
        now.mockReturnValue(5000);
        look();
        expect(panel()).toContain("Der Button ist nicht in der Leiste");
    });

    const LIST_BAR = BAR.replace(BUTTON, "Mscrm.NewRecord");
    it.each([
        ["form", "Öffne in der App einen Datensatz", "auf dem Formular"],
        ["subgrid", "Öffne in der App einen Datensatz", "über einer Liste in einem Formular"],
        ["view", "Der Button ist nicht in der Leiste", "Eine Bedingung ist nicht erfüllt"],
    ])("says in the list of the table where to find a button of the %s", async (place, title, hint) => {
        const { window, inApp, look, panel } = await openTrial({ app: LIST_BAR, asked: { ...ASKED, record: "", place } });
        const now = vi.spyOn(window.performance, "now").mockReturnValue(1000);
        look();
        now.mockReturnValue(5000);
        look();
        expect(panel()).toContain(title);
        expect(panel()).toContain(hint);
        // Another page of the app starts anew.
        inApp.history.replaceState(null, "", "/main.aspx?pagetype=entityrecord");
        look();
        expect(panel()).toContain("Der Button wird gesucht");
    });

    it("follows a button into the menu that holds what the bar has no room for", async () => {
        const menu = `<div role="menubar"><button>⋮</button></div>${BAR.replace("menubar", "menu").replace("</div>", '<button data-id="a|b|Form|Save">Speichern</button></div>')}`;
        const { inApp, scripts, look, panel, rows, result } = await openTrial({ app: menu, functions: { approve: () => 1 } });
        look();
        expect(panel()).toContain("Klick in der App auf „Freigeben“");
        const [, button, save] = [...inApp.document.querySelectorAll("button")];
        button!.click();
        scripts.Contoso.approve!();
        expect(rows().at(-1)?.[0]).toBe("Funktion fertig");
        save!.click();
        expect(rows().at(-1)).toEqual(["Klick auf einen anderen Befehl", "Speichern"]);
        expect(result()).toBe("Ohne Fehler durchgelaufen");
    });

    describe("with a button at the very top of the app", () => {
        /** As in a real environment: the buttons show only an icon, and their names are written in another way than in the bars of a table. */
        const inTopBar = (id: string, label: string) =>
            `<button id="||contoso.Commandcrm_header_global-button" data-id="${id}" aria-label="${label}\n\nMehr"></button>`;
        const TOP = `<div id="topBar"><ul role="menubar">${inTopBar(BUTTON, "Freigeben")}${inTopBar("quickCreateLauncher", "Neu")}<button id="helpLauncher-button" data-id="helpLauncher"></button></ul></div>`;
        const asked = { app: APP, button: BUTTON, label: "Freigeben", place: "top", actions: "Contoso.approve" };

        it("opens the app on its first page, marks the button and logs its click", async () => {
            const { inApp, fetched, look, panel, click, rows, result } = await openTrial({
                asked,
                app: `<body>${TOP}</body>`,
                functions: { approve: () => 1 },
            });
            expect(fetched).toEqual([expect.stringMatching(`^${ORIGIN}/main.aspx\\?appid=${APP}&useSecondary`)]);
            look();
            expect(panel()).toContain("Klick in der App auf „Freigeben“");
            click(null);
            expect(result()).toBe("Ohne Fehler durchgelaufen");
            inApp.document.querySelectorAll("button")[1]!.click();
            expect(rows().at(-1)).toEqual(["Klick auf einen anderen Befehl", "Neu"]);
        });

        it("asks for no record when it is missing, but says that it can depend on the page", async () => {
            const { window, look, panel } = await openTrial({ asked, app: `<body>${TOP.replace(BUTTON, "other")}</body>` });
            const now = vi.spyOn(window.performance, "now").mockReturnValue(1000);
            look();
            now.mockReturnValue(5000);
            look();
            expect(panel()).toContain("Der Button ist nicht in der Leiste");
            expect(panel()).toContain("welche Seite der App offen ist");
        });

        it("does not take the top for the bar of the table, which comes later", async () => {
            const { window, look, panel } = await openTrial({ app: `<body>${TOP.replace(BUTTON, "other")}</body>` });
            const now = vi.spyOn(window.performance, "now").mockReturnValue(1000);
            look();
            now.mockReturnValue(5000);
            look();
            expect(panel()).toContain("Die App startet");
        });
    });

    it("says that the app does not start here when its page is out of reach", async () => {
        const { look, panel } = await openTrial({ app: "" });
        look();
        expect(panel()).toContain("Die App startet hier nicht");
    });

    it("shows what the own conditions answer, and how long they take", async () => {
        let answer: (isAllowed: boolean) => void = () => {};
        const { window, scripts, panel } = await openTrial({ functions: { canApprove: () => new Promise((resolve) => (answer = resolve)) } });
        expect(panel()).toContain("Contoso.canApproveBisher hat die App nicht erkennbar danach gefragt.");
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
                    const request = new trial.scripts.XMLHttpRequest();
                    request.open("POST", `${ORIGIN}/api/data/v9.2/orders`);
                    request.send('{"name":"A"}');
                    // The app writes too, but that is not about the button.
                    beacon(trial.inApp, "https://telemetry.example/collect");
                    await Promise.resolve();
                    return form;
                },
            },
        });
        const { inApp, click, rows, result } = trial;
        beacon(inApp, "https://telemetry.example/collect");
        beacon(inApp, "/api/data/v9.0/UpdateRecentItems");
        expect(rows()).toEqual([]);
        await click({ getAttribute() {} }, "Rahmenvertrag");
        expect(result()).toBe("Abgefangen. Ohne Probelauf würde das passieren: Datensatz anlegenOhne Fehler durchgelaufen.");
        expect(rows()).toEqual([
            ["Klick", "Freigeben"],
            ["Funktion gestartet", 'Contoso.approve, bekommt formContext, "Rahmenvertrag"'],
            ["Konsole", "Freigabe für Rahmenvertrag"],
            ["Datensatz anlegen", 'orders: {"name":"A"}', "abgefangen"],
            ["Antwort nachgestellt", expect.stringContaining("Ab hier kann es ohne Probelauf anders laufen")],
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
                    send("DELETE", "/api/data/v9.2/orders(1)/note");
                    send("POST", "/api/data/v9.2/contoso_approveorder");
                    send("POST", "/api/data/v9.2/orders(1)/order_Tasks");
                    send("POST", "/api/data/v9.2/orders(1)/Microsoft.Dynamics.CRM.contoso_Close");
                    send("POST", "/api/data/v9.2/contoso_Approve");
                    send("POST", "/api/data/v9.2/$batch", `Content-Type: application/http\r\n\r\nPOST ${ORIGIN}/api/data/v9.2/tasks HTTP/1.1\r\n`);
                    send("POST", "/XRMServices/2011/Organization.svc/web", "<s:Envelope />");
                    send("POST", "https://flow.example/run", "{}");
                    trial.scripts.open("/order");
                },
            },
        });
        trial.click();
        const written = trial.rows().filter(([, , tag]) => tag === "abgefangen");
        expect(written.map(([kind, text]) => `${kind}: ${text}`).sort()).toEqual([
            "Aktion ausführen: contoso_Approve",
            "Aktion ausführen: orders(1)/Microsoft.Dynamics.CRM.contoso_Close",
            "Alte Schnittstelle (SOAP) aufrufen, vielleicht nur zum Lesen: /XRMServices/2011/Organization.svc/web: <s:Envelope />",
            "Datensatz anlegen oder Aktion ausführen: contoso_approveorder",
            "Datensatz anlegen: orders(1)/order_Tasks",
            "Datensatz löschen: orders(1)",
            "Datensatz ändern: orders(1)/note",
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

    it("names the functions that have not started, and takes it back when they start late after all", async () => {
        const functions: Functions = { approve: () => 1 };
        const { inApp, click, scripts, result, rows, waitLong } = await openTrial({ asked: { ...ASKED, actions: "Contoso.approve,Contoso.send" }, functions });
        click();
        beacon(inApp, "/api/data/v9.0/UpdateRecentItems");
        expect(result()).toBe("Läuft noch …");
        waitLong();
        expect(result()).toMatch(/^Noch nicht alles gestartet.*: Contoso\.send\./);
        const script = scripts.document.createElement("script");
        functions.send = () => 1;
        scripts.document.head.append(script);
        script.dispatchEvent(new scripts.Event("load"));
        scripts.Contoso.send!();
        expect(rows().at(-1)?.[0]).toBe("Funktion fertig");
        expect(result()).toBe("Ohne Fehler durchgelaufen");
    });

    it("keeps two clicks apart", async () => {
        const ends: Array<() => void> = [];
        const { click, rows, result } = await openTrial({ functions: { approve: () => new Promise<void>((resolve) => ends.push(resolve)) } });
        const first = click();
        const second = click();
        ends[0]!();
        await first;
        expect(result()).toBe("Läuft noch …");
        ends[1]!();
        await second;
        expect(result()).toBe("Ohne Fehler durchgelaufen");
        expect(rows().map(([kind]) => kind)).toEqual(["Klick", "Funktion gestartet", "Funktion fertig"]);
    });

    it.each([
        ["made by a bundler", (approve: () => unknown) => Object.defineProperty({ other: 2 }, "approve", { enumerable: true, get: () => approve })],
        ["frozen", (approve: () => unknown) => Object.freeze({ other: 2, approve })],
    ])("watches a function whose object is %s", async (_, objectWith) => {
        const functions = objectWith(() => "done") as unknown as Functions;
        const { click, scripts, rows } = await openTrial({ functions });
        expect(click()).toBe("done");
        expect(rows().at(-1)).toEqual(["Funktion fertig", expect.stringContaining('"done"')]);
        expect(scripts.Contoso.other).toBe(2);
    });

    it("says when an error came after it had stepped in itself", async () => {
        const trial = await openTrial({ functions: { approve: async () => Promise.resolve(trial.scripts.open("/order")).then((tab) => tab!.focus()) } });
        await expect(trial.click()).rejects.toThrow("null");
        expect(trial.result()).toContain("Mit einem Fehler beendetDavor hat der Probelauf etwas abgefangen");
    });

    it("still counts what the function of the button does after the user has gone on", async () => {
        let goOn = () => {};
        const trial = await openTrial({
            app: BAR.replace("</div>", '<button data-id="order|NoRelationship|Form|Mscrm.Refresh">Aktualisieren</button></div>'),
            functions: { approve: () => new Promise<void>((resolve) => (goOn = resolve)).then(() => void beacon(trial.scripts, "/api/data/v9.2/orders")) },
        });
        const done = trial.click();
        trial.inApp.document.querySelectorAll("button")[1]!.click();
        goOn();
        await done;
        expect(trial.result()).toContain("Ohne Probelauf würde das passieren: Datensatz anlegen");
    });

    it("does not take what the user opens for something the button did", async () => {
        const answers = [() => 1, () => Promise.reject(new Error("Broken."))];
        const { inApp, press, click, tabs, rows, result } = await openTrial({ functions: { approve: () => answers.shift()!() } });
        const wantTab = () => {
            const link = Object.assign(inApp.document.createElement("a"), { href: `${ORIGIN}/order` });
            inApp.document.body.append(link);
            link.dispatchEvent(new inApp.MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true }));
        };
        click();
        press("Command Checker von Microsoft (dort wird gespeichert)");
        wantTab();
        expect(tabs).toEqual([expect.stringMatching(/^\/main\.aspx.*&ribbondebug=true$/)]);
        expect(rows().at(-1)).toEqual(["Du wolltest einen neuen Tab öffnen", `${ORIGIN}/order`, "abgefangen"]);
        expect(result()).toBe("Ohne Fehler durchgelaufen");
        await expect(click()).rejects.toThrow("Broken.");
        expect(result()).toBe("Mit einem Fehler beendet");
    });

    it("stops a tab that a script opens from the topmost window", async () => {
        const { window, click, result } = await openTrial({
            functions: {
                approve() {
                    for (const isAttached of [true, false]) {
                        const link = Object.assign(window.document.createElement("a"), { href: `${ORIGIN}/order`, target: "_blank" });
                        if (isAttached) window.document.body.append(link);
                        const stopped = new Promise((resolve) => link.addEventListener("click", (event) => setTimeout(() => resolve(event.defaultPrevented))));
                        link.click();
                        isStopped.push(stopped);
                    }
                },
            },
        });
        const isStopped: Array<Promise<unknown>> = [];
        click();
        expect(await Promise.all(isStopped)).toEqual([true, true]);
        expect(result()).toContain("Seite öffnen");
    });

    it("does not forget with the next click that it had stepped in", async () => {
        const steps = [() => beacon(trial.scripts, "/api/data/v9.2/orders"), () => Promise.reject(new Error("Not found."))];
        const trial = await openTrial({ functions: { approve: () => steps.shift()!() } });
        trial.click();
        await expect(trial.click()).rejects.toThrow("Not found.");
        expect(trial.result()).toBe("Mit einem Fehler beendetDavor hat der Probelauf etwas abgefangen, ohne ihn muss der Fehler also nicht auftreten.");
    });

    it("takes it for a page that did not open when the browser keeps a script from leading the app there", async () => {
        const refusal = "Failed to set the 'href' property on 'Location': The current window does not have permission to navigate the target frame to";
        const { click, rows, result } = await openTrial({
            functions: { approve: () => Promise.reject(new DOMException(`${refusal} '${ORIGIN}/main.aspx?etn=order'.`, "SecurityError")) },
        });
        await expect(click()).rejects.toThrow("permission");
        expect(rows()).toContainEqual(["Seite öffnen", `${ORIGIN}/main.aspx?etn=order`, "abgefangen"]);
        expect(result()).toBe("Abgefangen. Ohne Probelauf würde das passieren: Seite öffnenOhne Fehler durchgelaufen.");
    });

    it("does not count what the user does afterwards", async () => {
        const { inApp, scripts, click, rows, result } = await openTrial({
            app: BAR.replace("</div>", '<button data-id="order|NoRelationship|Form|Mscrm.Save">Speichern</button></div>'),
            functions: { approve: () => 1 },
        });
        click();
        inApp.document.querySelectorAll("button")[1]!.click();
        beacon(scripts, "/api/data/v9.2/orders");
        expect(rows().slice(-2)).toEqual([
            ["Klick auf einen anderen Befehl", "Speichern"],
            ["Datensatz anlegen", "orders: x", "abgefangen"],
        ]);
        expect(result()).toBe("Ohne Fehler durchgelaufenAbgefangen, nachdem du in der App weitergemacht hast, also wohl nicht vom Button: Datensatz anlegen");
    });

    describe("tells what the user does in the form from what the button does", () => {
        const start = async (approve: () => unknown) => {
            const trial = await openTrial({ app: `${BAR}<main></main>`, functions: { approve } });
            const form = trial.inApp.document.querySelector("main")!;
            const { KeyboardEvent } = trial.inApp;
            const press = (key: string, type = "keydown") => form.dispatchEvent(new KeyboardEvent(type, { key, bubbles: true }));
            return { ...trial, press };
        };
        const HELD = "Abgefangen. Ohne Probelauf würde das passieren: Datensatz anlegenOhne Fehler durchgelaufen.";
        const save = ({ scripts }: { scripts: Realm }) => beacon(scripts, "/api/data/v9.2/orders");

        it.each(["keydown", "pointerdown"])("once the user goes on (%s)", async (type) => {
            const trial = await start(() => 1);
            trial.click();
            trial.waitLong();
            trial.press("a", type);
            save(trial);
            expect(trial.rows().at(-1)).toEqual(["Datensatz anlegen", "orders: x", "abgefangen"]);
            expect(trial.result()).toMatch(/^Ohne Fehler durchgelaufen.*also wohl nicht vom Button: Datensatz anlegen$/);
        });

        it("but not within the first seconds", async () => {
            const trial = await start(() => 1);
            trial.click();
            trial.press("a");
            save(trial);
            expect(trial.result()).toBe(HELD);
        });

        it("but not while a function is running, nor by the key that leads to another window", async () => {
            let end = () => {};
            const trial = await start(() => new Promise<void>((resolve) => (end = resolve)));
            const done = trial.click();
            trial.waitLong();
            trial.press("a");
            end();
            await done;
            trial.press("Alt");
            save(trial);
            expect(trial.result()).toBe(HELD);
        });

        it("but not when its function leads to another page after all", async () => {
            const kept = new DOMException(
                "The current window does not have permission to navigate the target frame to 'https://contoso.example/x'.",
                "SecurityError",
            );
            let fail = () => {};
            const trial = await start(() => new Promise((_, reject) => (fail = () => reject(kept))));
            const done = trial.click();
            // Another command of the bar ends the click at once.
            const other = Object.assign(trial.inApp.document.createElement("button"), { textContent: "Aktualisieren" });
            other.dataset.id = "order|NoRelationship|Form|Mscrm.Refresh";
            trial.inApp.document.querySelector("[role=menubar]")!.append(other);
            other.click();
            fail();
            await expect(done).rejects.toThrow("permission");
            expect(trial.result()).toBe("Abgefangen. Ohne Probelauf würde das passieren: Seite öffnenOhne Fehler durchgelaufen.");
        });

        it("but not while the button may have asked something", async () => {
            const trial = await start(() => 1);
            trial.click();
            trial.waitLong();
            const dialog = trial.inApp.document.createElement("div");
            dialog.role = "dialog";
            trial.inApp.document.body.append(dialog);
            // The app shows the list of a lookup beside its dialog.
            trial.press("a");
            dialog.remove();
            save(trial);
            expect(trial.result()).toBe(HELD);
        });

        it("and names what goes wrong by then, as either may be the reason", async () => {
            const trial = await start(() => 1);
            trial.click();
            trial.waitLong();
            trial.press("a");
            const { ErrorEvent } = trial.scripts;
            trial.scripts.dispatchEvent(new ErrorEvent("error", { error: new Error("Not approved.") }));
            expect(trial.rows().at(-1)).toEqual(["Fehler in einem Skript", "Not approved."]);
            expect(trial.result()).toMatch(/^Ohne Fehler durchgelaufenEs gab einen Fehler, nachdem du in der App weitergemacht hast/);
            const kept = new DOMException(
                "The current window does not have permission to navigate the target frame to 'https://contoso.example/x'.",
                "SecurityError",
            );
            trial.scripts.dispatchEvent(new ErrorEvent("error", { error: kept }));
            expect(trial.rows().at(-1)).toEqual(["Seite öffnen", "https://contoso.example/x", "abgefangen"]);
            expect(trial.result()).toContain("also wohl nicht vom Button: Seite öffnen");
        });
    });

    it("names what goes to other addresses, also when the script did the same before the click", async () => {
        const trial = await openTrial({
            functions: {
                approve() {
                    beacon(trial.scripts, "https://flow.example/run");
                    const request = new trial.scripts.XMLHttpRequest();
                    request.open("GET", "https://flow.example/ask");
                    request.send();
                    request.abort();
                },
            },
        });
        beacon(trial.scripts, "https://flow.example/run");
        trial.click();
        expect(trial.rows()).toContainEqual(["Etwas an eine fremde Adresse schicken", "https://flow.example/run: x", "abgefangen"]);
        expect(trial.rows()).toContainEqual(["Eine fremde Adresse abfragen", "https://flow.example/ask", "wirklich gesendet"]);
    });

    it("names a page that would open, but does not blame the button for what the app may load itself", async () => {
        const { window, inApp, click, rows, result } = await openTrial({ functions: { approve: () => 1 } });
        const block = (blockedURI: string) =>
            inApp.document.dispatchEvent(Object.assign(new window.Event("securitypolicyviolation"), { effectiveDirective: "frame-src", blockedURI }));
        click();
        block("https://apps.powerapps.com");
        expect(rows().at(-1)?.[0]).toBe("Etwas aus Power Apps laden");
        expect(result()).toBe("Ohne Fehler durchgelaufen");
        block(`${ORIGIN}/WebResources/dialog.html`);
        expect(result()).toContain("Seite öffnen");
    });

    it("says that the app is gone when something has led it to another page", async () => {
        const { window, look, panel } = await openTrial();
        Object.defineProperty(window.document.querySelector("iframe"), "contentDocument", { value: null });
        look();
        expect(panel()).toContain("Die App ist weg");
    });

    it("lets older scripts find the app in the topmost window", async () => {
        const { window, inApp } = await openTrial();
        Object.assign(inApp, { Xrm: { Page: 1 } });
        expect((window as unknown as { Xrm: unknown }).Xrm).toEqual({ Page: 1 });
    });

    it("starts the log anew with the next click, and copies it", async () => {
        const { click, rows, press, copied } = await openTrial({ functions: { approve: () => 1 } });
        click();
        click();
        expect(rows()).toHaveLength(3);
        press("Protokoll kopieren");
        expect(copied).toEqual([expect.stringMatching(/^Freigeben\n.*Klick {2}Freigeben\n.*Funktion gestartet {2}Contoso\.approve\n.*Funktion fertig/)]);
    });

    it("shows what its address says as text, and takes no id that is none", async () => {
        const { window, panel, fetched } = await openTrial({ asked: { ...ASKED, label: "<b>A</b>", record: "1&etn=x", rules: "<b>alert(1)</b>" } });
        expect(panel()).toContain("Probelauf: <b>A</b>");
        expect(panel()).toContain("<b>alert(1)</b>");
        expect(window.document.querySelector("aside b")).toBeNull();
        expect(fetched[0]).toContain("pagetype=entitylist");
    });

    it("keeps a function whose name has a mistake in it, beside one that works", async () => {
        const { click, result, waitLong } = await openTrial({
            asked: { ...ASKED, actions: "Contoso.approve,Contoso.send()" },
            functions: { approve: () => 1 },
        });
        click();
        waitLong();
        expect(result()).toMatch(/^Noch nicht alles gestartet.*: Contoso\.send\(\)\. Vielleicht gibt es keine/);
    });
});
