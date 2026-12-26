/** The bar at the very top of every app, from the start page to the app. */
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { board, choice, details, field, openWindow, type } from "../support/openWindow";

const inBar = () => within(screen.getByRole("group", { name: "Leiste" }));
const names = () =>
    inBar()
        .queryAllByRole("button")
        .map((button) => button.getAttribute("aria-label"));
const APP = "11111111-0000-4000-8000-000000000001";

async function openTop(change?: (world: FakeWorld) => void) {
    const window = await openWindow(/^Formular/, change);
    const click = async (name: string | RegExp) => window.user.click(await screen.findByRole("button", { name }));
    await click(/Tabelle wechseln|^Command Lab/);
    await click(/^Ganze App/);
    // Its other bars belong to tables.
    expect(within(screen.getByRole("region", { name: "Ort" })).getAllByRole("button")).toHaveLength(1);
    await click(/^Obere Leiste/);
    await screen.findByRole("group", { name: "Leiste" });
    return { ...window, click };
}

describe("the bar at the very top", () => {
    it("lets the user try a published button in the app", async () => {
        const { user, click, opened } = await openTop((world) => {
            world.tables.solutions!.push({ solutionid: "page", uniquename: "cmdkit_open", version: "99.0.0.0", ismanaged: true, isvisible: true });
            world.tables.appmodules = [{ ...world.tables.appmodules![0], appmoduleid: APP }];
        });
        await click("Einstellungen");
        await user.click(screen.getByRole("switch", { name: "Probelauf" }));
        await click("Fertig");
        await click("Neuer Button");
        await user.keyboard("Favoriten{Enter}");
        await click("Ausprobieren");
        expect(details().getByText(/Veröffentliche ihn zuerst/)).toBeVisible();
        await click(/^Veröffentlichen/);
        await click("In Contoso veröffentlichen");
        await screen.findByRole("heading", { level: 1, name: /^Angekommen/ });
        await click("Weiterarbeiten");
        await user.click(inBar().getByRole("button", { name: "Favoriten" }));
        await click("Ausprobieren");
        await click("In der echten App ausprobieren");
        await vi.waitFor(() => expect(opened).toHaveLength(1));
        const data = Object.fromEntries(new URLSearchParams(new URL(opened[0]!).searchParams.get("data")!));
        expect(data).toEqual({ app: APP, button: "cmdkit.TopBar.Button1.Button", label: "Favoriten", place: "top", rules: "", actions: "" });
    });

    it("takes a button, shows it as the app does, and proves that it has arrived", async () => {
        const { user, click, world, opened } = await openTop((world) => {
            world.tables.solutions!.push({ solutionid: "page", uniquename: "cmdkit_open", version: "99.0.0.0", ismanaged: true, isvisible: true });
            world.tables.appmodules = [{ ...world.tables.appmodules![0], appmoduleid: APP }];
        });
        expect(names()).toEqual([]);
        // Nobody can select anything there, so there is nothing to choose.
        expect(screen.queryByRole("group", { name: "Situation" })).toBeNull();
        expect(screen.getByRole("img", { name: "Hilfe" })).toBeVisible();

        await click("Neuer Button");
        await user.keyboard("Favoriten{Enter}");
        // The app shows no labels here, only the icon.
        expect(names()).toEqual(["Favoriten"]);
        expect(inBar().getByRole("button")).toHaveTextContent(/^.?$/u);
        expect(within(screen.getByRole("article", { name: "Favoriten" })).getByText("Immer zu sehen")).toBeVisible();
        expect(details().getByText("Platz 1, nach „Hilfe“")).toBeVisible();

        await user.click(within(screen.getByRole("article", { name: "Favoriten" })).getByRole("button", { name: /Aktion wählen/ }));
        await user.click(await details().findByRole("button", { name: "cmdkit_/lab.js" }));
        await user.click(await details().findByRole("button", { name: "cmdkit.hello" }));
        // There is no form and no list to hand over.
        expect(within(details().getByRole("region", { name: "Übergibt" })).queryByRole("listitem")).toBeNull();
        await user.click(details().getByRole("button", { name: "Fertig" }));

        await click(/^Veröffentlichen/);
        expect(screen.getByText(/Danach zeigt jede App deine Buttons/)).toBeVisible();
        await click("In Contoso veröffentlichen");
        expect(await screen.findByRole("heading", { level: 1, name: /^Angekommen/ })).toBeVisible();
        expect(world.tables.ribbondiffs!.filter(({ entity, ismanaged }) => entity === null && !ismanaged)).toHaveLength(1);
        await click("In der App ansehen");
        await vi.waitFor(() => expect(opened).toHaveLength(1));
        expect(new URLSearchParams(new URL(opened[0]!).searchParams.get("data")!).toString()).toBe(`app=${APP}`);

        await click("Weiterarbeiten");
        await click("Verlauf");
        expect(await screen.findByRole("heading", { name: "Verlauf von Ganze App" })).toBeVisible();
        const strip = () => within(screen.getByRole("list", { name: "Leiste" })).queryAllByRole("listitem");
        // The state before is the one to go back to.
        expect(strip()).toEqual([]);
        await click(/^2/);
        await vi.waitFor(() => expect(strip().map((item) => item.getAttribute("aria-label"))).toEqual(["Favoriten"]));
    });

    it("has menus, whose entries show their labels", async () => {
        const { user, click } = await openTop();
        await click("Neues Menü");
        await user.keyboard("Mehr{Enter}");
        await user.click(details().getByRole("button", { name: "Neuer Eintrag" }));
        await user.keyboard("Hilfe holen{Enter}");
        expect(names()).toEqual(["Mehr"]);
        expect(within(screen.getByRole("group", { name: "Menü „Mehr“" })).getByRole("button")).toHaveTextContent("Hilfe holen");
        await type(user, "Beschriftung", "Support{Enter}");
        expect(board()).toEqual(["Mehr", "Support"]);
        expect(field("Beschriftung")).toHaveValue("Support");
    });

    it("offers the icons as the app draws them there", async () => {
        const { user, click } = await openTop();
        await click("Neuer Button");
        await user.click(details().getByRole("button", { name: "Symbol ändern" }));
        await user.click(choice("Woher", "Von Microsoft"));
        const icons = within(details().getByRole("group", { name: "Symbole" }));
        // At the very top Word would be a puzzle piece.
        expect(icons.queryByRole("button", { name: "Word" })).toBeNull();
        expect(icons.getByRole("button", { name: "Save" })).toBeVisible();
    });

    it("lists what somebody has given to all tables", async () => {
        await openTop((world) => {
            world.tables.ribbondiffs!.push({
                ismanaged: false,
                entity: null,
                diffid: "all.Action",
                rdx: '<CustomAction Id="all.Action" Location="Mscrm.HomepageGrid.{!EntityLogicalName}.MainTab.Management.Controls._children" Sequence="10"><CommandUIDefinition><Button Id="all.Button" LabelText="Für alle" /></CommandUIDefinition></CustomAction>',
            });
        });
        expect(within(await screen.findByRole("region", { name: "Für alle Tabellen" })).getByText("Für alle")).toBeVisible();
        expect(screen.getByRole("region", { name: "Buttons von Microsoft" })).toHaveTextContent(/Sie lassen sich nicht ändern/);
    });
});
