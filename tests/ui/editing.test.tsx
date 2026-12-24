import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { App } from "../../src/ui/App";
import { createGatedClient } from "../support/gatedClient";

const details = () => within(screen.getByRole("complementary", { name: "Details" }));
const board = () => screen.getAllByRole("article").map((chain) => chain.getAttribute("aria-label"));
const bar = () =>
    within(screen.getByRole("group", { name: "Leiste" }))
        .getAllByRole("button")
        .map((button) => button.textContent);
const undo = () => screen.getByRole("button", { name: "Rückgängig" });
const field = (name: string) => details().getByRole("textbox", { name });

async function open(place: RegExp, change: (world: FakeWorld) => void = () => {}) {
    const world = demoWorld();
    change(world);
    const gated = createGatedClient(createFakeDataverseClient(world));
    const user = userEvent.setup();
    render(
        <App client={gated.client} loadEnvironment={() => Promise.resolve({ name: "Contoso", url: "https://contoso.example", stage: "Dev" })} locale="de" />,
    );
    const openTable = async () => {
        await user.click(await screen.findByRole("button", { name: /^cmdkit_lab/ }));
        await user.click(await screen.findByRole("button", { name: /^Command Lab/ }));
        await user.click(screen.getByRole("button", { name: place }));
    };
    await openTable();
    await screen.findByRole("group", { name: "Leiste" });
    return { ...gated, user, openTable };
}
const type = async (user: ReturnType<typeof userEvent.setup>, name: string, text: string) => {
    await user.clear(field(name));
    await user.type(field(name), text);
};

describe("editing a button", () => {
    it("renames it everywhere, and undoes it", async () => {
        const { user } = await open(/^Formular/);
        expect(undo()).toBeDisabled();
        await type(user, "Beschriftung", "Genehmigen{Enter}");
        expect(field("Beschriftung")).toHaveFocus();
        expect(board()[0]).toBe("Genehmigen");
        expect(bar()).toContain("Genehmigen");
        expect(bar()).not.toContain("Eins & <Zwei>");
        await user.click(undo());
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
        expect(bar()).toContain("Eins & <Zwei>");
        expect(undo()).toBeDisabled();
    });

    it("takes over a text when the user goes on elsewhere, but not after Escape", async () => {
        const { user } = await open(/^Formular/);
        await type(user, "Tooltip", "Gibt frei");
        await user.click(within(screen.getByRole("article", { name: "Zwei" })).getByRole("button", { name: /^Zwei/ }));
        expect(field("Beschriftung")).toHaveValue("Zwei");
        await user.click(within(screen.getByRole("article", { name: "Eins & <Zwei>" })).getByRole("button", { name: /^Eins/ }));
        expect(field("Tooltip")).toHaveValue("Gibt frei");
        await type(user, "Beschriftung", "Falsch{Escape}");
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
        expect(board()[0]).toBe("Eins & <Zwei>");
    });

    it("does not take away the label", async () => {
        const { user } = await open(/^Formular/);
        await type(user, "Beschriftung", " {Enter}");
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
        expect(undo()).toBeDisabled();
    });

    it("has a field for every language of the label", async () => {
        const { user } = await open(/^Formular/, ({ tables }) => {
            const row = tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.Label")!;
            row.rdx = String(row.rdx).replace("</Titles>", '<Title description="Eins" languagecode="1031" /></Titles>');
        });
        await type(user, "Beschriftung (1031)", "Uno{Enter}");
        expect(field("Beschriftung (1031)")).toHaveValue("Uno");
        expect(field("Beschriftung (1033)")).toHaveValue("Eins & <Zwei>");
    });

    it("moves it over the buttons the user sees", async () => {
        const { user } = await open(/^Formular/);
        const before = bar();
        const at = before.indexOf("Eins & <Zwei>");
        expect(details().getByText(`Platz ${at + 1}, nach „${before[at - 1]}“`)).toBeVisible();
        await user.click(details().getByRole("button", { name: "Nach links" }));
        expect(bar().indexOf("Eins & <Zwei>")).toBe(at - 1);
        await user.click(details().getByRole("button", { name: "Nach rechts" }));
        expect(bar()).toEqual(before);
        for (let step = 0; step < at; step++) await user.click(details().getByRole("button", { name: "Nach links" }));
        expect(details().getByText("Platz 1, ganz vorn")).toBeVisible();
        // It stays where it is, so that the keyboard can go on from here.
        expect(details().getByRole("button", { name: "Nach links" })).toHaveFocus();
        expect(details().getByRole("button", { name: "Nach links" })).toHaveAttribute("aria-disabled", "true");
        const first = bar();
        await user.click(details().getByRole("button", { name: "Nach links" }));
        expect(bar()).toEqual(first);
    });

    it("says that deleting a button that has replaced another one brings that back", async () => {
        const { user } = await open(/^Formular/, ({ tables }) => {
            const row = tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.CustomAction")!;
            row.rdx = String(row.rdx).replace("MainTab.Save.Controls._children", "Close");
        });
        const hint = /Löschst du ihn, kommt der andere zurück/;
        expect(details().getByText(hint)).toBeVisible();
        await user.click(within(screen.getByRole("article", { name: "Zwei" })).getByRole("button", { name: /^Zwei/ }));
        expect(details().queryByText(hint)).toBeNull();
    });

    it("deletes it and goes on with the next one", async () => {
        const { user } = await open(/^Formular/);
        await user.click(await details().findByRole("button", { name: "Button löschen" }));
        expect(board()[0]).toBe("Zwei");
        expect(bar()).not.toContain("Eins & <Zwei>");
        expect(field("Beschriftung")).toHaveValue("Zwei");
        expect(screen.getByRole("complementary", { name: "Details" })).toHaveFocus();
        await user.click(undo());
        expect(board()[0]).toBe("Eins & <Zwei>");
    });

    it("cannot delete before it is known what else needs the parts of the button", async () => {
        const { user, hold, openTable } = await open(/^Formular/);
        const release = hold("ribboncommands?$select=command,entity");
        await user.click(screen.getByRole("button", { name: /^Command Lab/ }));
        await openTable();
        expect(details().getByRole("button", { name: "Button löschen" })).toBeDisabled();
        release();
        await expect.poll(() => details().getByRole("button", { name: "Button löschen" })).toBeEnabled();
    });

    it("keeps the changes while the user looks at another place or table", async () => {
        const { user, openTable } = await open(/^Formular/);
        await type(user, "Beschriftung", "Genehmigen{Enter}");
        await user.click(screen.getByRole("button", { name: /^Hauptansicht/ }));
        await screen.findByRole("article", { name: "V1" });
        await user.click(screen.getByRole("button", { name: /^Command Lab/ }));
        await openTable();
        expect(await screen.findByRole("article", { name: "Genehmigen" })).toBeVisible();
        expect(undo()).toBeEnabled();
    });
});
