/** Editing buttons of Microsoft in the window. */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { bar, details, openWindow, undo } from "../support/openWindow";

const others = () => within(screen.getByRole("region", { name: "Andere Buttons" }));
const own = () => within(screen.getByRole("region", { name: "Eigene Buttons" }));
const press = (name: string | RegExp) => details().getByRole("button", { name });
const label = () => details().getByRole("textbox", { name: "Beschriftung" });

async function openDeactivate() {
    const { user } = await openWindow(/^Formular/);
    await user.click(others().getByRole("button", { name: "Deactivate" }));
    return user;
}

describe("a button of Microsoft", () => {
    it("tells what it does, and becomes an own version the user names at once", async () => {
        const user = await openDeactivate();
        expect(details().getByText("XrmCore.Commands.Deactivate.deactivatePrimaryRecord")).toBeVisible();
        expect(details().getByText(/Änderungen, die Microsoft später an ihm macht, kommen dann nicht mehr an/)).toBeVisible();
        const before = bar();
        await user.click(press("Bearbeiten"));
        expect(label()).toHaveFocus();
        expect(bar()).toEqual(before);
        expect(own().getByRole("button", { name: /^Deactivate\s*Microsoft/ })).toHaveAttribute("aria-pressed", "true");
        await user.clear(label());
        await user.type(label(), "Stilllegen{Enter}");
        expect(bar()).toEqual(before.map((name) => (name === "Deactivate" ? "Stilllegen" : name)));
        await user.click(press("Zurück zum Original"));
        expect(bar()).toEqual(before);
        expect(press("Bearbeiten")).toBeVisible();
    });

    it("loses a condition and calls something else, and says so before the publish", async () => {
        const user = await openDeactivate();
        await user.click(press("Bearbeiten"));
        const card = () => within(screen.getByRole("article", { name: "Deactivate" }));
        const count = () => card().getAllByRole("button", { name: /erfüllt|angenommen/i }).length;
        const before = count();
        await user.click(card().getAllByRole("button", { name: /erfüllt|angenommen/i })[0]!);
        await user.click(press("Bedingung entfernen"));
        expect(count()).toBe(before - 1);
        await user.click(card().getByRole("button", { name: /deactivatePrimaryRecord/ }));
        await user.click(screen.getByRole("button", { name: "Aktion entfernen" }));
        await user.click(press("Fertig"));
        expect(card().getByText("Was soll passieren?")).toBeVisible();
        await user.click(undo());
        expect(card().getByText("deactivatePrimaryRecord")).toBeVisible();
        await user.click(screen.getByRole("button", { name: /^Veröffentlichen/ }));
        expect(await screen.findByText("Eigene Version statt des Originals von Microsoft")).toBeVisible();
        expect(screen.getByText("Eigene Bedingungen und eigener Klick")).toBeVisible();
    });
});

it("offers to take away what the command asks for, but not what Dataverse adds to every command", async () => {
    const user = await openDeactivate();
    await user.click(press("Bearbeiten"));
    const card = () => within(screen.getByRole("article", { name: "Deactivate" }));
    const removal = () => details().queryByRole("button", { name: "Bedingung entfernen" });
    await user.click(card().getByRole("button", { name: /HasStateCode/ }));
    expect(removal()).toBeVisible();
    await user.click(card().getByRole("button", { name: /Läuft im Browser/ }));
    expect(removal()).toBeNull();
});

describe("a menu of Microsoft", () => {
    it("gets another icon and keeps its entries", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await user.click(others().getAllByRole("button", { name: /^Export to Excel\s*Menü/ })[0]!);
        expect(details().queryByRole("button", { name: "Symbol ändern" })).toBeNull();
        await user.click(press("Bearbeiten"));
        expect(press("Symbol ändern")).toBeVisible();
        expect(own().getByRole("button", { name: /^Static Worksheet\s*Microsoft$/ })).toBeVisible();
    });
});
