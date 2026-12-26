import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { menu, withParts } from "../support/drafts";
import { addClassic, bar, board, details, field, openWindow, undo } from "../support/openWindow";
import { EXPORT_MENU, publish } from "../support/publishing";

const list = () => within(screen.getByRole("region", { name: "Eigene Buttons" }));
const chain = (name: string) => within(screen.getByRole("article", { name }));
const takeIn = () => within(screen.getByRole("group", { name: "Was kommt ins Menü?" }));
/** The place for the next entry below a menu. */
const below = (name: string) => within(screen.getByRole("group", { name: `Weitere Einträge für „${name}“` }));
const opened = (name: string) =>
    within(screen.getByRole("group", { name: `Menü „${name}“` }))
        .getAllByRole("button")
        .map((entry) => entry.textContent);
const click = async (user: Awaited<ReturnType<typeof openWindow>>["user"], scope: Pick<typeof screen, "findByRole">, name: string | RegExp) =>
    user.click(await scope.findByRole("button", { name }));

async function withMenu() {
    const window = await openWindow(/^Formular/);
    await addClassic(window.user, "Neues Menü");
    await window.user.keyboard("Dokumente{Enter}");
    return window;
}

describe("a new menu", () => {
    it("takes in buttons of the bar and gets new entries", async () => {
        const { user } = await withMenu();
        expect(screen.getByText("Noch leer: Eintrag fehlt")).toBeVisible();
        expect(chain("Dokumente").getByText("Ersten Eintrag anlegen")).toBeVisible();
        expect(chain("Dokumente").getByText("die App hat keinen Eintrag darin")).toBeVisible();
        // The app shows no menu without entries.
        expect(bar()).not.toContain("Dokumente");
        expect(screen.getByRole("button", { name: "Dokumente die App hat keinen Eintrag darin" })).toBeVisible();
        expect(takeIn().queryByRole("button", { name: "Dokumente" })).toBeNull();

        await click(user, takeIn(), "Zwei");
        expect(bar()).toContain("Dokumente");
        expect(bar()).not.toContain("Zwei");
        expect(opened("Dokumente")).toEqual(["Zwei"]);
        await click(user, below("Dokumente"), "Eintrag");
        await user.keyboard("Vertrag{Enter}");
        expect(opened("Dokumente")).toEqual(["Zwei", "Vertrag"]);
        const at = board().indexOf("Dokumente");
        expect(board().slice(at, at + 3)).toEqual(["Dokumente", "Zwei", "Vertrag"]);
        expect(details().getByText("Eintrag im Menü „Dokumente“")).toBeVisible();
        expect(chain("Dokumente").getByText("2 Einträge")).toBeVisible();

        await click(user, chain("Vertrag"), /Aktion wählen/);
        await click(user, details(), "cmdkit_/lab.js");
        await click(user, details(), "cmdkit.hello");
        expect(chain("Vertrag").getByRole("button", { name: /^hello/ })).toBeVisible();
    });

    it.each(["on its card", "in its details"])("offers the first entry %s", async (where) => {
        const { user } = await withMenu();
        await (where === "on its card" ? click(user, chain("Dokumente"), /^Öffnet ein Menü/) : click(user, details(), "Neuer Eintrag"));
        await user.keyboard("Vertrag{Enter}");
        expect(opened("Dokumente")).toEqual(["Vertrag"]);
    });

    it("lets its entries change places, go back into the bar and be deleted", async () => {
        const { user } = await withMenu();
        await click(user, takeIn(), "Zwei");
        await click(user, below("Dokumente"), "Vorhandener Button");
        await click(user, takeIn(), "Drei");
        await click(user, list(), /^Drei/);
        expect(details().getByText("2 von 2")).toBeVisible();
        await click(user, details(), "Nach oben");
        expect(opened("Dokumente")).toEqual(["Drei", "Zwei"]);
        await click(user, details(), "Als Button in die Leiste");
        expect(bar().slice(bar().indexOf("Dokumente"))[1]).toBe("Drei");
        expect(field("Beschriftung")).toHaveValue("Drei");
        await click(user, list(), /^Zwei/);
        await click(user, details(), "Eintrag löschen");
        expect(board()).not.toContain("Zwei");
        await user.click(undo());
        await click(user, list(), /^Dokumente/);
        await click(user, details(), "Menü mit Einträgen löschen");
        expect(board()).not.toContain("Zwei");
        expect(board()).toContain("Drei");
    });
});

describe("the board", () => {
    it("lets the user add to a new menu before the bar is there, and keeps the focus", async () => {
        const { user, hold } = await openWindow(/^Formular/);
        hold("GetClientMetadata");
        await click(user, screen, /^Hauptansicht/);
        await addClassic(user, "Neues Menü");
        await user.keyboard("Dokumente{Enter}");
        expect(screen.getByText("Noch leer: Eintrag fehlt")).toBeVisible();
        await click(user, screen, "Nur ausgewählten Button");
        await click(user, takeIn(), "V1");
        await click(user, screen, "Nur ausgewählten Button");
        expect(document.activeElement).not.toBe(document.body);
        const fromMenu = () => board().slice(board().indexOf("Dokumente"), -1);
        expect(board().at(-1)).toBe("Modern A1");
        expect(fromMenu()).toEqual(["Dokumente", "V1"]);
        await click(user, screen, "Vorhandener Button");
        expect(document.activeElement).not.toBe(document.body);
        await click(user, takeIn(), "V2");
        expect(fromMenu()).toEqual(["Dokumente", "V1", "V2"]);
    });

    it("hides the entries with their menu, also before the bar is there", async () => {
        const inView = (xml: string) => xml.replace("Mscrm.Form.cmdkit_lab.MainTab.Save", "Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management");
        // V4 is for one row.
        const xml = inView(menu("own.Flyout", "A")).replace("cmdkit.lab.R1.Command", "cmdkit.lab.V4.Command");
        const { world } = await publish((ribbon) => withParts(ribbon, xml));
        const { user, hold } = await openWindow(/^Formular/, (demo) => Object.assign(demo, world));
        hold("GetClientMetadata");
        await click(user, screen, /^Hauptansicht/);
        expect(chain("A").getByText("gerade nicht zu sehen")).toBeVisible();
        await click(user, screen, "1 Zeile");
        expect(chain("Menu").getByText("gerade zu sehen")).toBeVisible();
    });

    it("moves entries across the sections of a menu", async () => {
        const second = '<MenuSection Id="own.Second"><Controls Id="own.Second.Controls">$1</Controls></MenuSection>';
        const { world } = await publish((ribbon) =>
            withParts(
                ribbon,
                menu("own.Flyout", "A", "B", "C").replace(/(<Button Id="own.Flyout.B".*)<\/Controls><\/MenuSection>/, `</Controls></MenuSection>${second}`),
            ),
        );
        const { user } = await openWindow(/^Formular/, (demo) => Object.assign(demo, world));
        await click(user, list(), "B");
        expect(details().getByText("2 von 3")).toBeVisible();
        await click(user, details(), "Nach oben");
        expect(details().getByText("1 von 3")).toBeVisible();
        const at = board().indexOf("Menu");
        expect(board().slice(at, at + 4)).toEqual(["Menu", "B", "A", "C"]);
    });

    it("offers no control for a menu that cannot be in one", async () => {
        const { user } = await openWindow(/^Formular/, (world) => {
            const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.F2.CustomAction")!;
            row.rdx = String(row.rdx).replace("<Button", "<SplitButton");
        });
        await addClassic(user, "Neues Menü");
        expect(takeIn().getByRole("button", { name: /F1$/ })).toBeVisible();
        expect(takeIn().queryByRole("button", { name: /F2$/ })).toBeNull();
    });

    it("goes back to the first button when a new menu is undone", async () => {
        const { user } = await withMenu();
        // Its name was a change of its own.
        await user.click(undo());
        await user.click(undo());
        expect(field("Beschriftung")).toHaveValue("Eins & <Zwei>");
    });
});

describe("a menu whose entries the app does not have", () => {
    it("is not called empty", async () => {
        const old = [
            '<CommandDefinition Id="own.Old"><EnableRules /><DisplayRules><DisplayRule Id="Mscrm.HideOnModern" /></DisplayRules><Actions /></CommandDefinition>',
            menu("own.Flyout", "A").replace('Id="own.Flyout.A" Command="cmdkit.lab.R1.Command"', 'Id="own.Flyout.A" Command="own.Old"'),
        ];
        const { world, result } = await publish((ribbon) => withParts(ribbon, ...old));
        expect(result.kind).toBe("written");
        const { user } = await openWindow(/^Formular/, (demo) => Object.assign(demo, world));
        await click(user, list(), /^Menu/);
        expect(chain("Menu").getByText("die App hat keinen Eintrag darin")).toBeVisible();
        expect(screen.queryByText("Noch leer: Eintrag fehlt")).toBeNull();
    });
});

describe("a broken ribbon", () => {
    /** Dataverse stores it all the same. */
    const stored = (action: string) => (world: FakeWorld) => {
        world.tables.ribbondiffs!.push({ entity: "cmdkit_lab", ismanaged: false, diffid: /Id="([^"]*)"/.exec(action)![1], rdx: action });
    };
    const inner = menu("own.In", "B").replace(/.*<CommandUIDefinition>|<\/CommandUIDefinition>.*/g, "");

    it("with one id for two lists opens, shows every button once and says what is wrong", async () => {
        const twice = menu("own.Out", "A").replace("</Controls>", `${inner}</Controls>`).replace("own.In.Controls", "own.Out.Controls");
        await openWindow(/^Formular/, stored(twice));
        expect(list().getAllByRole("button", { name: /^(A|B|Menu)/ })).toHaveLength(4);
        expect(chain("A").getByText("fehlt in der App")).toBeVisible();
        expect((await list().findAllByText(/Problem/)).length).toBeGreaterThan(0);
    });

    it("with a menu that stands in itself opens, and lists the menu", async () => {
        const inItself = menu("own.Out", "A").replace("Mscrm.Form.cmdkit_lab.MainTab.Save.Controls", "own.Out.Controls");
        await openWindow(/^Formular/, stored(inItself));
        expect(within(screen.getByRole("region", { name: "Ort nicht bekannt" })).getByText("Menu")).toBeVisible();
    });
});

describe("a menu of Microsoft", () => {
    it("is not where a new button goes when an own menu in it is not in the app", async () => {
        const put = (xml: string, list: string) =>
            xml.replace("Mscrm.Form.cmdkit_lab.MainTab.Save.Controls", list).replaceAll("cmdkit.lab.R1.Command", "cmdkit.lab.V1.Command");
        const outer = put(menu("own.Outer", "X"), EXPORT_MENU.controlid);
        const kept = put(menu("own.Flyout", "A"), "own.Outer.Controls").replace('Command="cmdkit.lab.V1.Command"', "").replace('"90"', '"95"');
        const { world, result } = await publish((ribbon) => withParts(ribbon, outer, kept));
        expect(result.kind).toBe("written");
        const { user } = await openWindow(/^Hauptansicht/, (demo) => Object.assign(demo, world));
        await click(user, list(), /^A/);
        await click(user, list(), "Neuer Button");
        await user.keyboard("Freigeben{Enter}");
        expect(bar()).toContain("Freigeben");
    });

    it("opens in the preview, and takes an own entry", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await click(user, within(screen.getByRole("group", { name: "Leiste" })), "Export to Excel");
        const before = opened("Export to Excel");
        expect(before.length).toBeGreaterThan(1);
        await click(user, details(), "Neuer Eintrag");
        await user.keyboard("Buchhaltung{Enter}");
        expect(opened("Export to Excel")).toEqual([...before, "Buchhaltung"]);
        expect(board().slice(board().indexOf("Export to Excel"))[1]).toBe("Buchhaltung");
        // The arrows also go past the entries of Microsoft.
        await click(user, details(), "Nach oben");
        expect(opened("Export to Excel").at(-1)).toBe(before.at(-1));
    });

    it("stays closed while the app does not show it", async () => {
        const { user } = await openWindow(/^Hauptansicht/);
        await click(user, within(screen.getByRole("group", { name: "Leiste" })), "Export to Excel");
        await click(user, screen, "1 Zeile");
        expect(screen.queryByRole("group", { name: "Menü „Export to Excel“" })).toBeNull();
    });
});

describe("a new button", () => {
    it("goes beside the menu of this bar, also when another bar has a list with the same id", async () => {
        const inView = menu("own.View", "B", "C")
            .replace("Mscrm.Form.cmdkit_lab.MainTab.Save", "Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management")
            .replaceAll("cmdkit.lab.R1.Command", "cmdkit.lab.V1.Command")
            .replace('Id="own.View.B" Command="cmdkit.lab.V1.Command"', 'Id="own.View.B"')
            .replace("own.View.Controls", "own.Form.Controls")
            .replaceAll('"90"', '"102"');
        const { world, result } = await publish((ribbon) => withParts(ribbon, menu("own.Form", "A"), inView));
        expect(result.kind).toBe("written");
        const { user } = await openWindow(/^Hauptansicht/, (demo) => Object.assign(demo, world));
        await click(user, list(), /^B/);
        await click(user, list(), "Neuer Button");
        expect(bar()[bar().indexOf("Menu") + 1]).toBe("Neuer Button");
    });

    it("goes into the bar also when the bar is not there yet", async () => {
        const { user, hold } = await openWindow(/^Formular/);
        hold("GetClientMetadata");
        await click(user, screen, /^Hauptansicht/);
        await addClassic(user, "Neues Menü");
        await click(user, screen, "Eintrag");
        await addClassic(user, "Neuer Button");
        await user.keyboard("Freigeben{Enter}");
        expect(board().slice(board().indexOf("Neues Menü"), -1)).toEqual(["Neues Menü", "Neuer Eintrag", "Freigeben"]);
        expect(chain("Neues Menü").getByText("1 Eintrag")).toBeVisible();
    });

    it("goes into the bar from a menu the app does not have, which takes no button of the bar in", async () => {
        const kept = menu("own.Flyout", "A").replace('Id="own.Flyout.Menu" Command="cmdkit.lab.R1.Command"', 'Id="own.Flyout.Menu"');
        const { world } = await publish((ribbon) => withParts(ribbon, kept));
        const { user } = await openWindow(/^Formular/, (demo) => Object.assign(demo, world));
        await click(user, list(), /^A/);
        expect(below("Menu").getByRole("button", { name: "Eintrag" })).toBeVisible();
        expect(below("Menu").queryByRole("button", { name: "Vorhandener Button" })).toBeNull();
        await click(user, list(), "Neuer Button");
        await user.keyboard("Freigeben{Enter}");
        expect(bar()).toContain("Freigeben");
    });

    it("goes into the bar behind the menu when the user is at an entry", async () => {
        const { user } = await withMenu();
        await click(user, takeIn(), "Zwei");
        await click(user, list(), /^Zwei/);
        await addClassic(user, "Neuer Button");
        await user.keyboard("Freigeben{Enter}");
        expect(bar().slice(bar().indexOf("Dokumente"))[1]).toBe("Freigeben");
    });
});
