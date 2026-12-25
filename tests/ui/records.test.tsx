/** The preview with a real record: what depends on its values is no longer an assumption. */
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { bar, details, openWindow } from "../support/openWindow";

type User = Awaited<ReturnType<typeof openWindow>>["user"];
const preview = () => within(screen.getByRole("region", { name: "Vorschau" }));
const search = () => preview().getByRole("searchbox", { name: "Datensatz suchen" });
const openCondition = async (user: User, button: string, text: RegExp) => {
    const chain = within(screen.getByRole("article", { name: button }));
    await user.click(chain.getAllByRole("button")[0]!);
    await user.click(await within(chain.getByRole("group", { name: "Erscheint, wenn" })).findByRole("button", { name: text }));
};
async function pick(user: User, name: string) {
    await user.click(preview().getByRole("button", { name: "Echter Datensatz" }));
    await user.click(await preview().findByRole("button", { name }));
    await preview().findByRole("button", { name: `Datensatz: ${name}` });
}

describe("the preview with a real record", () => {
    it("goes by the values of the record, and the conditions name them", async () => {
        const { user } = await openWindow(/^Formular/);
        await openCondition(user, "F4", /^Name ist „Vorschau 1“/);
        expect(details().getByRole("group", { name: "In der Vorschau annehmen" })).toBeVisible();
        expect(bar()).toContain("F4");

        await user.click(preview().getByRole("button", { name: "Echter Datensatz" }));
        await user.type(search(), "schau 3");
        await user.click(await preview().findByRole("button", { name: "Vorschau 3" }));
        expect(await preview().findByRole("button", { name: "Datensatz: Vorschau 3" })).toHaveFocus();
        expect(preview().queryByRole("searchbox")).toBeNull();

        // The record is inactive, and nobody has to say so.
        expect(preview().getByRole("button", { name: "Inaktiver Datensatz" })).toHaveAttribute("aria-pressed", "true");
        expect(bar()).not.toContain("F4");
        expect(screen.getByRole("button", { name: /Im Datensatz: Name ist „Vorschau 3“/ })).toBeVisible();
        expect(details().queryByRole("group", { name: "In der Vorschau annehmen" })).toBeNull();
        expect(details().getByText("Im Datensatz: Name ist „Vorschau 3“")).toBeVisible();

        await user.click(preview().getByRole("button", { name: "Ohne echten Datensatz" }));
        expect(bar()).toContain("F4");
        expect(preview().getByRole("button", { name: "Echter Datensatz" })).toHaveFocus();
    });

    it("is one selected row in a view, until the user wants another situation", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await pick(user, "Vorschau 2");
        expect(preview().getByRole("button", { name: "1 Zeile" })).toHaveAttribute("aria-pressed", "true");
        expect(bar()).not.toContain("V7");
        await user.click(preview().getByRole("button", { name: "Datensatz: Vorschau 2" }));
        await user.click(await preview().findByRole("button", { name: "Vorschau 1" }));
        await preview().findByRole("button", { name: "Datensatz: Vorschau 1" });
        expect(bar()).toContain("V7");
        await user.click(preview().getByRole("button", { name: "3 Zeilen" }));
        expect(preview().getByRole("button", { name: "Echter Datensatz" })).toBeVisible();
    });

    it("says when there is no such record, and goes away with Escape", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(preview().getByRole("button", { name: "Echter Datensatz" }));
        await user.type(search(), "nobody");
        expect(await preview().findByText("Nichts gefunden.")).toBeVisible();
        await user.clear(search());
        await user.type(search(), "{Escape}");
        expect(preview().queryByRole("searchbox")).toBeNull();
        expect(preview().getByRole("button", { name: "Echter Datensatz" })).toHaveFocus();
    });

    it("goes away with Escape from the list too, and leaves the text of the search first", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(preview().getByRole("button", { name: "Echter Datensatz" }));
        await user.type(search(), "schau 3");
        (await preview().findByRole("button", { name: "Vorschau 3" })).focus();
        await user.keyboard("{Escape}");
        expect(search()).toHaveValue("");
        await user.keyboard("{Escape}");
        expect(preview().queryByRole("searchbox")).toBeNull();
    });

    it("says that a record did not load, and the preview stays as it was", async () => {
        const { user } = await openWindow(/^Formular/, ({ tables }) => {
            // Somebody has deleted it since the search.
            tables.cmdkit_labs = tables.cmdkit_labs!.map((row) => (row.cmdkit_name === "Vorschau 2" ? { ...row, cmdkit_labid: "gone" } : row));
        });
        const before = bar();
        await user.click(preview().getByRole("button", { name: "Echter Datensatz" }));
        await user.click(await preview().findByRole("button", { name: "Vorschau 2" }));
        expect(await preview().findByRole("alert")).toBeVisible();
        expect(bar()).toEqual(before);
    });
});
