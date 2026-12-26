import { screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { bar, details, openWindow } from "../support/openWindow";

const others = () => within(screen.getByRole("region", { name: "Andere Buttons" }));

it("shows modern commands in the list and the preview, marked and with the only app that has them", async () => {
    const { user } = await openWindow(/^Hauptansicht/);
    expect(bar()).toContain("Modern A1");
    await user.click(others().getByRole("button", { name: /^Modern A1\s*modern$/ }));
    expect(details().getByText("Moderner Befehl")).toBeVisible();
    expect(details().getByText("Nur die App „Power Platform Environment Settings“ zeigt ihn.")).toBeVisible();
    expect(details().queryByRole("button", { name: "Für alle ausblenden" })).toBeNull();
});

it("opens the menu of a modern command, which takes no entries of the ribbon", async () => {
    const { user } = await openWindow(/^Formular/);
    await user.click(others().getByRole("button", { name: /^Modern D1\s*Menü\s*modern$/ }));
    expect(details().getByText("Jede App zeigt ihn.")).toBeVisible();
    expect(details().queryByRole("button", { name: "Neuer Eintrag" })).toBeNull();
    const inMenu = within(screen.getByRole("group", { name: "Einträge der App" })).getAllByRole("button");
    expect(inMenu.map(({ textContent }) => textContent)).toEqual(["Modern K1", "Modern K2"]);
    expect(screen.queryByRole("button", { name: "Eintrag" })).toBeNull();
    const entries = within(screen.getByRole("group", { name: "Menü „Modern D1“" })).getAllByRole("button");
    expect(entries.map(({ textContent }) => textContent)).toEqual(["Modern K1", "Modern K2"]);
});

it("lets an own button pass a group only modern commands can stand in, as long as there is one of the ribbon behind", async () => {
    const { user } = await openWindow(/^Formular/);
    await user.click(screen.getByRole("button", { name: "Neuer Datensatz" }));
    await user.click(within(screen.getByRole("region", { name: "Eigene Buttons" })).getByRole("button", { name: "FF" }));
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
