import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createHistory, type Version } from "../../src/core/ribbon/history";
import { loadOwnRibbon, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { publishRibbon } from "../../src/core/ribbon/publish";
import { menu, placedIn, withParts, without } from "../support/drafts";
import { bar, openWindow, type, undo } from "../support/openWindow";
import { LAB } from "../support/publishing";

const HISTORY = "history|https://contoso.example|cmdkit_lab";
/** The tooltip of a lab button says the same as its label, so it goes along. */
const TEXTS = "Beschriftung, Tooltip, Weiterer Text im Tooltip";
const APP_BEHIND = /^Die App hat den jetzigen Stand noch nicht bestätigt/;

type Window = Awaited<ReturnType<typeof openWindow>>;
const click = async ({ user }: Window, name: string | RegExp) => user.click(await screen.findByRole("button", { name }));
const heading = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });
const versions = () =>
    within(screen.getByRole("navigation", { name: "Verlauf von Command Lab" }))
        .getAllByRole("button")
        .map((button) => button.textContent);
/** What going back would change, line by line. */
const effects = () =>
    within(screen.getByRole("list", { name: "Was sich ändert, wenn du zurückgehst" }))
        .getAllByRole("listitem")
        .map((line) => line.textContent);
/** The bar as it looks with the chosen state. */
const oldBar = () =>
    within(screen.getByRole("list", { name: "Leiste" }))
        .getAllByRole("listitem")
        .map((button) => button.textContent);
const labelRow = ({ world }: Window) => world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.Label")!;

async function publishLabel(window: Window, label: string) {
    await type(window.user, "Beschriftung", `${label}{Enter}`);
    await click(window, "Veröffentlichen 1");
    await click(window, "In Contoso veröffentlichen");
}
/** The window after one publish: the first button is called "Uno" now. */
async function published(change?: (world: FakeWorld) => void) {
    const window = await openWindow(/^Formular/, change);
    await publishLabel(window, "Uno");
    await click(window, "Weiterarbeiten");
    return window;
}

describe("the history of a table", () => {
    it("is empty until the first publish", async () => {
        const window = await openWindow(/^Formular/);
        await click(window, "Verlauf");
        expect(await screen.findByText(/^Noch gibt es keine früheren Stände/)).toBeVisible();
        await click(window, "Verlauf");
        expect(await screen.findByRole("group", { name: "Leiste" })).toBeVisible();
    });

    it("names every state by what has changed, and shows the bar of an old one", async () => {
        const window = await published();
        await click(window, "Neuer Button");
        await window.user.keyboard("Freigeben{Enter}");
        await click(window, "Veröffentlichen 1");
        await click(window, "In Contoso veröffentlichen");
        await click(window, "Weiterarbeiten");
        await click(window, "Verlauf");
        expect(await heading("Stand 2")).toBeVisible();
        expect(versions()).toEqual([
            expect.stringMatching(/^3.*Freigeben: Neu.*in der Umgebung/),
            expect.stringMatching(/^2.*Uno: Beschriftung, Tooltip.*: „Eins & <Zwei>“ ist jetzt „Uno“/),
            expect.stringMatching(/^1.*Original vor der ersten Änderung.*wird nie gelöscht/),
        ]);
        expect(oldBar()).toContain("Uno");
        expect(oldBar()).not.toContain("Freigeben");
        expect(effects()).toEqual(["Entfällt Freigeben"]);

        await click(window, /^1 /);
        expect(await heading("Stand 1")).toBeVisible();
        expect(oldBar()).toContain("Eins & <Zwei>");
        expect(effects()).toEqual([`Geändert Eins & <Zwei> ${TEXTS}: „Uno“ ist jetzt „Eins & <Zwei>“`, "Entfällt Freigeben"]);
    });

    it("goes back to an old state by the same way as every publish", async () => {
        const window = await published();
        await click(window, "Verlauf");
        await click(window, "Als XML vergleichen");
        expect(screen.getByRole("table", { name: "LocLabel cmdkit.lab.R1.Label" })).toBeVisible();
        await click(window, "Vergleichen und zurückkehren");
        expect(await heading("1 Änderung")).toBeVisible();
        expect(labelRow(window).rdx).toContain("Uno");
        await click(window, "In Contoso veröffentlichen");
        expect(await heading(/^Angekommen/)).toBeVisible();
        expect(labelRow(window).rdx).toContain("Eins");
        await click(window, "Weiterarbeiten");
        await click(window, "Verlauf");
        await waitFor(() => expect(versions()).toHaveLength(3));
        expect(versions()[0]).toMatch(/^3.*in der Umgebung/);
        // The state before is chosen, whatever was before it on the last visit.
        expect(await heading("Stand 2")).toBeVisible();
    });

    it("tells that open changes make way for the old state, and undo brings them back", async () => {
        const window = await published();
        await type(window.user, "Beschriftung", "Due{Enter}");
        await click(window, "Verlauf");
        expect((await screen.findAllByText("1 Änderung, noch nicht veröffentlicht"))[0]).toBeVisible();
        expect(effects()).toContain("Verworfen Deine offene Änderung Mit „Rückgängig“ holst du sie zurück, bis du oder jemand anderes veröffentlicht.");
        await click(window, "Als Entwurf laden");
        await screen.findByRole("group", { name: "Leiste" });
        expect(bar()).toContain("Eins & <Zwei>");
        await window.user.click(undo());
        expect(bar()).toContain("Due");
    });

    it("tells when somebody has changed the ribbon elsewhere", async () => {
        const window = await published();
        const changeElsewhere = async (from: string, to: string) => {
            for (const row of window.world.tables.ribbondiffs!) row.rdx = String(row.rdx).replaceAll(from, to);
            await click(window, /^Command Lab/);
            await window.openTable();
        };
        await changeElsewhere("Uno", "Tre");
        await screen.findByRole("article", { name: "Tre" });
        await click(window, "Verlauf");
        expect(await screen.findByText("Jetziger Stand der Umgebung")).toBeVisible();
        expect(versions().map((name) => name.includes("in der Umgebung"))).toEqual([false, false]);
        await click(window, /^2 /);
        expect(effects()).toEqual([`Geändert Uno ${TEXTS}: „Tre“ ist jetzt „Uno“`]);
        expect(screen.getByText(APP_BEHIND)).toBeVisible();

        await click(window, "Verlauf");
        await changeElsewhere("Tre", "Eins &amp; &lt;Zwei&gt;");
        await click(window, "Verlauf");
        // The app still shows what came after it.
        expect(await screen.findByRole("button", { name: /^1 .*in der Umgebung/ })).toBeVisible();
        expect(screen.getByText(APP_BEHIND)).toBeVisible();
    });

    it("does not take a change made elsewhere for shown by the app when a publish on top of it has failed", async () => {
        const window = await published();
        labelRow(window).rdx = String(labelRow(window).rdx).replace("Uno", "Tre");
        await click(window, /^Command Lab/);
        await window.openTable();
        await screen.findByRole("article", { name: "Tre" });
        const refuse = vi.spyOn(window.fake.actions, "execute").mockRejectedValueOnce(new Error("Timeout."));
        await publishLabel(window, "Due");
        await heading("Das Veröffentlichen hat nicht geklappt");
        refuse.mockRestore();
        await click(window, "Zurück zum Entwurf");
        await click(window, "Verlauf");
        expect(await screen.findByRole("button", { name: /^3 .*in der Umgebung/ })).toBeVisible();
        expect(await screen.findByText(APP_BEHIND)).toBeVisible();
    });

    it("takes a change only for dropped when going back would drop it", async () => {
        const window = await published();
        await type(window.user, "Beschriftung", "Due{Enter}");
        await click(window, "Verlauf");
        await click(window, /^2 /);
        expect(screen.getByText("Diesen Stand hat die Umgebung gerade.")).toBeVisible();
        expect(screen.queryByText("Verworfen")).toBeNull();
        await click(window, /^1 /);
        expect(screen.getByText("Verworfen")).toBeVisible();
        await click(window, "Vergleichen und zurückkehren");
        await click(window, "Zurück zum Entwurf");
        await click(window, "Verlauf");
        // The draft is that state already.
        expect(await heading("Stand 1")).toBeVisible();
        expect(screen.queryByText("Verworfen")).toBeNull();
    });

    it("names what happens to the other buttons when a menu comes back", async () => {
        const window = await openWindow(/^Formular/);
        const { client, actions, localStore } = window.fake;
        const base = await loadOwnRibbon(client, LAB.name);
        const history = createHistory(localStore, "https://contoso.example");
        const solution = String(window.world.tables.solutions!.find(({ uniquename }) => uniquename === "cmdkit_lab")!.solutionid);
        const publish = async (from: OwnRibbon, draft: OwnRibbon) => {
            const tools = { client, actions, history, wait: () => Promise.resolve(), onStep: () => {} };
            expect((await publishRibbon(tools, { solutionId: solution, base: from, draft })).kind).toBe("written");
            return draft;
        };
        const inMenu = await publish(base, withParts(base, menu("own.More", "Zwo")));
        await publish(inMenu, withParts(without(inMenu, "own.More"), placedIn("Mscrm.Form.cmdkit_lab.MainTab.Save.Controls", "own.More.Zwo", 95)));
        await click(window, /^Command Lab/);
        await window.openTable();
        await click(window, "Verlauf");
        expect(await heading("Stand 2")).toBeVisible();
        expect(effects()).toEqual([expect.stringMatching(/^Kommt zurück Menu .*Zwo: Anderer Platz$/)]);
    });

    it("tells what a publish has changed, not what a failed one before it had wanted", async () => {
        const window = await openWindow(/^Formular/);
        const refuse = vi.spyOn(window.fake.actions, "execute").mockRejectedValueOnce(new Error("No privilege."));
        await publishLabel(window, "Uno");
        expect(await heading("Das Veröffentlichen hat nicht geklappt")).toBeVisible();
        refuse.mockRestore();
        await click(window, "Zurück zum Entwurf");
        await screen.findByRole("group", { name: "Leiste" });
        await window.user.click(undo());
        await click(window, "Neuer Button");
        await window.user.keyboard("Freigeben{Enter}");
        await click(window, "Veröffentlichen 1");
        await click(window, "In Contoso veröffentlichen");
        await click(window, "Weiterarbeiten");
        await click(window, "Verlauf");
        await heading(/^Stand/);
        expect(versions()).toEqual([
            expect.stringMatching(/^3 Freigeben: Neu \d/),
            expect.stringMatching(/^2 Uno: .*gesendet, aber nicht bestätigt/),
            expect.stringMatching(/^1 /),
        ]);
    });

    it("shows the state that is on its way as soon as it is sent, and nothing else as such", async () => {
        const window = await published();
        const { actions } = window.fake;
        const execute = actions.execute.bind(actions);
        let release = () => {};
        const held = new Promise<void>((resolve) => (release = resolve));
        vi.spyOn(actions, "execute").mockImplementation((name, parameters) => held.then(() => execute(name, parameters)));
        const answer = window.hold("GetClientMetadata");
        await type(window.user, "Beschriftung", "Due{Enter}");
        await click(window, "Veröffentlichen 1");
        await click(window, "In Contoso veröffentlichen");
        await click(window, "Weiterarbeiten");
        await click(window, "Verlauf");
        expect(await screen.findByRole("button", { name: /^2 .*in der Umgebung/ })).not.toHaveTextContent("Wird veröffentlicht");
        expect(screen.queryByText(APP_BEHIND)).toBeNull();
        answer();
        expect(await screen.findByRole("button", { name: /^3 .*Wird veröffentlicht/ })).toBeVisible();
        release();
        expect(await screen.findByRole("button", { name: /^3 .*in der Umgebung/ })).toBeVisible();
        expect(screen.queryByText(/Wird veröffentlicht/)).toBeNull();
    });

    it("offers the state before the one of the environment, not one that has failed", async () => {
        const window = await published();
        const refuse = vi.spyOn(window.fake.actions, "execute").mockRejectedValueOnce(new Error("Timeout."));
        await publishLabel(window, "Due");
        await heading("Das Veröffentlichen hat nicht geklappt");
        refuse.mockRestore();
        await click(window, "Zurück zum Entwurf");
        await click(window, "Verlauf");
        expect(await heading("Stand 1")).toBeVisible();
        expect(screen.getByRole("button", { name: /^2 .*in der Umgebung/ })).toBeVisible();

        await click(window, "Verlauf");
        await publishLabel(window, "Tre");
        await click(window, "Weiterarbeiten");
        await click(window, "Verlauf");
        expect(await heading("Stand 2")).toBeVisible();
        expect(screen.getByRole("button", { name: /^4 .*in der Umgebung/ })).toBeVisible();
    });

    it("tells that the app is behind once its bar is there", async () => {
        const window = await published((world) => (world.appRefreshes = false));
        const answer = window.hold("GetClientMetadata");
        await click(window, /^Hauptansicht/);
        await click(window, "Verlauf");
        await click(window, /^2 .*in der App nicht bestätigt/);
        expect(screen.queryByText(APP_BEHIND)).toBeNull();
        answer();
        expect(await screen.findByText(APP_BEHIND)).toBeVisible();
    });

    it("does not take the publish of another table for one of this table", async () => {
        const window = await published((world) => {
            world.appRefreshes = false;
            const [lab] = world.tables.solutioncomponents!;
            const account = world.tables.EntityDefinitions!.find(({ LogicalName }) => LogicalName === "account")!;
            world.tables.solutioncomponents!.push({ ...lab, objectid: account.MetadataId });
        });
        const openTable = async (name: RegExp) => {
            await click(window, /^(Command Lab|Account) cmdkit_lab/);
            await click(window, name);
            await click(window, /^Formular/);
        };
        await openTable(/^Account/);
        await click(window, "Neuer Button");
        await window.user.keyboard("Freigeben{Enter}");
        const held = vi.spyOn(window.fake.actions, "execute").mockReturnValue(new Promise(() => {}));
        await click(window, "Veröffentlichen 1");
        await click(window, "In Contoso veröffentlichen");
        await click(window, "Weiterarbeiten");
        await openTable(/^Command Lab/);
        await click(window, "Verlauf");
        expect(await screen.findByRole("button", { name: /^2 .*in der App nicht bestätigt/ })).toBeVisible();
        expect(screen.getByRole("button", { name: "Vergleichen und zurückkehren" })).toBeDisabled();
        expect(screen.getByText("Sieh dir zuerst das Ergebnis des letzten Veröffentlichens an.")).toBeVisible();
        held.mockRestore();
    });

    it("publishes a state again that the app did not show", async () => {
        const window = await published((world) => (world.appRefreshes = false));
        await click(window, "Verlauf");
        await click(window, /^2 .*in der App nicht bestätigt/);
        expect(screen.queryByRole("button", { name: "Vergleichen und zurückkehren" })).toBeNull();
        expect(screen.getByText(APP_BEHIND)).toBeVisible();
        window.world.appRefreshes = true;
        await click(window, "Nochmal veröffentlichen");
        expect(await heading(/^Angekommen|^Veröffentlicht, aber nicht alles/)).toBeVisible();
        await click(window, "Weiterarbeiten");
        expect(bar()).toContain("Uno");
        await click(window, "Verlauf");
        await heading("Stand 1");
        expect(screen.queryByText(APP_BEHIND)).toBeNull();
    });

    it("says that nothing has changed when the loaded state was brought back after a failure", async () => {
        const window = await openWindow(/^Formular/);
        const refuse = vi.spyOn(window.fake.actions, "execute").mockRejectedValueOnce(new Error("Timeout."));
        await publishLabel(window, "Uno");
        expect(await heading("Das Veröffentlichen hat nicht geklappt")).toBeVisible();
        refuse.mockRestore();
        await click(window, "Zurück zum Entwurf");
        await screen.findByRole("group", { name: "Leiste" });
        await window.user.click(undo());
        await click(window, /^Veröffentlichen/);
        await click(window, "In Contoso veröffentlichen");
        await click(window, "Weiterarbeiten");
        await click(window, "Verlauf");
        expect(await screen.findByRole("button", { name: /^3 .*in der Umgebung/ })).toHaveTextContent("Keine Änderungen");
    });

    it("hands a state over as a file, and says when that fails", async () => {
        const window = await published();
        const save = vi.spyOn(window.host, "saveFile").mockRejectedValueOnce(new Error("Disk full.")).mockResolvedValue(undefined);
        await click(window, "Verlauf");
        await click(window, "XML exportieren");
        expect(await screen.findByText("Disk full.")).toBeVisible();
        await click(window, "XML exportieren");
        await waitFor(() => expect(screen.queryByText("Disk full.")).toBeNull());
        const [name, content] = save.mock.lastCall!;
        expect(name).toBe("cmdkit_lab-1.xml");
        expect(content).toContain('<Title description="Eins &amp; &lt;Zwei&gt;" languagecode="1033" />');
        expect(content).toMatch(/^<RibbonDiffXml>\n {2}<CustomActions>/);
    });

    it("still shows the other states when one cannot be read, and goes back to them", async () => {
        const window = await published();
        const { localStore } = window.fake;
        const [original, ...others] = (await localStore.get(HISTORY)) as Version[];
        const damaged = others.map((version) => ({ ...version, file: "bm8gemlw" }));
        // An earlier version of the tool did not keep the modern commands.
        await localStore.set(HISTORY, [original, ...damaged, { ...original!, number: 3, state: "found", modern: undefined }]);
        await type(window.user, "Beschriftung", "Due{Enter}");
        await click(window, "Verlauf");
        expect(await screen.findByRole("button", { name: /^2 .*lässt sich nicht lesen/ })).toBeDisabled();
        expect(screen.getByRole("button", { name: /^3 .*nicht dabeisteht, welche modernen Buttons es gab/ })).toBeDisabled();
        expect(await heading("Stand 1")).toBeVisible();
        await click(window, "Vergleichen und zurückkehren");
        await click(window, "In Contoso veröffentlichen");
        expect(await heading(/^Angekommen|^Veröffentlicht, aber nicht alles/)).toBeVisible();
        expect(labelRow(window).rdx).toContain("Eins");
    });

    it("explains a history it cannot read, and tries again", async () => {
        const window = await published();
        const get = vi.spyOn(window.host.localStore, "get").mockRejectedValueOnce(new Error("Locked."));
        await click(window, "Verlauf");
        expect(await screen.findByText("Locked.")).toBeVisible();
        get.mockRestore();
        await click(window, "Nochmal versuchen");
        expect(await heading("Stand 1")).toBeVisible();
    });
});
