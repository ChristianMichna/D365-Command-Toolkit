/** Menus and their entries, from the window to the app. How the real app treats menus was measured with test menus on a real environment. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl, loadAppBar, type BarControl } from "../../src/core/ribbon/appBar";
import type { Place } from "../../src/core/ribbon/placing";
import type { BarLocation } from "../../src/core/ribbon/location";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { ownChains } from "../../src/core/ribbon/ownChains";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { previewBar } from "../../src/core/ribbon/preview";
import { withoutAddedRule } from "../support/bars";
import { menu, mixedMenu, mixedOrder, placedIn, withParts } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";
import { action, EXPORT_MENU, inExportMenu, LAB, PROVEN } from "../support/publishing";

const [R1, R2, V1] = [buttonOf("R1"), buttonOf("R2"), buttonOf("V1")];
const NEW = "cmdkit.cmdkit_lab.Menu1";
const newMenu = { id: `${NEW}.Button`, action: `${NEW}.CustomAction` };
const CLEAN = { status: "ready", value: [] };
const flyout = { id: "own.Flyout.Menu", action: "own.Flyout.CustomAction" };
const FLYOUT_LIST = "own.Flyout.Controls";
async function openMenus(prepare?: (ribbon: OwnRibbon) => OwnRibbon, location: BarLocation = "form") {
    const lab = await openLab(prepare, location);
    const nameOf = (id: string) => {
        const { action } = ownButtons(lab.draft()).find((button) => button.id === id && button.location === location)!;
        return { id, action };
    };
    const find = (id: string) => everyControl(lab.shown()).find((control) => control.id === id);
    const entriesOf = (id: string) => find(id)?.menu?.flatMap(({ controls }) => controls.map((control) => control.id));
    return {
        ...lab,
        nameOf,
        find,
        entriesOf,
        move: (id: string, place: Place) => lab.state().moveButton(nameOf(id), place),
        /** Publishes the draft; the app must then have what the preview has shown. */
        arrives: async () => {
            expect(lab.state().findings).toEqual(CLEAN);
            const preview = lab.shown();
            expect(await lab.run(lab.own(), lab.draft())).toEqual(PROVEN);
            expect(withoutAddedRule(await loadAppBar(createFakeDataverseClient(lab.world), LAB, location))).toEqual(withoutAddedRule(preview));
        },
    };
}
const listOf = (control: BarControl | undefined) => control!.menu![0]!.id;

describe("a new menu", () => {
    it("stands beside the button the user was at, and is empty", async () => {
        const { state, changes, orderIn, entriesOf } = await openMenus();
        expect(state().addButton("Dokumente", { beside: R1.id, side: "after" }, "menu")).toBe(newMenu.id);
        expect(orderIn("Save").slice(5, 7)).toEqual(["R1", NEW]);
        expect(entriesOf(newMenu.id)).toEqual([]);
        expect(changes()).toEqual([action(NEW), { kind: "CommandDefinition", id: `${NEW}.Command` }]);
        expect(state().findings).toEqual(CLEAN);
    });

    it.each(["form", "view", "subgrid"] as const)("on the %s arrives in the app with new entries and with buttons that were in the bar", async (location) => {
        const { state, find, entriesOf, nameOf, move, xmlOf, arrives } = await openMenus(undefined, location);
        const inBar = { form: [R1.id, R2.id], view: [V1.id, buttonOf("V2").id], subgrid: [] }[location];
        state().addButton("Dokumente", null, "menu");
        const into = listOf(find(newMenu.id));
        const entry = state().addButton("Angebot", { into })!;
        for (const id of inBar) move(id, { into });
        state().setFunction(nameOf(entry), { library: "cmdkit_/lab.js", functionName: "cmdkit.hello", passes: null });
        state().setText(nameOf(entry), { attribute: "LabelText", language: null }, "Vertrag");
        expect(entriesOf(newMenu.id)).toEqual([entry, ...inBar]);
        expect(find(entry)?.label).toBe("Vertrag");
        // The menu is one piece, like the ones the Ribbon Workbench makes.
        expect(inBar.map((id) => xmlOf(id.replace(".Button", ".CustomAction")))).toEqual(inBar.map(() => undefined));
        await arrives();
    });
});

describe("the entries of an own menu", () => {
    const flat = (ribbon: OwnRibbon) => withParts(ribbon, menu("own.Flyout", "A", "B", "C"));

    it("change their order, and nothing else changes", async () => {
        const { state, move, changes, entriesOf, arrives } = await openMenus(flat);
        move("own.Flyout.C", { beside: "own.Flyout.A", side: "before" });
        expect(entriesOf(flyout.id)).toEqual(["own.Flyout.C", "own.Flyout.A", "own.Flyout.B"]);
        move("own.Flyout.A", { beside: "own.Flyout.B", side: "after" });
        expect(entriesOf(flyout.id)).toEqual(["own.Flyout.C", "own.Flyout.B", "own.Flyout.A"]);
        expect(changes()).toEqual([action("own.Flyout")]);
        expect(ownChains(state().edits!.draft, null).map(({ button }) => button.id)).toContain("own.Flyout.A");
        await arrives();
    });

    const mixed = (ribbon: OwnRibbon) => withParts(ribbon, ...mixedMenu("own.Flyout"));
    const MIXED = mixedOrder("own.Flyout");

    it("stand the way the app has them, whatever their numbers", async () => {
        const { state, entriesOf, draft } = await openMenus(mixed);
        expect(entriesOf(flyout.id)).toEqual(MIXED);
        state().setText(R1, { attribute: "LabelText", language: "1033" }, "Uno");
        expect(entriesOf(flyout.id)).toEqual(MIXED);
        const chains = ownChains(draft(), null).map(({ button }) => button.id);
        expect(chains.slice(chains.indexOf(flyout.id) + 1, chains.indexOf(flyout.id) + 7)).toEqual(MIXED);
    });

    it("change their order also when others have put some there", async () => {
        const { move, entriesOf, arrives } = await openMenus(mixed);
        move("own.Flyout.B", { beside: "own.Flyout.F", side: "before" });
        move("own.Flyout.E", { beside: "own.Flyout.A", side: "before" });
        expect(entriesOf(flyout.id)).toEqual(["B", "F", "D", "E", "A", "C"].map((key) => `own.Flyout.${key}`));
        await arrives();
    });

    it("become buttons of the bar and entries again", async () => {
        const { move, orderIn, entriesOf, xmlOf, nameOf, arrives } = await openMenus(flat);
        move("own.Flyout.B", { beside: R1.id, side: "after" });
        expect(orderIn("Save").slice(5, 7)).toEqual(["R1", "own.Flyout.B"]);
        expect(entriesOf(flyout.id)).toEqual(["own.Flyout.A", "own.Flyout.C"]);
        expect(xmlOf(nameOf("own.Flyout.B").action)).toContain('Location="Mscrm.Form.cmdkit_lab.MainTab.Save.Controls._children"');
        move("own.Flyout.C", { beside: "own.Flyout.B", side: "before" });
        move("own.Flyout.B", { into: FLYOUT_LIST });
        expect(entriesOf(flyout.id)).toEqual(["own.Flyout.A", "own.Flyout.B"]);
        await arrives();
    });

    it("go with their menu, also into another one, but never into themselves", async () => {
        const { move, orderIn, entriesOf, find, changes, arrives } = await openMenus((ribbon) =>
            withParts(flat(ribbon), menu("own.Other", "X").replaceAll('"90"', '"91"'), placedIn("own.Other.Controls", "own.D", 15)),
        );
        for (const into of [FLYOUT_LIST, "own.None"]) move(flyout.id, { into });
        expect(changes()).toEqual([]);
        move("own.Other.Menu", { into: FLYOUT_LIST });
        expect(orderIn("Save")).not.toContain("own.Other.Menu");
        expect(entriesOf(flyout.id)).toEqual(["own.Flyout.A", "own.Flyout.B", "own.Flyout.C", "own.Other.Menu"]);
        expect(entriesOf("own.Other.Menu")).toEqual(["own.Other.X", "own.D"]);
        move(flyout.id, { into: "own.Other.Controls" });
        expect(find(flyout.id)).toBeDefined();
        move(flyout.id, { beside: "Mscrm.Form.cmdkit_lab.Close", side: "before" });
        expect(entriesOf(flyout.id)).toHaveLength(4);
        await arrives();
    });

    it("can go up beside their menu when that is in a menu itself", async () => {
        const { move, entriesOf, arrives } = await openMenus((ribbon) => withParts(flat(ribbon), menu("own.Other", "X").replaceAll('"90"', '"91"')));
        move("own.Other.Menu", { into: FLYOUT_LIST });
        move("own.Other.X", { beside: "own.Other.Menu", side: "before" });
        expect(entriesOf(flyout.id)?.slice(3)).toEqual(["own.Other.X", "own.Other.Menu"]);
        expect(entriesOf("own.Other.Menu")).toEqual([]);
        await arrives();
    });

    it("are deleted one by one, or all with their menu", async () => {
        const { state, entriesOf, nameOf, draft, arrives } = await openMenus((ribbon) => withParts(flat(ribbon), placedIn(FLYOUT_LIST, "own.D", 15)));
        state().deleteButton(nameOf("own.Flyout.B"));
        expect(entriesOf(flyout.id)).toEqual(["own.Flyout.A", "own.Flyout.C", "own.D"]);
        state().deleteButton(flyout);
        expect(draft().parts.filter(({ id }) => id.startsWith("own."))).toEqual([]);
        await arrives();
    });
});

describe("a menu of Microsoft", () => {
    const EXPORT = "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel";

    it("takes own entries in, at the place the user wants, and gives them back", async () => {
        const { state, move, entriesOf, orderIn, nameOf, xmlOf, arrives } = await openMenus(undefined, "view");
        const microsofts = entriesOf(EXPORT)!;
        const entry = state().addButton("Buchhaltung", { into: EXPORT_MENU.controlid })!;
        move(V1.id, { beside: microsofts[1]!, side: "after" });
        expect(entriesOf(EXPORT)).toEqual([...microsofts.slice(0, 2), V1.id, ...microsofts.slice(2), entry]);
        expect(xmlOf(nameOf(entry).action)).toContain(`Location="${EXPORT_MENU.controlid}._children"`);
        move(entry, { beside: buttonOf("V2").id, side: "before" });
        expect(entriesOf(EXPORT)).toHaveLength(microsofts.length + 1);
        expect(orderIn("Management")).toContain(entry.replace(/\.Button$/, ""));
        await arrives();
    });

    it("shows the draft of an entry it has already", async () => {
        const { state, find, arrives } = await openMenus((ribbon) => withParts(ribbon, inExportMenu), "view");
        state().setText({ id: "own.Export.Button", action: "own.Export.CustomAction" }, { attribute: "LabelText", language: null }, "Neu");
        expect(find("own.Export.Button")?.label).toBe("Neu");
        await arrives();
    });
});

describe("a menu that Dataverse has kept from the app", () => {
    it("is in the preview with its entries once nothing keeps it back any more", async () => {
        const rule = { type: "display", id: "Mscrm.HideOnModern" } as const;
        const command =
            '<CommandDefinition Id="own.Menu.Command"><EnableRules /><DisplayRules><DisplayRule Id="Mscrm.HideOnModern" /></DisplayRules><Actions /></CommandDefinition>';
        const { state, find, entriesOf, arrives } = await openMenus((ribbon) =>
            withParts(ribbon, menu("own.Flyout", "A", "B").replace("cmdkit.lab.R1.Command", "own.Menu.Command"), command),
        );
        expect(find(flyout.id)).toBeUndefined();
        state().removeCondition(flyout, rule);
        expect(entriesOf(flyout.id)).toEqual(["own.Flyout.A", "own.Flyout.B"]);
        await arrives();
    });
});

describe("when a menu is to be seen", () => {
    const COMMANDS = [
        '<CommandDefinition Id="own.Plain"><EnableRules /><DisplayRules /><Actions /></CommandDefinition>',
        '<CommandDefinition Id="own.One"><EnableRules><EnableRule Id="own.One.Rule" /></EnableRules><DisplayRules /><Actions /></CommandDefinition>',
        '<EnableRule Id="own.One.Rule"><SelectionCountRule AppliesTo="SelectedEntity" Minimum="1" Maximum="1" /></EnableRule>',
        '<CommandDefinition Id="own.Never"><EnableRules><EnableRule Id="own.Never.Rule" /></EnableRules><DisplayRules /><Actions /></CommandDefinition>',
        '<EnableRule Id="own.Never.Rule"><SelectionCountRule AppliesTo="SelectedEntity" Minimum="7" Maximum="8" /></EnableRule>',
    ];
    /** What the real app showed with no row selected and with one. */
    it.each([
        ["without entries", "own.Plain", [], "emptyMenu", "emptyMenu"],
        ["with entries that do not mind the selection", "own.Plain", ["own.Plain"], "visible", "ignoresSelection"],
        ["with an entry for one row", "own.Plain", ["own.Plain", "own.One"], "visible", "visible"],
        ["with nothing but an entry for more rows", "own.Plain", ["own.Never"], "visible", "visible"],
        ["that asks for a row itself", "own.One", ["own.Plain"], "condition", "visible"],
    ])("%s", async (_name, command, entries, none, one) => {
        const keys = entries.map((_, index) => `E${index}`);
        const xml = entries.reduce(
            (result, entry, index) =>
                result.replace(`Id="own.Flyout.E${index}" Command="cmdkit.lab.R1.Command"`, `Id="own.Flyout.E${index}" Command="${entry}"`),
            menu("own.Flyout", ...keys)
                .replace("cmdkit.lab.R1.Command", command)
                .replace("Mscrm.Form.cmdkit_lab.MainTab.Save", "Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management"),
        );
        const { shown } = await openMenus((ribbon) => withParts(ribbon, xml, ...COMMANDS), "view");
        const stateWith = (selectedRows: number) => {
            const { visibility } = previewBar(shown(), LAB, { location: "view", selectedRows }, new Set()).find(({ control }) => control.id === flyout.id)!;
            return visibility.visible ? "visible" : visibility.reason.kind;
        };
        expect([stateWith(0), stateWith(1)]).toEqual([none, one]);
    });
});
