import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { openWindow, type } from "../support/openWindow";

const column = (name: string) => within(screen.getByRole("region", { name }));
const button = (name: string | RegExp) => screen.getByRole("button", { name });

describe("a table the solution does not have", () => {
    it("can be added on the way to its buttons", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(button(/^Tabelle wechseln|^Command Lab/));
        await user.click(button("Weitere Tabelle aufnehmen"));
        const search = await screen.findByRole("searchbox", { name: "In allen Tabellen suchen" });
        expect(search).toHaveFocus();
        expect(button("In die Solution aufnehmen")).toBeDisabled();
        expect(button(/^Formular/)).toBeDisabled();
        await user.type(search, "acc");
        await user.click(await column("Tabelle aufnehmen").findByRole("button", { name: /^Account/ }));
        await user.click(button("In die Solution aufnehmen"));

        // Back at the tables of the solution, with the new one picked.
        expect(await screen.findByRole("region", { name: "Tabelle" })).toBeVisible();
        expect(column("Tabelle").getByRole("button", { name: /^Account/ })).toHaveAttribute("aria-pressed", "true");
        await user.click(button(/^Formular/));
        await user.click(await screen.findByRole("button", { name: "Neuer Button" }));
        await type(user, "Beschriftung", "Anrufen{Enter}");
        await user.click(button(/^Veröffentlichen/));
        await user.click(await screen.findByRole("button", { name: "In Contoso veröffentlichen" }));
        expect(await screen.findByRole("heading", { name: /^Angekommen/ })).toBeVisible();
    });

    it("says why it did not get there, and can be left out", async () => {
        const { user, host } = await openWindow(/^Formular/);
        host.actions = { ...host.actions, execute: () => Promise.reject(new Error("No rights.")) };
        await user.click(button(/^Tabelle wechseln|^Command Lab/));
        await user.click(button("Weitere Tabelle aufnehmen"));
        await user.click(await column("Tabelle aufnehmen").findByRole("button", { name: /^Contact/ }));
        await user.click(button("In die Solution aufnehmen"));
        expect(await screen.findByRole("alert")).toHaveTextContent("Contact ist nicht in die Solution gekommen.No rights.");
        await user.click(button("Zurück"));
        expect(column("Tabelle").queryByRole("button", { name: /^Contact/ })).toBeNull();
    });

    it("comes back with one click when somebody has taken it out before the publish", async () => {
        const { user, world } = await openWindow(/^Formular/);
        await type(user, "Beschriftung", "Uno{Enter}");
        world.tables.solutioncomponents = [];
        await user.click(button(/^Veröffentlichen/));
        await user.click(await screen.findByRole("button", { name: "In Contoso veröffentlichen" }));
        expect(await screen.findByRole("heading", { name: "Nichts gesendet: Die Tabelle ist nicht in der Solution" })).toBeVisible();
        expect(screen.queryByRole("button", { name: "Nochmal versuchen" })).toBeNull();
        await user.click(button("Aufnehmen und veröffentlichen"));
        expect(await screen.findByRole("heading", { name: /^Angekommen/ })).toBeVisible();
        expect(world.tables.solutioncomponents).toHaveLength(1);
    });
});
