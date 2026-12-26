import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { openWindow, type } from "../support/openWindow";

const APP = demoWorld().tables.appmodules![0]!;
const SALES = demoWorld().tables.appmodules![1]!;
const direct = (app = APP) => `https://contoso.example/main.aspx?appid=${String(app.appmoduleid)}&pagetype=entitylist&etn=cmdkit_lab`;
const byPage = (app = APP) =>
    `https://contoso.example/WebResources/cmdkit_/open.html?data=${encodeURIComponent(`app=${String(app.appmoduleid)}&table=cmdkit_lab`)}`;
const withPage = ({ tables }: FakeWorld) =>
    tables.solutions!.push({ solutionid: "page", uniquename: "cmdkit_open", version: "99.0.0.0", ismanaged: true, isvisible: true });
const inBothApps = ({ tables }: FakeWorld) =>
    tables.appmodulecomponents!.push({ ...tables.appmodulecomponents![0], _appmoduleidunique_value: SALES.appmoduleidunique });

type Window = Awaited<ReturnType<typeof openWindow>>;
const click = async ({ user }: Window, name: string | RegExp) => user.click(await screen.findByRole("button", { name }));
const question = () => screen.findByRole("region", { name: "In der App ansehen" });
const isAsked = () => screen.queryByRole("region", { name: "In der App ansehen" }) !== null;

/** The window right after a publish that has arrived. */
async function published(change?: (world: FakeWorld) => void, stage = "Dev") {
    const environment = { name: "Contoso", url: "https://contoso.example", stage };
    const window = await openWindow(/^Formular/, change, () => Promise.resolve(environment));
    await type(window.user, "Beschriftung", "Uno{Enter}");
    await click(window, "Veröffentlichen 1");
    await click(window, "In Contoso veröffentlichen");
    await screen.findByRole("heading", { level: 1, name: /^Angekommen/ });
    return window;
}

describe("seeing the published buttons in the app", () => {
    it("opens the list of the table at once when there is nothing to ask", async () => {
        const window = await published(withPage);
        await click(window, "In der App ansehen");
        await vi.waitFor(() => expect(window.opened).toEqual([byPage()]));
        expect(isAsked()).toBe(false);
    });

    it("sets up the page that shows the new bar once the user agrees, and only the first time", async () => {
        const window = await published();
        const execute = vi.spyOn(window.fake.actions, "execute");
        await click(window, "In der App ansehen");
        expect(await question()).toHaveTextContent(/Eine Hilfsseite in Contoso anlegen/);
        expect(await question()).toHaveFocus();
        expect(execute).not.toHaveBeenCalled();
        await click(window, "In Contoso anlegen und App öffnen");
        await vi.waitFor(() => expect(window.opened).toEqual([byPage()]));
        await click(window, "In der App ansehen");
        await vi.waitFor(() => expect(window.opened).toEqual([byPage(), byPage()]));
        expect(execute).toHaveBeenCalledTimes(1);
    });

    it("asks anew when the user has removed the page meanwhile", async () => {
        const window = await published((world) => void (withPage(world), inBothApps(world)));
        await click(window, "In der App ansehen");
        expect(await question()).toHaveTextContent(String(SALES.name));
        await click(window, "Einstellungen");
        await click(window, "Hilfsseite entfernen");
        await screen.findByRole("button", { name: "Hilfs-Solution entfernen" });
        await vi.waitFor(() => expect(screen.queryByRole("button", { name: "Hilfsseite entfernen" })).toBeNull());
        await click(window, "Fertig");
        await click(window, "In der App ansehen");
        expect(await question()).toHaveTextContent(/Eine Hilfsseite in Contoso anlegen/);
    });

    it("opens the app without the page when the user does not want it", async () => {
        const window = await published();
        await click(window, "In der App ansehen");
        await click(window, "Nur die App öffnen");
        await vi.waitFor(() => expect(window.opened).toEqual([direct()]));
    });

    it("says why the page could not be set up, and still opens the app", async () => {
        const window = await published();
        vi.spyOn(window.fake.actions, "execute").mockRejectedValueOnce(new Error("No privilege."));
        await click(window, "In der App ansehen");
        await click(window, "In Contoso anlegen und App öffnen");
        expect(await screen.findByText("No privilege.")).toBeVisible();
        expect(window.opened).toEqual([]);
        await click(window, "Nur die App öffnen");
        await vi.waitFor(() => expect(window.opened).toEqual([direct()]));
    });

    it.each(["the question", "the consent"])("goes nowhere when PPTB is connected with another environment before %s", async (when) => {
        const window = await published();
        const execute = vi.spyOn(window.fake.actions, "execute");
        const reconnect = () =>
            vi.spyOn(window.host, "loadEnvironment").mockResolvedValue({ name: "Fabrikam", url: "https://fabrikam.example", stage: "Production" });
        if (when === "the question") reconnect();
        await click(window, "In der App ansehen");
        if (when === "the consent") {
            await question();
            reconnect();
            await click(window, "In Contoso anlegen und App öffnen");
        }
        expect(await screen.findByRole("alert")).toHaveTextContent(/nicht mehr mit der Umgebung verbunden/);
        expect(execute).not.toHaveBeenCalled();
        expect(window.opened).toEqual([]);
    });

    it("opens nothing any more when the user has gone on meanwhile", async () => {
        const window = await published();
        const { actions } = window.fake;
        const execute = actions.execute.bind(actions);
        let done: Promise<unknown> | undefined;
        let release = () => {};
        const held = new Promise<void>((resolve) => (release = resolve));
        vi.spyOn(actions, "execute").mockImplementation((name, parameters) => (done = held.then(() => execute(name, parameters))));
        await click(window, "In der App ansehen");
        await click(window, "In Contoso anlegen und App öffnen");
        await click(window, "Weiterarbeiten");
        release();
        await done;
        await screen.findByRole("group", { name: "Leiste" });
        expect(window.opened).toEqual([]);
    });

    it("brings nothing of its own into another environment than a development one", async () => {
        const window = await published(undefined, "Production");
        const execute = vi.spyOn(window.fake.actions, "execute");
        await click(window, "In der App ansehen");
        expect(await question()).toHaveTextContent(/Dein Browser zeigt vielleicht noch eine Weile die alte Leiste/);
        expect(screen.queryByRole("button", { name: /anlegen/ })).toBeNull();
        await click(window, "Command Lab App");
        await vi.waitFor(() => expect(window.opened).toEqual([direct()]));
        expect(execute).not.toHaveBeenCalled();
    });

    it("forgets the question when the user goes on working", async () => {
        const window = await published();
        await click(window, "In der App ansehen");
        await question();
        await click(window, "Weiterarbeiten");
        await type(window.user, "Beschriftung", "Due{Enter}");
        await click(window, "Veröffentlichen 1");
        await click(window, "In Contoso veröffentlichen");
        await screen.findByRole("heading", { level: 1, name: /^Angekommen/ });
        expect(isAsked()).toBe(false);
    });

    it("does not bring it in either when the connection has got another stage meanwhile", async () => {
        const window = await published();
        const execute = vi.spyOn(window.fake.actions, "execute");
        await click(window, "In der App ansehen");
        await question();
        vi.spyOn(window.host, "loadEnvironment").mockResolvedValue({ name: "Contoso", url: "https://contoso.example", stage: "Production" });
        await click(window, "In Contoso anlegen und App öffnen");
        expect(await screen.findByRole("button", { name: "Command Lab App" })).toBeVisible();
        expect(execute).not.toHaveBeenCalled();
        expect(window.opened).toEqual([]);
    });

    it("asks for the app when several hold the table", async () => {
        const window = await published((world) => {
            withPage(world);
            inBothApps(world);
        });
        await click(window, "In der App ansehen");
        const apps = within(await question()).getAllByRole("button");
        expect(apps.map((app) => app.textContent)).toEqual(["Command Lab App", "Sales"]);
        let release = () => {};
        const held = new Promise<void>((resolve) => (release = resolve));
        vi.spyOn(window.host, "openPage").mockImplementation((url) => held.then(() => window.opened.push(url)));
        await click(window, "Sales");
        await click(window, "Sales");
        release();
        await vi.waitFor(() => expect(window.opened).toEqual([byPage(SALES)]));
        expect(isAsked()).toBe(false);
    });

    it("offers every app when none holds the table", async () => {
        const window = await published((world) => {
            withPage(world);
            world.tables.appmodulecomponents = [];
        });
        await click(window, "In der App ansehen");
        expect(await question()).toHaveTextContent(/Keine App enthält Command Lab/);
        expect(within(await question()).getAllByRole("button")).toHaveLength(window.world.tables.appmodules!.length);
    });

    it("explains when the browser does not open, and tries again", async () => {
        const window = await published(withPage);
        vi.spyOn(window.host, "openPage").mockRejectedValueOnce(new Error("No browser."));
        await click(window, "In der App ansehen");
        expect(await screen.findByText("No browser.")).toBeVisible();
        await click(window, "Command Lab App");
        await vi.waitFor(() => expect(window.opened).toEqual([byPage()]));
    });
});
