import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { titlesRequest } from "../../src/core/ribbon/modernTexts";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { bar, board, choice, details, field, openWindow, type } from "../support/openWindow";

type User = Awaited<ReturnType<typeof openWindow>>["user"];

const own = () => within(screen.getByRole("region", { name: "Eigene Buttons" }));
const others = () => within(screen.getByRole("region", { name: "Andere Buttons" }));
const chain = (name: string) => within(screen.getByRole("article", { name }));
const click = async (user: User, scope: Pick<typeof screen, "findByRole">, name: string | RegExp) => user.click(await scope.findByRole("button", { name }));
const inMenu = (name: string) =>
    within(screen.getByRole("group", { name: `Menü „${name}“` }))
        .getAllByRole("button")
        .map(({ textContent }) => textContent);
const rowIn = ({ tables }: FakeWorld, key: string) => tables.appactions!.find(({ name }) => name === `cmdkit.mod.${key}`)!;

async function publishes(user: User) {
    await click(user, screen, /^Veröffentlichen/);
    await click(user, screen, "In Contoso veröffentlichen");
    expect(await screen.findByRole("heading", { level: 1, name: /^Angekommen/ })).toBeVisible();
}

describe("an own modern button", () => {
    it("stands among the own buttons, marked and with the only app that has it", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        expect(bar()).toContain("Modern A1");
        await click(user, own(), /^Modern A1\s*modern$/);
        expect(details().getByText("Ein moderner Button. Nur die App „Power Platform Environment Settings“ zeigt ihn.")).toBeVisible();
    });

    it("changes like any other one, and only takes one function", async () => {
        const { user, fake } = await openWindow(/^Formular/);
        await click(user, own(), /^Modern M1/);
        await type(user, "Beschriftung", "Freigeben{Enter}");
        expect(bar()).toContain("Freigeben");
        await click(user, chain("Freigeben"), "Bedingung hinzufügen");
        await click(user, within(details().getByRole("region", { name: "Neu" })), /^Formularstatus/);
        expect(chain("Freigeben").getByRole("button", { name: /^Datensatz ist gespeichert/ })).toBeVisible();
        await click(user, chain("Freigeben"), /^hello/);
        expect(details().getByText(/^Ein moderner Button ruft eine Funktion auf/)).toBeVisible();
        await click(user, details(), "cmdkit.canRun");
        expect(chain("Freigeben").getByRole("button", { name: /^canRun\s*cmdkit_/ })).toBeVisible();

        const execute = vi.spyOn(fake.actions, "execute");
        await publishes(user);
        // Nothing of it is part of the ribbon.
        expect(execute).not.toHaveBeenCalled();
    });

    it("has a menu that takes modern buttons and new entries, and no classic ones", async () => {
        const { user } = await openWindow(/^Formular/);
        await click(user, own(), /^Modern D1\s*Menü\s*modern$/);
        expect(inMenu("Modern D1")).toEqual(["Modern K1", "Modern K2"]);
        const below = within(screen.getByRole("group", { name: "Weitere Einträge für „Modern D1“" }));
        await click(user, below, "Vorhandener Button");
        const offered = within(screen.getByRole("group", { name: "Was kommt ins Menü?" }));
        expect(offered.queryByRole("button", { name: "Zwei" })).toBeNull();
        await click(user, offered, "Modern C2");
        await click(user, details(), "Neuer Eintrag");
        await user.keyboard("Ablehnen{Enter}");
        expect(inMenu("Modern D1")).toEqual(["Modern K1", "Modern K2", "Modern C2", "Ablehnen"]);
        await click(user, details(), "Nach oben");
        expect(inMenu("Modern D1")).toEqual(["Modern K1", "Modern K2", "Ablehnen", "Modern C2"]);
        await publishes(user);
    });

    it("can be deleted", async () => {
        const { user } = await openWindow(/^Formular/);
        await click(user, own(), /^Modern D1/);
        await click(user, details(), "Menü mit Einträgen löschen");
        for (const name of ["Modern D1", "Modern K1"]) expect(board()).not.toContain(name);
        await publishes(user);
    });

    it("says something else in each language, before and after it is published", async () => {
        const { user } = await openWindow(/^Formular/, (world) => void (world.languages = [1033, 1031]));
        await click(user, own(), /^Modern M1/);
        expect(await details().findByText("In dieser Umgebung gibt es auch: Deutsch.")).toBeVisible();
        await click(user, details(), "Sprachen einblenden");
        await user.click(choice("Sprache", "Deutsch"));
        expect(field("Beschriftung")).toHaveValue("Modern M1 drei");
        await type(user, "Beschriftung", "Genehmigen{Enter}");
        // The user of the demo reads the app in English.
        expect(bar()).toContain("Modern M1 drei");
        await click(user, screen, /^Veröffentlichen/);
        await click(user, screen, "In Contoso veröffentlichen");
        expect(await screen.findByRole("heading", { level: 1, name: "Veröffentlicht, in deiner Sprache auch in der App gesehen" })).toBeVisible();
        expect(screen.getByText(/^Die Leiste zeigt deine Änderungen in deiner Sprache/)).toBeVisible();
        await click(user, screen, "Weiterarbeiten");
        await click(user, own(), /^Modern M1/);
        await user.click(choice("Sprache", "Deutsch"));
        expect(field("Beschriftung")).toHaveValue("Genehmigen");
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Beschriftung")).toHaveValue("Modern M1 drei");
    });

    it("changes only for the language of a user who has another one than the environment", async () => {
        const { user, world } = await openWindow(/^Formular/, (each) => Object.assign(each, { languages: [1033, 1031], userLanguage: 1031 }));
        await click(user, own(), /^Modern M1/);
        expect(await details().findByText(/^Das ändert den Text in deiner Sprache, die anderen behalten ihren/)).toBeVisible();
        await type(user, "Beschriftung", "Freigeben{Enter}");
        expect(bar()).toContain("Freigeben");
        // Now there are two texts, and the one of the user stays open.
        expect(choice("Sprache", "Deutsch")).toHaveAttribute("aria-pressed", "true");
        expect(field("Beschriftung")).toHaveValue("Freigeben");
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Beschriftung")).toHaveValue("Modern M1 drei");
        await publishes(user);
        expect(rowIn(world, "M1").buttonlabeltext).toBe("Freigeben");

        await click(user, screen, "Weiterarbeiten");
        await click(user, own(), /^Freigeben/);
        expect(field("Beschriftung")).toHaveValue("Freigeben");
        await type(user, "Beschriftung", "Genehmigen{Enter}");
        await publishes(user);
        await click(user, screen, "Weiterarbeiten");
        await click(user, own(), /^Genehmigen/);
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Beschriftung")).toHaveValue("Modern M1 drei");
    });

    it("changes only for the language of the user while the bar is missing", async () => {
        const { user, world, hold, openAgain } = await openWindow(/^Formular/, (each) => Object.assign(each, { languages: [1033, 1031], userLanguage: 1031 }));
        const release = hold("GetClientMetadata");
        await openAgain();
        await click(user, own(), /^Modern M1/);
        expect(await details().findByText(/^Das ändert den Text in deiner Sprache, die anderen behalten ihren/)).toBeVisible();
        await type(user, "Beschriftung", "Freigeb");
        release();
        await screen.findByRole("group", { name: "Leiste" });
        await user.type(field("Beschriftung"), "en{Enter}");
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Beschriftung")).toHaveValue("Modern M1 drei");
        await publishes(user);
        expect(rowIn(world, "M1").buttonlabeltext).toBe("Freigeben");
    });

    it.each([
        [1033, "Approve", "Englisch", "Export all", "Deutsch", "Export"],
        [1033, "Export", "Deutsch", "Export jetzt", "Englisch", "Export"],
        [1031, "Approve", "Englisch", "Export all", "Deutsch", "Export"],
    ])("keeps the text of the other language while somebody (%i) types past it", async (userLanguage, inEnglish, language, typed, other, kept) => {
        const { user, world, openAgain } = await openWindow(/^Formular/, (each) => Object.assign(each, { languages: [1033, 1031], userLanguage }));
        const titles: Array<[string, string]> = [
            ["1033", inEnglish],
            ["1031", inEnglish === "Export" ? "Export alle" : "Export"],
        ];
        await createFakeDataverseActions(world).transact!([titlesRequest(String(rowIn(world, "M1").appactionid), "buttonlabeltext", titles)]);
        await openAgain();
        await click(user, own(), userLanguage === 1033 ? new RegExp(`^${inEnglish}`) : /^Export/);
        await user.click(await details().findByRole("button", { name: language }));
        // Without clearing it first, the way somebody corrects a word.
        const old = (field("Beschriftung") as HTMLInputElement).value;
        await user.type(field("Beschriftung"), `${"{Backspace}".repeat(old.length)}${typed}{Enter}`);
        expect(field("Beschriftung")).toHaveValue(typed);
        await user.click(choice("Sprache", other));
        expect(field("Beschriftung")).toHaveValue(kept);
    });

    it("keeps its texts until the tool knows whose language they are in", async () => {
        const { user, hold, openAgain } = await openWindow(/^Formular/, (each) => Object.assign(each, { languages: [1033, 1031], userLanguage: 1031 }));
        const release = hold("usersettingscollection");
        await openAgain();
        await click(user, own(), /^Modern M1/);
        expect(details().queryByRole("textbox", { name: "Beschriftung" })).toBeNull();
        release();
        expect(await details().findByRole("textbox", { name: "Beschriftung" })).toHaveValue("Modern M1 drei");
    });

    it("tells who else gets a text that is the same in every language", async () => {
        const { user } = await openWindow(/^Formular/, (world) => void (world.languages = [1033, 1031]));
        await click(user, own(), /^Modern M1/);
        expect(await details().findByText("Steht in allen Sprachen, auch nach einer Änderung.")).toBeVisible();
    });

    it("shows what a function gets that the tool cannot read, until the user replaces it", async () => {
        const text = '[{"type":99,"value":null}]';
        const { user, world } = await openWindow(/^Formular/, (each) => void (rowIn(each, "M1").onclickeventjavascriptparameters = text));
        await click(user, own(), /^Modern M1/);
        await click(user, chain("Modern M1 drei"), /^hello/);
        expect(details().getByText(text)).toBeVisible();
        await click(user, details(), "cmdkit.canRun");
        expect(details().getByText(text)).toBeVisible();
        await click(user, details(), "Wert hinzufügen");
        await click(user, details(), /^Das Formular/);
        expect(details().queryByText(text)).toBeNull();
        await publishes(user);
        expect(rowIn(world, "M1").onclickeventjavascriptparameters).toBe('[{"type":5,"value":null}]');
    });

    it("that somebody has switched off says so, and can be switched on", async () => {
        const { user } = await openWindow(/^Formular/, (world) => void (rowIn(world, "M1").hidden = true));
        expect(bar()).not.toContain("Modern M1 drei");
        await click(user, own(), /^Modern M1 drei\s*ausgeschaltet/);
        await click(user, details(), "Einschalten");
        expect(bar()).toContain("Modern M1 drei");
        await publishes(user);
    });

    it("that runs a formula shows it, and can call a function instead", async () => {
        const { user } = await openWindow(/^Formular/, (world) =>
            Object.assign(rowIn(world, "M1"), {
                onclickeventtype: 1,
                onclickeventformulafunctionname: "onSelect",
                visibilitytype: 1,
                visibilityformulafunctionname: "visible",
            }),
        );
        await click(user, own(), /^Modern M1/);
        expect(chain("Modern M1 drei").getByRole("button", { name: /^Seine Power-Fx-Formel sagt ja/ })).toBeVisible();
        // Nothing can stand beside a formula.
        expect(chain("Modern M1 drei").queryByRole("button", { name: "Bedingung hinzufügen" })).toBeNull();
        await click(user, chain("Modern M1 drei"), /^Power-Fx-Formel/);
        await click(user, details(), "cmdkit_/lab.js");
        await click(user, details(), "cmdkit.hello");
        await click(user, chain("Modern M1 drei"), /^Seine Power-Fx-Formel sagt ja/);
        await click(user, details(), /entfernen/);
        expect(chain("Modern M1 drei").getByText("Immer zu sehen")).toBeVisible();
        await publishes(user);
    });
});

it("a modern button of an installed solution is explained, but does not change", async () => {
    const { user } = await openWindow(/^Formular/, (world) => {
        for (const key of ["D1", "G1", "K1", "K2"]) rowIn(world, key).ismanaged = true;
    });
    await click(user, others(), /^Modern D1\s*Menü\s*modern$/);
    expect(details().getByText("Ein moderner Button. Jede App zeigt ihn.")).toBeVisible();
    expect(details().getByText("Er gehört zu einer installierten Solution oder zu allen Tabellen und lässt sich hier nicht ändern.")).toBeVisible();
    expect(details().queryByRole("button", { name: "Für alle ausblenden" })).toBeNull();
    expect(inMenu("Modern D1")).toEqual(["Modern K1", "Modern K2"]);
});

it("lets a classic button pass a group only modern commands can stand in, as long as there is one of the ribbon behind", async () => {
    const { user } = await openWindow(/^Formular/);
    await user.click(screen.getByRole("button", { name: "Neuer Datensatz" }));
    await click(user, own(), "FF");
    const move = async (name: string) => {
        await user.click(details().getByRole("button", { name }));
        return bar().slice(-4);
    };
    const before = ["FF", "Modern X1", "Flow", "Modern X2"];
    expect(bar().slice(-4)).toEqual(before);
    expect(await move("Nach rechts")).toEqual(["Modern X1", "FF", "Flow", "Modern X2"]);
    expect(await move("Nach rechts")).toEqual(["Modern X1", "Flow", "FF", "Modern X2"]);
    expect(details().getByRole("button", { name: "Nach rechts" })).toHaveAttribute("aria-disabled", "true");
    expect(await move("Nach links")).toEqual(["Modern X1", "FF", "Flow", "Modern X2"]);
    expect(await move("Nach links")).toEqual(before);
});
