import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { bar, openWindow, type, undo } from "../support/openWindow";
import { BUSY } from "../support/publishing";

type Window = Awaited<ReturnType<typeof openWindow>>;
const click = async ({ user }: Window, name: string | RegExp) => user.click(await screen.findByRole("button", { name }));
const heading = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });
const region = (name: string) => within(screen.getByRole("region", { name }));
const rowsOf = (part: string) =>
    within(screen.getByRole("table", { name: part }))
        .getAllByRole("row")
        .map((row) =>
            within(row)
                .getAllByRole("cell")
                .map((cell) => cell.textContent.trim()),
        );
const LABEL_PART = "LocLabel cmdkit.lab.R1.Label";

/** The window with a new label for the first button. */
async function renamed(change?: (world: FakeWorld) => void) {
    const window = await openWindow(/^Formular/, change);
    await type(window.user, "Beschriftung", "Uno & <Zwei>{Enter}");
    return window;
}
const send = async (window: Window) => {
    await click(window, /^Veröffentlichen/);
    await click(window, "In Contoso veröffentlichen");
};
/** Somebody else changes a text in the environment. */
const meddle = ({ world }: Window, id: string, from: string, to: string) => {
    const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === id)!;
    row.rdx = String(row.rdx).replace(from, to);
};

describe("before the publish", () => {
    it("shows the changes in words and in the XML", async () => {
        const window = await renamed();
        await click(window, "Veröffentlichen 1");
        expect(await heading("1 Änderung")).toBeVisible();
        expect(screen.getByRole("button", { name: /^Uno & <Zwei>/ })).toHaveTextContent(
            "Beschriftung, Tooltip, Weiterer Text im Tooltip: „Eins & <Zwei>“ ist jetzt „Uno & <Zwei>“",
        );
        const lines = rowsOf(LABEL_PART);
        expect(lines).toHaveLength(5);
        const [oldNumber, oldText, newNumber, newText] = lines[2]!;
        expect(oldNumber).toMatch(/^\d+−$/);
        expect(newNumber).toMatch(/^\d+\+$/);
        expect(oldText).toBe('<Title description="Eins &amp; &lt;Zwei&gt;" languagecode="1033" />');
        expect(newText).toBe('<Title description="Uno &amp; &lt;Zwei&gt;" languagecode="1033" />');
        await click(window, "Untereinander");
        expect(rowsOf(LABEL_PART).map(([, text]) => text)).toEqual([
            '<LocLabel Id="cmdkit.lab.R1.Label">',
            "<Titles>",
            oldText,
            newText,
            "</Titles>",
            "</LocLabel>",
        ]);
        expect(region("Geprüft").getByText("Alle Verweise sind vorhanden")).toBeVisible();
    });

    it("names a new button that does nothing yet, and lets the user discard everything and take that back", async () => {
        const window = await openWindow(/^Formular/);
        expect(screen.getByRole("button", { name: "Veröffentlichen" })).toBeDisabled();
        await click(window, "Neuer Button");
        await window.user.keyboard("Freigeben{Enter}");
        await click(window, "Veröffentlichen 1");
        expect(region("Geprüft").getByText("„Freigeben“: Noch unvollständig: Aktion fehlt")).toBeVisible();
        await click(window, "Alles verwerfen");
        expect(screen.getByText(/^Es gibt nichts zu veröffentlichen/)).toBeVisible();
        expect(screen.getByRole("button", { name: "In Contoso veröffentlichen" })).toBeDisabled();
        await click(window, "Zurück zum Entwurf");
        await screen.findByRole("group", { name: "Leiste" });
        expect(bar()).not.toContain("Freigeben");
        await window.user.click(undo());
        expect(bar()).toContain("Freigeben");
    });

    it("says why nothing can be sent while the connection is not known, and asks again", async () => {
        const window = await openWindow(/^Formular/, undefined, () => Promise.reject(new Error("no connection")));
        await type(window.user, "Beschriftung", "Uno{Enter}");
        await click(window, "Veröffentlichen 1");
        expect(screen.getByRole("alert")).toHaveTextContent("Das Tool weiß nicht, mit welcher Umgebung es verbunden ist.");
        expect(screen.getByRole("button", { name: "Veröffentlichen" })).toBeDisabled();
        await click(window, "Nochmal versuchen");
        expect(await screen.findByRole("button", { name: "In Contoso veröffentlichen" })).toBeEnabled();
        expect(screen.queryByRole("alert")).toBeNull();
    });

    it("does not let a broken ribbon out, whoever broke it", async () => {
        const window = await renamed((world) => {
            const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R3.CustomAction")!;
            row.rdx = String(row.rdx).replace("cmdkit.lab.R3.Command", "cmdkit.lab.Gone");
        });
        await click(window, "Veröffentlichen 1");
        const problems = region("Geprüft");
        expect(problems.getByText(/Drei \(CustomAction\)/)).toHaveTextContent("Den Command „cmdkit.lab.Gone“ gibt es nicht.");
        expect(problems.queryByText("Alle Verweise sind vorhanden")).toBeNull();
        expect(screen.getByRole("button", { name: "In Contoso veröffentlichen" })).toBeDisabled();
    });
});

describe("after the publish", () => {
    it("says that everything has arrived, and offers the way back", async () => {
        const window = await renamed();
        await send(window);
        expect(await heading(/^Angekommen, nach .+ s$/)).toHaveFocus();
        expect(screen.getAllByRole("listitem").map((step) => step.textContent)).toHaveLength(6);
        for (const place of ["Umgebung", "Solution", "App"]) expect(screen.getByRole("region", { name: place })).toBeVisible();
        expect(region("App").getByText("Die Leiste enthält alle deine Änderungen.")).toBeVisible();
        expect(screen.queryByRole("button", { name: "Nochmal versuchen" })).toBeNull();

        await click(window, "Zurück zum Stand davor");
        expect(await heading("1 Änderung")).toBeVisible();
        expect(screen.getByRole("button", { name: /^Eins & <Zwei>/ })).toHaveTextContent("„Uno & <Zwei>“ ist jetzt „Eins & <Zwei>“");
        await vi.waitFor(() => expect(screen.getByRole("button", { name: "In Contoso veröffentlichen" })).toBeEnabled());
        await click(window, "In Contoso veröffentlichen");
        expect(await heading(/^Angekommen/)).toBeVisible();
        await click(window, "Weiterarbeiten");
        expect(await screen.findByRole("button", { name: "Veröffentlichen" })).toBeDisabled();
        await screen.findByRole("group", { name: "Leiste" });
        expect(bar()).toContain("Eins & <Zwei>");
    });

    it("never calls it a success when the app does not show it, and says what is missing where", async () => {
        const window = await renamed((world) => (world.appRefreshes = false));
        await send(window);
        expect(await heading("Veröffentlicht, aber in der App nicht bestätigt")).toBeVisible();
        expect(region("Umgebung").getByText("Der veröffentlichte Stand ist gleich deinem Entwurf.")).toBeVisible();
        expect(region("App").getByText("cmdkit.lab.R1.Label (LocLabel)")).toBeVisible();
        window.world.appRefreshes = true;
        await click(window, "Nochmal versuchen");
        expect(await heading(/^Angekommen/)).toBeVisible();
    });

    it("says what went wrong, and keeps the draft", async () => {
        const window = await renamed();
        const execute = vi.spyOn(window.fake.actions, "execute").mockRejectedValue(new Error("The import was refused."));
        await send(window);
        expect(await heading("Das Veröffentlichen hat nicht geklappt")).toBeVisible();
        expect(screen.getByRole("alert")).toHaveTextContent("The import was refused.");
        execute.mockRestore();
        await click(window, "Zurück zum Entwurf");
        expect(await screen.findByRole("button", { name: "Veröffentlichen 1" })).toBeEnabled();
    });

    it("lets the user go on working, and calls them back to the result", async () => {
        const window = await renamed();
        window.world.tables.solutions!.push({ solutionid: "helper", uniquename: "cmdkit_transport", ismanaged: false });
        const { actions } = window.fake;
        vi.spyOn(actions, "remove").mockRejectedValueOnce(new Error(BUSY));
        await click(window, "Einstellungen");
        await click(window, "Hilfs-Solution entfernen");
        expect(await screen.findByRole("button", { name: "Nochmal versuchen" })).toBeVisible();
        await click(window, "Fertig");
        const execute = actions.execute.bind(actions);
        let release = () => {};
        const held = new Promise<void>((resolve) => (release = resolve));
        vi.spyOn(actions, "execute").mockImplementation((name, parameters) => held.then(() => execute(name, parameters)));
        await send(window);
        expect(await heading("Wird in Contoso veröffentlicht")).toBeVisible();
        await click(window, "Weiterarbeiten");
        expect(await screen.findByRole("button", { name: "Wird veröffentlicht …" })).toBeVisible();
        await type(window.user, "Tooltip", "Neu{Enter}");
        // The publish needs its helper solution.
        await click(window, "Einstellungen");
        expect(await screen.findByRole("button", { name: "Hilfs-Solution entfernen" })).toBeDisabled();
        expect(screen.queryByRole("button", { name: "Nochmal versuchen" })).toBeNull();
        release();
        await click(window, "Ergebnis ansehen");
        expect(await heading(/^Angekommen/)).toBeVisible();
        await click(window, "Weiterarbeiten");
        expect(await screen.findByRole("button", { name: "Veröffentlichen 1" })).toBeEnabled();
    });

    it("says where to publish modern buttons when this ToolBox cannot send them all at once", async () => {
        const window = await openWindow(/^Formular/, () => {});
        window.fake.actions.transact = null;
        await window.user.click(within(screen.getByRole("region", { name: "Eigene Buttons" })).getByRole("button", { name: /^Modern M1/ }));
        await type(window.user, "Beschriftung", "Uno{Enter}");
        await send(window);
        expect(await screen.findByRole("alert")).toHaveTextContent(/Nichts wurde gesendet\. Veröffentliche in der Desktop-App der Power Platform ToolBox\./);
    });

    it("says so when Dataverse is busy with another solution", async () => {
        const window = await renamed();
        vi.spyOn(window.fake.actions, "execute").mockRejectedValue(new Error(BUSY));
        await send(window);
        expect(await screen.findByRole("alert")).toHaveTextContent(
            `Dataverse installiert oder entfernt gerade eine andere Solution und nimmt solange keine zweite an. Versuch es in einer Minute nochmal.${BUSY}`,
        );
        expect(screen.getByRole("button", { name: "Nochmal versuchen" })).toBeVisible();
    });
});

describe("when somebody else has published", () => {
    it("shows what they have changed, and puts the own changes on top", async () => {
        const window = await renamed();
        meddle(window, "cmdkit.lab.R3.Label", "Drei", "Tre");
        await send(window);
        expect(await heading("Nichts gesendet: Jemand anderes hat veröffentlicht")).toBeVisible();
        expect(rowsOf("LocLabel cmdkit.lab.R3.Label")[2]![3]).toContain('description="Tre"');
        await click(window, "Meine Änderungen daraufsetzen");
        await screen.findByRole("group", { name: "Leiste" });
        await vi.waitFor(() => expect(screen.getByRole("article", { name: "Tre" })).toBeVisible());
        expect(screen.getByRole("article", { name: "Uno & <Zwei>" })).toBeVisible();
        expect(screen.getByRole("button", { name: "Veröffentlichen 1" })).toBeEnabled();
    });

    it("offers to bring the old state back when a publish broke off and the user has taken the change back", async () => {
        const window = await renamed();
        const { actions } = window.fake;
        const execute = actions.execute.bind(actions);
        let arrive = () => Promise.resolve();
        const broken = vi.spyOn(actions, "execute").mockImplementation((name, parameters) => {
            if (name !== "PublishXml") return execute(name, parameters);
            arrive = () => execute(name, parameters).then(() => undefined);
            return Promise.reject(new Error("504"));
        });
        await send(window);
        await click(window, "Zurück zum Entwurf");
        broken.mockRestore();
        await arrive();
        await screen.findByRole("group", { name: "Leiste" });
        await window.user.click(undo());
        await click(window, "Veröffentlichen");
        expect(screen.getByText(/was er gesendet hat, kann aktiv sein/)).toBeVisible();
        expect(screen.queryByText(/^Es gibt nichts zu veröffentlichen/)).toBeNull();
        await click(window, "In Contoso veröffentlichen");
        expect(await heading(/^Angekommen/)).toBeVisible();
        expect(window.world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.Label")!.rdx).toContain("Eins");
        expect(screen.queryByRole("button", { name: "Zurück zum Stand davor" })).toBeNull();
        await click(window, "Weiterarbeiten");
        expect(await screen.findByRole("button", { name: "Veröffentlichen" })).toBeDisabled();
    });

    it.each([
        ["", "Veröffentlichen"],
        ["and changed once more", "Veröffentlichen 1"],
    ])("does not blame them for the own change that has arrived %s", async (again, left) => {
        const window = await renamed();
        const { actions } = window.fake;
        const execute = actions.execute.bind(actions);
        let release = () => {};
        const held = new Promise<void>((resolve) => (release = resolve));
        // They publish right after the own publish, before anybody has looked.
        let publishes = 0;
        vi.spyOn(actions, "execute").mockImplementation(async (name, parameters) => {
            await held;
            await execute(name, parameters);
            if (name === "PublishXml" && !publishes++) meddle(window, "cmdkit.lab.R3.Label", "Drei", "Tre");
        });
        await send(window);
        await click(window, "Weiterarbeiten");
        const label = again ? "Due" : "Uno & <Zwei>";
        if (again) await type(window.user, "Beschriftung", `${label}{Enter}`);
        release();
        await click(window, "Ergebnis ansehen");
        expect(await heading("Die Umgebung hat einen anderen Stand als dein Entwurf")).toBeVisible();
        await click(window, "Zurück zum Entwurf");
        await click(window, "Veröffentlichen 1");
        await click(window, "In Contoso veröffentlichen");
        expect(await heading("Nichts gesendet: Jemand anderes hat veröffentlicht")).toBeVisible();
        expect(screen.getAllByRole("table")).toHaveLength(1);
        expect(rowsOf("LocLabel cmdkit.lab.R3.Label")[2]![3]).toContain('description="Tre"');
        expect(screen.getByText("Von deinen eigenen Änderungen ist schon aktiv: Uno & <Zwei>.")).toBeVisible();
        expect(screen.queryByText(/^Ihr habt denselben Teil geändert/)).toBeNull();
        await click(window, "Meine Änderungen daraufsetzen");
        expect(await screen.findByRole("article", { name: "Tre" })).toBeVisible();
        expect(screen.getByRole("article", { name: label })).toBeVisible();
        expect(screen.getByRole("button", { name: left })).toBeVisible();
    });

    it("says so when what was changed meanwhile does not fit on top", async () => {
        const window = await renamed();
        meddle(window, "cmdkit.lab.R3.Label", "Drei", "Tre");
        const release = window.hold("solutioncomponents");
        await send(window);
        await click(window, "Weiterarbeiten");
        await window.user.click(within(await screen.findByRole("article", { name: "Drei" })).getByRole("button", { name: /^Drei/ }));
        await type(window.user, "Beschriftung", "Three{Enter}");
        release();
        await click(window, "Ergebnis ansehen");
        await click(window, "Meine Änderungen daraufsetzen");
        expect(await screen.findByText(/^Ihr habt denselben Teil geändert/)).toBeVisible();
        await click(window, "Zurück zum Entwurf");
        expect(await screen.findByRole("article", { name: "Three" })).toBeVisible();
    });

    it("only offers to discard the own changes when both have changed the same", async () => {
        const window = await renamed();
        meddle(window, "cmdkit.lab.R1.Label", "Eins", "One");
        await send(window);
        expect(await screen.findByText(/^Ihr habt denselben Teil geändert/)).toBeVisible();
        expect(screen.queryByRole("button", { name: "Meine Änderungen daraufsetzen" })).toBeNull();
        await click(window, "Meine Änderungen verwerfen");
        expect(await screen.findByRole("article", { name: "One & <Zwei>" })).toBeVisible();
        expect(screen.getByRole("button", { name: "Veröffentlichen" })).toBeDisabled();
    });
});
