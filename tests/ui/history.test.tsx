import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { bar, openWindow, type, undo } from "../support/openWindow";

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
            expect.stringMatching(/^2.*Uno: Beschriftung: „Eins & <Zwei>“ ist jetzt „Uno“/),
            expect.stringMatching(/^1.*Original vor der ersten Änderung.*wird nie gelöscht/),
        ]);
        expect(oldBar()).toContain("Uno");
        expect(oldBar()).not.toContain("Freigeben");
        expect(effects()).toEqual(["Entfällt Freigeben"]);

        await click(window, /^1 /);
        expect(await heading("Stand 1")).toBeVisible();
        expect(oldBar()).toContain("Eins & <Zwei>");
        expect(effects()).toEqual(["Geändert Eins & <Zwei> Beschriftung: „Uno“ ist jetzt „Eins & <Zwei>“", "Entfällt Freigeben"]);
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
    });

    it("tells that open changes make way for the old state, and undo brings them back", async () => {
        const window = await published();
        await type(window.user, "Beschriftung", "Due{Enter}");
        await click(window, "Verlauf");
        expect((await screen.findAllByText("1 Änderung, noch nicht veröffentlicht"))[0]).toBeVisible();
        expect(effects()).toContain("Verworfen Deine offene Änderung Bis zum nächsten Veröffentlichen holst du sie mit „Rückgängig“ zurück.");
        await click(window, "Als Entwurf laden");
        await screen.findByRole("group", { name: "Leiste" });
        expect(bar()).toContain("Eins & <Zwei>");
        await window.user.click(undo());
        expect(bar()).toContain("Due");
    });

    it("tells when somebody has changed the ribbon elsewhere", async () => {
        const window = await published();
        labelRow(window).rdx = String(labelRow(window).rdx).replace("Uno", "Tre");
        await click(window, /^Command Lab/);
        await window.openTable();
        await screen.findByRole("article", { name: "Tre" });
        await click(window, "Verlauf");
        expect(await screen.findByText("Außerhalb des Tools geändert")).toBeVisible();
        expect(versions().map((name) => name.includes("in der Umgebung"))).toEqual([false, false]);
        await click(window, /^2 /);
        expect(effects()).toEqual(["Geändert Uno Beschriftung: „Tre“ ist jetzt „Uno“"]);
    });

    it("publishes a state again that the app did not show", async () => {
        const window = await published((world) => (world.appRefreshes = false));
        await click(window, "Verlauf");
        await click(window, /^2 .*in der App nicht bestätigt/);
        expect(screen.queryByRole("button", { name: "Vergleichen und zurückkehren" })).toBeNull();
        window.world.appRefreshes = true;
        await click(window, "Nochmal veröffentlichen");
        expect(await heading(/^Angekommen|^Veröffentlicht, aber nicht alles/)).toBeVisible();
        await click(window, "Weiterarbeiten");
        expect(bar()).toContain("Uno");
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
