import { screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bar, board, choice, details, field, openWindow, type, undo } from "../support/openWindow";

afterEach(() => void vi.restoreAllMocks());

describe("editing a button", () => {
    it("renames it everywhere, and undoes it", async () => {
        const { user } = await openWindow(/^Formular/);
        expect(undo()).toHaveAttribute("aria-disabled", "true");
        await type(user, "Beschriftung", "Genehmigen{Enter}");
        expect(field("Beschriftung")).toHaveFocus();
        expect(field("Tooltip")).toHaveValue("Genehmigen");
        // Languages are only for those who asked for them.
        expect(details().queryByRole("group", { name: "Sprache" })).toBeNull();
        expect(board()[0]).toBe("Genehmigen");
        expect(bar()).toContain("Genehmigen");
        expect(bar()).not.toContain("Eins & <Zwei>");
        await user.click(undo());
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
        expect(bar()).toContain("Eins & <Zwei>");
        expect(undo()).toHaveAttribute("aria-disabled", "true");
        expect(undo()).toHaveFocus();
    });

    it("shows a new label while the user is still typing, as one step", async () => {
        const { user } = await openWindow(/^Formular/);
        await type(user, "Beschriftung", "Genehmigen");
        expect(field("Beschriftung")).toHaveFocus();
        expect(board()[0]).toBe("Genehmigen");
        expect(bar()).toContain("Genehmigen");
        expect(screen.getByRole("button", { name: "Veröffentlichen 1" })).toBeEnabled();
        await user.click(undo());
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
        expect(undo()).toHaveAttribute("aria-disabled", "true");
    });

    it("says where a button has gone that does not fit into the preview any more", async () => {
        // The long button and all behind it stand in the second line.
        vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(function (this: HTMLElement) {
            const line = [...(this.parentElement?.children ?? [])];
            return line.slice(0, line.indexOf(this) + 1).some(({ textContent }) => textContent.includes("schicken")) ? 40 : 0;
        });
        const { user } = await openWindow(/^Formular/);
        await type(user, "Beschriftung", "Zur Genehmigung schicken");
        expect(screen.getByRole("button", { name: /^\d+ weitere, auch „Zur Genehmigung schicken“$/ })).toBeVisible();
        // One of Microsoft's that still fits.
        await user.click(within(screen.getByRole("group", { name: "Leiste" })).getAllByRole("button")[0]!);
        expect(screen.getByRole("button", { name: /^\d+ weitere$/ })).toBeVisible();
    });

    it("takes over a text when the user goes on elsewhere, but not after Escape", async () => {
        const { user } = await openWindow(/^Formular/);
        await type(user, "Tooltip", "Gibt frei");
        await user.click(within(screen.getByRole("article", { name: "Zwei" })).getByRole("button", { name: /^Zwei/ }));
        expect(field("Beschriftung")).toHaveValue("Zwei");
        await user.click(within(screen.getByRole("article", { name: "Eins & <Zwei>" })).getByRole("button", { name: /^Eins/ }));
        expect(field("Tooltip")).toHaveValue("Gibt frei");
        await type(user, "Beschriftung", "Falsch{Escape}");
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
        expect(board()[0]).toBe("Eins & <Zwei>");
    });

    it("lets the user empty a tooltip that is a text of its own, and go on typing", async () => {
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            const rows = tables.ribbondiffs!;
            const button = rows.find(({ diffid }) => diffid === "cmdkit.lab.R1.CustomAction")!;
            button.rdx = String(button.rdx).replace(/ToolTipTitle="[^"]*"/, 'ToolTipTitle="$$LocLabels:cmdkit.lab.R1.Tip"');
            const label = rows.find(({ diffid }) => diffid === "cmdkit.lab.R1.Label")!;
            const rdx = '<LocLabel Id="cmdkit.lab.R1.Tip"><Titles><Title description="Tipp" languagecode="1033" /></Titles></LocLabel>';
            rows.push({ ...label, diffid: "cmdkit.lab.R1.Tip", ribbondiffid: "00000000-0000-4000-8000-0000000000aa", rdx });
        });
        await user.clear(field("Tooltip"));
        expect(field("Tooltip")).toHaveFocus();
        await user.keyboard("Neu");
        expect(field("Tooltip")).toHaveValue("Neu");
        await user.keyboard("{Escape}");
        expect(field("Tooltip")).toHaveValue("Tipp");
        expect(undo()).toHaveAttribute("aria-disabled", "true");
        await user.clear(field("Tooltip"));
        await user.keyboard("{Enter}");
        expect(field("Tooltip")).toHaveValue("");
        expect(undo()).toHaveAttribute("aria-disabled", "false");
    });

    it("leaves nothing to undo after Escape in a tooltip that is empty in the ribbon", async () => {
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            const button = tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.CustomAction")!;
            button.rdx = String(button.rdx).replace(/ToolTipTitle="[^"]*"/, 'ToolTipTitle=""');
        });
        await type(user, "Tooltip", "Neu{Escape}");
        expect(undo()).toHaveAttribute("aria-disabled", "true");
    });

    it("does not take away the label", async () => {
        const { user } = await openWindow(/^Formular/);
        await type(user, "Beschriftung", " {Enter}");
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
        expect(undo()).toHaveAttribute("aria-disabled", "true");
    });

    it("lets the user choose between the languages of the label", async () => {
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            const row = tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.Label")!;
            row.rdx = String(row.rdx).replace("</Titles>", '<Title description="Eins" languagecode="1031" /></Titles>');
        });
        await user.click(choice("Sprache", "Deutsch"));
        await type(user, "Beschriftung", "Uno{Enter}");
        expect(field("Beschriftung")).toHaveValue("Uno");
        await user.click(choice("Sprache", "Englisch"));
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
    });

    it("moves it over the buttons the user sees", async () => {
        const { user } = await openWindow(/^Formular/);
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
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            const row = tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R1.CustomAction")!;
            row.rdx = String(row.rdx).replace("MainTab.Save.Controls._children", "Close");
        });
        const hint = /Löschst du ihn, kommt der andere zurück/;
        expect(details().getByText(hint)).toBeVisible();
        await user.click(within(screen.getByRole("article", { name: "Zwei" })).getByRole("button", { name: /^Zwei/ }));
        expect(details().queryByText(hint)).toBeNull();
    });

    it("goes on with the same button when another one is the first now", async () => {
        const { user } = await openWindow(/^Formular/, (world) => void (world.tables.appactions = []));
        const label = "Eins & <Zwei>";
        for (let step = 0; step < 4; step++) {
            const before = bar().indexOf(label);
            await user.click(details().getByRole("button", { name: "Nach rechts" }));
            expect(bar().indexOf(label)).toBeGreaterThan(before);
        }
    });

    it("deletes it and goes on with the next one", async () => {
        const { user } = await openWindow(/^Formular/);
        const remove = await details().findByRole("button", { name: "Button löschen" });
        const shown = board();
        await user.click(remove);
        const [, next] = shown;
        expect(board()[0]).toBe(next);
        expect(bar()).not.toContain("Eins & <Zwei>");
        expect(field("Beschriftung")).toHaveValue(next);
        expect(screen.getByRole("complementary", { name: "Details" })).toHaveFocus();
        await user.click(undo());
        expect(board()[0]).toBe("Eins & <Zwei>");
    });

    it("cannot delete before it is known what else needs the parts of the button", async () => {
        const { user, hold, openTable } = await openWindow(/^Formular/);
        const release = hold("ribboncommands?$select=command,entity");
        await user.click(screen.getByRole("button", { name: /^Command Lab/ }));
        await openTable();
        expect(details().getByRole("button", { name: "Button löschen" })).toBeDisabled();
        release();
        await expect.poll(() => details().getByRole("button", { name: "Button löschen" })).toBeEnabled();
    });

    it("keeps the changes while the user looks at another place or table", async () => {
        const { user, openTable } = await openWindow(/^Formular/);
        await type(user, "Beschriftung", "Genehmigen{Enter}");
        await user.click(screen.getByRole("button", { name: /^Hauptansicht/ }));
        await screen.findByRole("article", { name: "V1" });
        await user.click(screen.getByRole("button", { name: /^Command Lab/ }));
        await openTable();
        expect(await screen.findByRole("article", { name: "Genehmigen" })).toBeVisible();
        expect(undo()).toHaveAttribute("aria-disabled", "false");
    });
});
