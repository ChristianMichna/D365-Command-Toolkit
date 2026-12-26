/**
 * Modern commands in the bar the window shows. Where they stand beside the buttons of the ribbon is compared with the real app in
 * `preview.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl, type AppBar } from "../../src/core/ribbon/appBar";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { offersFor } from "../../src/core/ribbon/offers";
import { ownChains } from "../../src/core/ribbon/ownChains";
import { asInApp } from "../support/bars";
import { hiddenGroup, ownGroup, withParts } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";
import { LAB, PROVEN } from "../support/publishing";

const idOf = (key: string, location = 0) => `cmdkit_mod.${key}!cmdkit_lab!${location}`;

type Row = Record<string, unknown>;
const rowIn = (world: FakeWorld, key: string): Row => world.tables.appactions!.find(({ name }) => name === `cmdkit.mod.${key}`)!;

/** The modern buttons of a bar of the lab table whose rows somebody has changed before. */
async function modernIn(location: "form" | "view", change: (rowOf: (key: string) => Row) => void = () => {}) {
    const world = demoWorld();
    change((key) => rowIn(world, key));
    const controls = everyControl(await loadBar(createFakeDataverseClient(world), LAB, location)).filter(({ modern }) => modern);
    return (key: string) => controls.find(({ id }) => id.startsWith(`cmdkit_mod.${key}!`));
}

describe("a modern command", () => {
    it("has the entries of its menu, group by group", async () => {
        const find = await modernIn("form");
        expect(find("D1")!.menu!.map(({ controls }) => controls.map(({ label }) => label))).toEqual([["Modern K1", "Modern K2"]]);
        expect(find("M1")!.menu).toBeNull();
    });

    it("tells the only app that shows it", async () => {
        expect((await modernIn("view"))("A1")!.modern).toMatchObject({ app: "Power Platform Environment Settings" });
        expect((await modernIn("form"))("M1")!.modern).toMatchObject({ app: null });
    });

    it("tells that a formula decides whether it appears", async () => {
        const find = await modernIn("form", (rowOf) => void (rowOf("M1").visibilitytype = 1));
        expect(find("M1")!.conditions.flatMap(({ checks }) => checks)).toMatchObject([{ kind: "formula" }]);
    });

    it("keeps the bar readable when one of its rules is not", async () => {
        const ruleOf = (row: Row) => (row.appaction_appactionrule_classicrules as Row[])[0]!;
        const find = await modernIn("form", (rowOf) => {
            ruleOf(rowOf("C1")).definition = "";
            ruleOf(rowOf("C4")).definition = '{"Rules":[null]}';
        });
        expect(find("C1")!.conditions).toMatchObject([{ type: "display", checks: [{ kind: "unexplained", name: "cmdkit_mod.Big!1!cmdkit_lab" }] }]);
        expect(find("C4")!.conditions).toMatchObject([{ type: "enable", checks: [{ kind: "unexplained" }] }]);
        expect(find("C2")!.conditions).toMatchObject([{ checks: [{ kind: "formState" }] }]);
    });

    it("is left out where it is off, made for another table or from a button of the ribbon, but not when it is only inactive", async () => {
        const find = await modernIn("form", (rowOf) => {
            rowOf("M1").hidden = true;
            rowOf("M2").isdisabled = true;
            rowOf("X1").contextvalue = "account";
            rowOf("X2").origin = 1;
            rowOf("C2").statecode = 1;
            rowOf("K1").hidden = true;
        });
        expect(["M1", "M2", "X1", "X2", "K1", "C2"].filter(find)).toEqual(["C2"]);
        expect(find("D1")!.menu!.flatMap(({ controls }) => controls.map(({ label }) => label))).toEqual(["Modern K2"]);
    });
});

describe("the place of a modern command", () => {
    const shownIn = ({ shown }: Awaited<ReturnType<typeof openLab>>) => asInApp(shown());
    const loadedIn = async ({ world }: Awaited<ReturnType<typeof openLab>>) => asInApp(await loadBar(createFakeDataverseClient(world), LAB, "form"));
    const labelsBeside = (bar: AppBar, label: string) =>
        bar.groups.map(({ list }) => list.controls.map((each) => each.label)).find((all) => all.includes(label))!;

    it("is before a button of the ribbon with the same number, also when a hidden button comes back", async () => {
        const lab = await openLab(undefined, "form", (world) => void (rowIn(world, "X1").sequence = 100100070));
        for (const isBack of [false, true]) {
            if (isBack) lab.state().showAgain("Mscrm.Form.cmdkit_lab.SaveAndClose");
            const labels = labelsBeside(shownIn(lab), "Modern X1");
            expect(labels.includes("Save & Close")).toBe(isBack);
            expect(labels.slice(labels.indexOf("Modern X1"), labels.indexOf("Drei") + 1)).toEqual(["Modern X1", "Delete", "Drei"]);
        }
    });

    it("is not changed by a group somebody has made in the ribbon", async () => {
        const own = ownGroup("own.Group").map((xml) => xml.replaceAll('Sequence="110"', 'Sequence="25"'));
        const lab = await openLab((ribbon) => withParts(ribbon, ...own));
        const groups = shownIn(lab).groups.map(({ id }) => id);
        expect(groups).toContain("own.Group");
        expect(groups.at(-1)).toBe("Modern.Form.10090");
    });

    it.each(["Actions", "Collaborate", "ExportData"])("is the same after the group %s has come back", async (name) => {
        const lab = await openLab((ribbon) => withParts(ribbon, hiddenGroup("Actions"), hiddenGroup("Collaborate"), hiddenGroup("ExportData")));
        lab.state().showAgain(`Mscrm.Form.cmdkit_lab.MainTab.${name}`);
        const preview = shownIn(lab);
        expect(await lab.run(lab.own(), lab.draft())).toEqual(PROVEN);
        expect(await loadedIn(lab)).toEqual(preview);
    });

    it("stays when its group is hidden, and is in there again when the group comes back", async () => {
        const group = "Mscrm.Form.cmdkit_lab.MainTab.ExportData";
        const lab = await openLab(
            (ribbon) => withParts(ribbon, hiddenGroup("ExportData")),
            "form",
            (world) => void (rowIn(world, "X1").sequence = 100500007),
        );
        const isAlone = (bar: AppBar) => !bar.groups.some(({ id }) => id === group) && labelsBeside(bar, "Modern X1").length === 1;
        expect(isAlone(shownIn(lab))).toBe(true);
        const published = lab.own();

        lab.state().showAgain(group);
        const isBack = shownIn(lab);
        expect(labelsBeside(isBack, "Modern X1").slice(0, 3)).toEqual(["Word Templates", "Modern X1", "Run Report"]);
        const draft = lab.draft();
        expect(await lab.run(published, draft)).toEqual(PROVEN);
        expect(await loadedIn(lab)).toEqual(isBack);

        lab.state().settle(LAB, draft);
        await lab.state().openTable(LAB, "form");
        lab.state().replaceDraft(published);
        expect(isAlone(shownIn(lab))).toBe(true);
    });
});

describe("a button of the ribbon", () => {
    it.each([
        { side: "before", key: "M2", distance: -1 },
        // Its two entries come first.
        { side: "after", key: "D1", distance: 3 },
    ] as const)("can stand right $side a modern one", async ({ side, key, distance }) => {
        const { state, shown, own, draft, run, world } = await openLab();
        state().moveButton(buttonOf("R3"), { beside: idOf(key), side });
        const ids = everyControl(shown()).map(({ id }) => id);
        expect(ids.indexOf(buttonOf("R3").id) - ids.indexOf(idOf(key))).toBe(distance);
        const preview = shown();
        expect(await run(own(), draft())).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(world), LAB, "form"))).toEqual(asInApp(preview));
    });

    it.each([
        { side: "before", group: "Mscrm.Form.cmdkit_lab.MainTab.ModernClient" },
        { side: "after", group: "Mscrm.Form.cmdkit_lab.MainTab.Actions" },
    ] as const)("goes to the near end of the next group $side a group only modern ones can stand in", async ({ side, group }) => {
        const { state, shown } = await openLab();
        state().moveButton(buttonOf("R1"), { beside: idOf("X1"), side });
        const ids = shown()
            .groups.find(({ id }) => id === group)!
            .list.controls.map(({ id }) => id);
        expect(ids.indexOf(buttonOf("R1").id)).toBe(side === "before" ? ids.length - 1 : 0);
    });

    it("stays where it is when only modern ones can stand there and behind", async () => {
        const { state, shown, changes } = await openLab();
        const menu = everyControl(shown()).find(({ id }) => id === idOf("D1"))!.menu![0]!.id;
        state().moveButton(buttonOf("R1"), { beside: idOf("X2"), side: "after" });
        state().moveButton(buttonOf("R1"), { beside: idOf("K1"), side: "after" });
        state().moveButton(buttonOf("R1"), { into: menu });
        expect(changes()).toEqual([]);
    });

    it("is offered what modern ones ask for, but not the rules of those somebody else has made", async () => {
        const { shown, draft } = await openLab(undefined, "form", (world) => {
            rowIn(world, "C2").ismanaged = true;
            world.tables.appactionrules!.find(({ uniquename }) => uniquename === "cmdkit_mod.New!0!cmdkit_lab")!.ismanaged = true;
        });
        const chains = ownChains(draft(), shown());
        const { own, microsofts } = offersFor(chains[0]!, chains, draft(), shown());
        const offered = [...own, ...microsofts].map(({ condition }) => condition.id);
        expect(offered).toContain("cmdkit_mod.Big!1!cmdkit_lab");
        expect(offered).not.toContain("cmdkit_mod.New!0!cmdkit_lab");
    });
});
