/** Deleting what is selected, with the button above the chains or the key. */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { bar, board, details, field, openWindow, type, undo } from "../support/openWindow";

const card = (label: string) => within(screen.getByRole("article", { name: label })).getAllByRole("button")[0]!;
/** The button above the chains, which says what it takes away. */
const remover = () => screen.getByRole("button", { name: "Rückgängig" }).nextElementSibling as HTMLElement;
const selected = () => within(details().getByRole("heading").parentElement!).getByRole("heading").textContent;

describe("deleting what is selected", () => {
    it("deletes a button with the key, goes on with the one behind it, and undoes it", async () => {
        const { user } = await openWindow(/^Formular/);
        const before = board();
        await user.click(card("Zwei"));
        await user.keyboard("{Delete}");
        const rest = before.filter((label) => label !== "Zwei");
        expect(board()).toEqual(rest);
        expect(bar()).not.toContain("Zwei");
        expect(selected()).toBe(before[before.indexOf("Zwei") + 1]);
        await user.click(undo());
        expect(board()).toEqual(before);
    });

    it("deletes the last button and goes on with the one before it, and the open one before the user has clicked anywhere", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        const before = board();
        await user.click(card(before.at(-1)!));
        await user.keyboard("{Delete}");
        expect(selected()).toBe(before.at(-2));
        (document.activeElement as HTMLElement).blur();
        await user.keyboard("{Delete}");
        expect(board()).toEqual(before.slice(0, -2));
    });

    it("deletes with the button beside undo, but a double click only takes one", async () => {
        const { user } = await openWindow(/^Formular/);
        const before = board();
        expect(remover()).toHaveAccessibleName("Button löschen");
        await user.dblClick(remover());
        expect(board()).toEqual(before.slice(1));
    });

    it("keeps the button while the user writes, holds the key down or presses another one with it", async () => {
        const { user } = await openWindow(/^Formular/);
        const before = board();
        await type(user, "Beschriftung", "Genehmigen{Home}{Delete}");
        expect(field("Beschriftung")).toHaveValue("enehmigen");
        await user.click(card("Zwei"));
        await user.keyboard("{Control>}{Delete}{/Control}");
        expect(board()).toHaveLength(before.length);
        await user.keyboard("{Delete>3/}");
        expect(board()).toHaveLength(before.length - 1);
        await user.click(screen.getByRole("button", { name: "Einstellungen" }));
        await user.keyboard("{Delete}");
        await user.click(screen.getByRole("button", { name: "Einstellungen" }));
        expect(board()).toHaveLength(before.length - 1);
    });

    it("takes only the condition or the action away when that is what is selected", async () => {
        const { user } = await openWindow(/^Formular/);
        const chain = within(screen.getByRole("article", { name: "Eins & <Zwei>" }));
        const before = board();
        const conditions = () => chain.getByRole("group", { name: "Erscheint, wenn" }).querySelectorAll("[aria-pressed]").length;
        const count = conditions();
        await user.click(chain.getByRole("button", { name: /^canRun/ }));
        expect(remover()).toHaveAccessibleName("Bedingung entfernen");
        await user.keyboard("{Delete}");
        expect(conditions()).toBe(count - 1);
        await user.click(chain.getByRole("button", { name: /^hello/ }));
        expect(remover()).toHaveAccessibleName("Aktion entfernen");
        await user.keyboard("{Delete}");
        expect(chain.queryByRole("button", { name: /^hello/ })).toBeNull();
        expect(board()).toEqual(before);
        // There is none left, and the button has to stay.
        await user.keyboard("{Delete}");
        expect(board()).toEqual(before);
    });

    it("marks the button again when an undo takes the selected condition away", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(card("Zwei"));
        await user.click(within(screen.getByRole("article", { name: "Zwei" })).getByRole("button", { name: /^Bedingung hinzufügen/ }));
        // Whoever looks for something new does not want to lose the button.
        const before = board();
        (document.activeElement as HTMLElement).blur();
        await user.keyboard("{Delete}");
        expect(board()).toEqual(before);
        await user.click(details().getAllByRole("button", { name: /^Datensatz ist neu/ })[0]!);
        await user.click(within(screen.getByRole("article", { name: "Zwei" })).getByRole("button", { name: /^Datensatz ist neu/ }));
        await user.click(undo());
        expect(card("Zwei")).toHaveAttribute("aria-pressed", "true");
    });

    it("keeps the selected button while the keyboard is on another one or on something in the details", async () => {
        const { user } = await openWindow(/^Formular/);
        const before = board();
        card("Zwei").focus();
        await user.keyboard("{Delete}");
        await user.click(within(screen.getByRole("article", { name: "Eins & <Zwei>" })).getByRole("button", { name: /^hello/ }));
        details().getAllByRole("button").at(-1)!.focus();
        await user.keyboard("{Delete}");
        expect(board()).toEqual(before);
        expect(within(screen.getByRole("article", { name: "Eins & <Zwei>" })).getByRole("button", { name: /^hello/ })).toBeVisible();
    });

    it("takes one button for each press of the enter key", async () => {
        const { user } = await openWindow(/^Formular/);
        const count = board().length;
        remover().focus();
        await user.keyboard("{Enter>4/}");
        expect(board()).toHaveLength(count - 1);
    });

    it("hides a button of Microsoft instead, which nobody can delete", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(within(screen.getByRole("group", { name: "Leiste" })).getByRole("button", { name: "Save" }));
        expect(remover()).toHaveAccessibleName("Für alle ausblenden");
        await user.keyboard("{Delete}");
        expect(bar()).not.toContain("Save");
        expect(remover()).toHaveAttribute("aria-disabled", "true");
        // It stays hidden.
        await user.keyboard("{Delete}");
        expect(bar()).not.toContain("Save");
    });

    it("goes on outside of a menu that is deleted with its entries", async () => {
        const { user } = await openWindow(/^Formular/);
        const before = board();
        await user.click(card("Modern D1"));
        expect(remover()).toHaveAccessibleName("Menü mit Einträgen löschen");
        await user.keyboard("{Delete}");
        const gone = ["Modern D1", "Modern K1", "Modern K2"];
        const rest = before.filter((label) => !gone.includes(label!));
        expect(board()).toEqual(rest);
        expect(selected()).toBe(before.slice(before.indexOf("Modern D1")).find((label) => !gone.includes(label!)));
    });
});
