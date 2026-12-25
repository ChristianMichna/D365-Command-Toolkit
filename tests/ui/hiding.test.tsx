import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { bar, details, openWindow, undo } from "../support/openWindow";

const others = () => within(screen.getByRole("region", { name: "Andere Buttons" }));
const appEntries = () => within(screen.getByRole("group", { name: "Einträge der App" }));
const opened = (name: string) =>
    within(screen.getByRole("group", { name: `Menü „${name}“` }))
        .queryAllByRole("button")
        .map((entry) => entry.textContent);

describe("a button of Microsoft", () => {
    it("can be hidden for everybody and shown again", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(others().getByRole("button", { name: "Delete" }));
        await user.click(details().getByRole("button", { name: "Für alle ausblenden" }));
        expect(details().getByText("Im Ribbon dieser Tabelle für alle ausgeblendet.")).toBeVisible();
        expect(bar()).not.toContain("Delete");
        // It keeps its place in the list, so that the user finds it again.
        expect(others().getByRole("button", { name: /^Delete\s*aus$/ })).toHaveAttribute("aria-pressed", "true");

        await user.click(screen.getByRole("button", { name: /^Veröffentlichen/ }));
        const [change] = within(screen.getByRole("navigation")).getAllByRole("button");
        expect(change).toHaveTextContent(/^DeleteFür alle ausgeblendet$/);
        await user.click(screen.getByRole("button", { name: "Zurück zum Entwurf" }));
        // At another place there is nothing to see of it.
        await user.click(screen.getByRole("button", { name: /^Hauptansicht/ }));
        await screen.findByRole("group", { name: "Leiste" });
        expect(screen.queryByRole("region", { name: "Weitere Änderungen" })).toBeNull();
        await user.click(screen.getByRole("button", { name: /^Formular/ }));
        await screen.findByRole("group", { name: "Leiste" });

        await user.click(others().getByRole("button", { name: /^Delete\s*aus$/ }));
        await user.click(details().getByRole("button", { name: "Wieder einblenden" }));
        expect(bar()).toContain("Delete");
        expect(screen.getByRole("button", { name: /^Veröffentlichen/ })).toBeDisabled();
    });

    it("that was hidden before comes back to its place", async () => {
        const { user } = await openWindow(/^Formular/);
        await user.click(await others().findByRole("button", { name: /^Save & Close\s*aus$/ }));
        await user.click(details().getByRole("button", { name: "Wieder einblenden" }));
        expect(bar().slice(0, 2)).toEqual(["Save", "Save & Close"]);
        // Back again, there is nothing to publish.
        await user.click(details().getByRole("button", { name: "Für alle ausblenden" }));
        expect(bar()).not.toContain("Save & Close");
        expect(screen.getByRole("button", { name: /^Veröffentlichen/ })).toBeDisabled();
    });

    it("nobody knows the look of can be shown again as well", async () => {
        const { user } = await openWindow(/^Formular/, (world) => {
            const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.HideFlow")!;
            row.rdx = String(row.rdx).replace("cmdkit_lab.SaveAndClose", "{!EntityLogicalName}.MarkAsWon");
        });
        const changes = within(await screen.findByRole("region", { name: "Weitere Änderungen" }));
        await user.click(changes.getByText("1 nicht als Kette gezeigt"));
        await user.click(changes.getByRole("button", { name: "„MarkAsWon“ wieder einblenden" }));
        expect(screen.queryByRole("region", { name: "Weitere Änderungen" })).toBeNull();
        await user.click(undo());
        expect(screen.getByRole("region", { name: "Weitere Änderungen" })).toBeVisible();
    });
});

describe("a menu of Microsoft", () => {
    it("shows its entries, each with a switch", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await user.click(others().getByRole("button", { name: /^Export to Excel\s*Menü/ }));
        expect(screen.getByText(/^Das Menü selbst bleibt, wie es ist/)).toBeVisible();
        const before = opened("Export to Excel");
        const [first] = before;
        await user.click(appEntries().getByRole("button", { name: `„${first}“ für alle ausblenden` }));
        expect(opened("Export to Excel")).toEqual(before.slice(1));
        expect(appEntries().getByRole("button", { name: new RegExp(`^${first}\\s*ausgeblendet$`) })).toBeVisible();
        expect(others().getByRole("button", { name: new RegExp(`^${first}\\s*aus$`) })).toBeVisible();
        const again = appEntries().getByRole("button", { name: `„${first}“ wieder einblenden` });
        // The switch stays, so the keyboard does too.
        expect(again).toHaveFocus();
        await user.click(again);
        expect(opened("Export to Excel")).toEqual(before);
    });

    it("says of its entries that nobody gets to them while it is hidden", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await user.click(others().getByRole("button", { name: /^Export to Excel\s*Menü/ }));
        const [first] = opened("Export to Excel");
        const takesIn = () => screen.queryByRole("group", { name: "Was kommt ins Menü?" }) !== null;
        expect(takesIn()).toBe(true);
        await user.click(details().getByRole("button", { name: "Für alle ausblenden" }));
        await user.click(appEntries().getByRole("button", { name: first! }));
        expect(details().getByText(/das Menü „Export to Excel“ ist nicht zu sehen/i)).toBeVisible();
        expect(details().queryByText(/^In dieser Situation zu sehen/)).toBeNull();
        expect(screen.queryByText(/^Das Menü selbst bleibt, wie es ist/)).toBeNull();
        // No button should disappear in there.
        expect(takesIn()).toBe(false);
    });

    it("lets the user show an entry again that the app has not dropped yet", async () => {
        const { user } = await openWindow(/^Hauptansicht/, (world) => {
            const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.HideFlow")!;
            row.rdx = String(row.rdx).replace("Mscrm.Form.cmdkit_lab.SaveAndClose", "Mscrm.HomepageGrid.cmdkit_lab.StaticWorksheetAll");
        });
        await user.click(others().getByRole("button", { name: /^Export to Excel\s*Menü/ }));
        const [again] = appEntries().getAllByRole("button", { name: /wieder einblenden$/ });
        await user.click(again!);
        expect(appEntries().queryByRole("button", { name: /wieder einblenden$/ })).toBeNull();
        expect(screen.getByRole("button", { name: /^Veröffentlichen/ })).toBeEnabled();
    });

    it("shows an entry of its own next to the ones of the app", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await user.click(others().getByRole("button", { name: /^Export to Excel\s*Menü/ }));
        const count = appEntries().getAllByRole("button").length;
        await user.click(details().getByRole("button", { name: "Neuer Eintrag" }));
        await user.keyboard("Buchhaltung{Enter}");
        expect(appEntries().getAllByRole("button")).toHaveLength(count);
        expect(screen.getByRole("article", { name: "Buchhaltung" })).toBeVisible();
        expect(opened("Export to Excel")).toContain("Buchhaltung");
    });
});
