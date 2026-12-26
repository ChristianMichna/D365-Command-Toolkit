import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { bar, details, openWindow, undo } from "../support/openWindow";

const others = () => within(screen.getByRole("region", { name: "Andere Buttons" }));
const own = () => within(screen.getByRole("region", { name: "Eigene Buttons" }));
const press = (name: string | RegExp) => details().getByRole("button", { name });
const publish = () => screen.getByRole("button", { name: /^Veröffentlichen/ });

/** The window with "Deactivate" of the form, one place further left. */
async function openMoved() {
    const { user } = await openWindow(/^Formular/);
    const before = bar();
    await user.click(others().getByRole("button", { name: "Deactivate" }));
    expect(details().getByText(/^Bearbeitest oder verschiebst du diesen Button, entsteht deine eigene Version/)).toBeVisible();
    await user.click(press("Nach links"));
    return { user, before };
}

describe("a button of Microsoft", () => {
    it("moves with the arrows and stands among the own ones from then on", async () => {
        const { user, before } = await openMoved();
        expect(bar().indexOf("Deactivate")).toBe(before.indexOf("Deactivate") - 1);
        expect(press("Nach links")).toHaveFocus();
        expect(own().getByRole("button", { name: /^Deactivate/ })).toHaveAttribute("aria-pressed", "true");
        expect(others().queryByRole("button", { name: "Deactivate" })).toBeNull();
        expect(details().getByText(/^Deine eigene Version eines Buttons von Microsoft/)).toBeVisible();
        expect(details().getByRole("textbox", { name: "Beschriftung" })).toHaveValue("Deactivate");
        // What stands behind it is no change of its own for the user.
        expect(screen.queryByText("1 nicht als Kette gezeigt")).toBeNull();
        await user.click(undo());
        expect(bar()).toEqual(before);
    });

    it("goes back to the original", async () => {
        const { user, before } = await openMoved();
        await user.click(press("Zurück zum Original"));
        expect(bar()).toEqual(before);
        expect(publish()).toBeDisabled();
        expect(others().getByRole("button", { name: "Deactivate" })).toHaveAttribute("aria-pressed", "true");
    });

    it("is hidden for everybody instead of deleted, also with the Del key", async () => {
        const { user } = await openMoved();
        expect(details().queryByRole("button", { name: "Button löschen" })).toBeNull();
        await user.click(press("Für alle ausblenden"));
        expect(bar()).not.toContain("Deactivate");
        expect(others().getByRole("button", { name: /^Deactivate\s*aus$/ })).toHaveAttribute("aria-pressed", "true");
        await user.click(undo());
        await user.click(own().getByRole("button", { name: /^Deactivate/ }));
        await user.keyboard("{Delete}");
        expect(bar()).not.toContain("Deactivate");
        await user.click(press("Wieder einblenden"));
        expect(publish()).toBeDisabled();
    });

    it("takes its entries along, which can only be hidden and then wait for the original", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await user.click(others().getAllByRole("button", { name: /^Export to Excel\s*Menü/ })[0]!);
        await user.click(press("Nach links"));
        await user.click(own().getByRole("button", { name: /^Static Worksheet\s*Microsoft$/ }));
        expect(details().queryByRole("button", { name: /löschen$/ })).toBeNull();
        expect(details().queryByRole("button", { name: "Zurück zum Original" })).toBeNull();
        await user.click(press("Für alle ausblenden"));
        // The user goes on at the menu.
        expect(details().getByRole("heading", { name: "Export to Excel" })).toBeVisible();
        expect(own().queryByRole("button", { name: /^Static Worksheet\s*Microsoft$/ })).toBeNull();
        await user.click(screen.getByRole("button", { name: /wieder einblenden$/ }));
        expect(own().getByRole("button", { name: /^Static Worksheet\s*Microsoft$/ })).toBeVisible();
    });

    it("keeps its text in every language until the user writes another one", async () => {
        const { user } = await openMoved();
        const label = details().getByRole("textbox", { name: "Beschriftung" });
        await user.type(label, "x");
        await user.type(label, "{Backspace}");
        await user.tab();
        await user.click(press("Zurück zum Original"));
        expect(publish()).toBeDisabled();
        await user.click(press("Nach links"));
        const again = details().getByRole("textbox", { name: "Beschriftung" });
        await user.clear(again);
        await user.type(again, "Stilllegen");
        await user.tab();
        expect(bar()).toContain("Stilllegen");
    });
});
