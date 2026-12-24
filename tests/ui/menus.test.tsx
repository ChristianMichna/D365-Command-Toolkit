import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { menu, withParts } from "../support/drafts";
import { bar, board, details, field, openWindow, undo } from "../support/openWindow";
import { publish } from "../support/publishing";

const list = () => within(screen.getByRole("region", { name: "Eigene Buttons" }));
const chain = (name: string) => within(screen.getByRole("article", { name }));
const takeIn = () => within(screen.getByRole("group", { name: "Was kommt ins Menü?" }));
const opened = (name: string) =>
    within(screen.getByRole("group", { name: `Menü „${name}“` }))
        .getAllByRole("button")
        .map((entry) => entry.textContent);
const click = async (user: Awaited<ReturnType<typeof openWindow>>["user"], scope: Pick<typeof screen, "findByRole">, name: string | RegExp) =>
    user.click(await scope.findByRole("button", { name }));

async function withMenu() {
    const window = await openWindow(/^Formular/);
    await click(window.user, list(), "Neues Menü");
    await window.user.keyboard("Dokumente{Enter}");
    return window;
}

describe("a new menu", () => {
    it("takes in buttons of the bar and gets new entries", async () => {
        const { user } = await withMenu();
        expect(screen.getByText("Noch leer: Eintrag fehlt")).toBeVisible();
        expect(chain("Dokumente").getByText("noch ohne Einträge")).toBeVisible();
        // The app shows no menu without entries.
        expect(bar()).not.toContain("Dokumente");
        expect(screen.getByRole("button", { name: "Dokumente es hat noch keine Einträge" })).toBeVisible();
        expect(takeIn().queryByRole("button", { name: "Dokumente" })).toBeNull();

        await click(user, takeIn(), "Zwei");
        expect(bar()).toContain("Dokumente");
        expect(bar()).not.toContain("Zwei");
        expect(opened("Dokumente")).toEqual(["Zwei"]);
        await click(user, screen, "Eintrag");
        await user.keyboard("Vertrag{Enter}");
        expect(opened("Dokumente")).toEqual(["Zwei", "Vertrag"]);
        const at = board().indexOf("Dokumente");
        expect(board().slice(at, at + 3)).toEqual(["Dokumente", "Zwei", "Vertrag"]);
        expect(details().getByText("Eintrag im Menü „Dokumente“")).toBeVisible();
        expect(chain("Dokumente").getByText("2 Einträge")).toBeVisible();

        await click(user, chain("Vertrag"), /Funktion wählen/);
        await click(user, details(), "cmdkit_/lab.js");
        await click(user, details(), "cmdkit.hello");
        expect(chain("Vertrag").getByRole("button", { name: /^hello/ })).toBeVisible();
    });

    it("lets its entries change places, go back into the bar and be deleted", async () => {
        const { user } = await withMenu();
        await click(user, takeIn(), "Zwei");
        await click(user, screen, "Vorhandener Button");
        await click(user, takeIn(), "Drei");
        await click(user, list(), /^Drei/);
        expect(details().getByText("2 von 2")).toBeVisible();
        await click(user, details(), "Nach oben");
        expect(opened("Dokumente")).toEqual(["Drei", "Zwei"]);
        await click(user, details(), "Als Button in die Leiste");
        expect(bar().slice(bar().indexOf("Dokumente"))[1]).toBe("Drei");
        expect(field("Beschriftung")).toHaveValue("Drei");
        await click(user, list(), /^Zwei/);
        await click(user, details(), "Eintrag löschen");
        expect(board()).not.toContain("Zwei");
        await user.click(undo());
        await click(user, list(), /^Dokumente/);
        await click(user, details(), "Menü mit Einträgen löschen");
        expect(board()).not.toContain("Zwei");
        expect(board()).toContain("Drei");
    });
});

describe("the board", () => {
    it("lets the user add to a new menu before the bar is there, and keeps the focus", async () => {
        const { user, hold } = await openWindow(/^Formular/);
        hold("GetClientMetadata");
        await click(user, screen, /^Hauptansicht/);
        await click(user, list(), "Neues Menü");
        await user.keyboard("Dokumente{Enter}");
        expect(screen.getByText("Noch leer: Eintrag fehlt")).toBeVisible();
        await click(user, takeIn(), "V1");
        expect(document.activeElement).not.toBe(document.body);
        const fromMenu = () => board().slice(board().indexOf("Dokumente"));
        expect(fromMenu()).toEqual(["Dokumente", "V1"]);
        await click(user, screen, "Vorhandener Button");
        expect(document.activeElement).not.toBe(document.body);
        await click(user, takeIn(), "V2");
        expect(fromMenu()).toEqual(["Dokumente", "V1", "V2"]);
    });

    it("moves entries across the sections of a menu", async () => {
        const second = '<MenuSection Id="own.Second"><Controls Id="own.Second.Controls">$1</Controls></MenuSection>';
        const { world } = await publish((ribbon) =>
            withParts(
                ribbon,
                menu("own.Flyout", "A", "B", "C").replace(/(<Button Id="own.Flyout.B".*)<\/Controls><\/MenuSection>/, `</Controls></MenuSection>${second}`),
            ),
        );
        const { user } = await openWindow(/^Formular/, (demo) => Object.assign(demo, world));
        await click(user, list(), "B");
        expect(details().getByText("2 von 3")).toBeVisible();
        await click(user, details(), "Nach oben");
        expect(details().getByText("1 von 3")).toBeVisible();
        const at = board().indexOf("Menu");
        expect(board().slice(at, at + 4)).toEqual(["Menu", "B", "A", "C"]);
    });

    it("offers no control for a menu that cannot be in one", async () => {
        const { user } = await openWindow(/^Formular/, (world) => {
            const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.F2.CustomAction")!;
            row.rdx = String(row.rdx).replace("<Button", "<SplitButton");
        });
        await click(user, list(), "Neues Menü");
        expect(takeIn().getByRole("button", { name: /F1$/ })).toBeVisible();
        expect(takeIn().queryByRole("button", { name: /F2$/ })).toBeNull();
    });

    it("goes back to the first button when a new menu is undone", async () => {
        const { user } = await withMenu();
        // Its name was a change of its own.
        await user.click(undo());
        await user.click(undo());
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
    });
});

describe("a menu of Microsoft", () => {
    it("opens in the preview, and takes an own entry", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await click(user, within(screen.getByRole("group", { name: "Leiste" })), "Export to Excel");
        const before = opened("Export to Excel");
        expect(before.length).toBeGreaterThan(1);
        await click(user, details(), "Neuer Eintrag");
        await user.keyboard("Buchhaltung{Enter}");
        expect(opened("Export to Excel")).toEqual([...before, "Buchhaltung"]);
        expect(board().slice(board().indexOf("Export to Excel"))[1]).toBe("Buchhaltung");
        // The arrows also go past the entries of Microsoft.
        await click(user, details(), "Nach oben");
        expect(opened("Export to Excel").at(-1)).toBe(before.at(-1));
    });

    it("stays closed while the app does not show it", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await click(user, within(screen.getByRole("group", { name: "Leiste" })), "Export to Excel");
        await click(user, screen, "1 Zeile");
        expect(screen.queryByRole("group", { name: "Menü „Export to Excel“" })).toBeNull();
    });
});

describe("a new button", () => {
    it("goes into the bar behind the menu when the user is at an entry", async () => {
        const { user } = await withMenu();
        await click(user, takeIn(), "Zwei");
        await click(user, list(), /^Zwei/);
        await click(user, list(), "Neuer Button");
        await user.keyboard("Freigeben{Enter}");
        expect(bar().slice(bar().indexOf("Dokumente"))[1]).toBe("Freigeben");
    });
});
