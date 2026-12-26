/** Editing buttons of Microsoft where they stand, from the window to the app, and the way back. How the app takes it was measured on a real environment. */
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl } from "../../src/core/ribbon/appBar";
import { groupChanges } from "../../src/core/ribbon/changeGroups";
import type { BarLocation } from "../../src/core/ribbon/location";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { ownChains } from "../../src/core/ribbon/ownChains";
import type { OwnRibbon, RibbonPart } from "../../src/core/ribbon/ownRibbon";
import { parseXml } from "../../src/core/xml/xml";
import { asInApp } from "../support/bars";
import { openLab } from "../support/openLab";
import { LAB, PROVEN } from "../support/publishing";

const DEACTIVATE = "Mscrm.Form.cmdkit_lab.Deactivate";
const SAVE = "Mscrm.Form.cmdkit_lab.Save";
const EXCEL = "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel";
const LABEL = { attribute: "LabelText", language: null } as const;
const ACTIVE = { type: "display", id: "Mscrm.PrimaryIsActive" } as const;

async function open(location: BarLocation = "form", prepare?: (ribbon: OwnRibbon) => OwnRibbon) {
    const lab = await openLab(prepare, location);
    const find = (id: string) => everyControl(lab.shown()).find((control) => control.id === id)!;
    const nameOf = (id: string) => ({ id, action: ownButtons(lab.draft()).find((button) => button.id === id)!.action });
    const chainOf = (id: string) => ownChains(lab.draft(), lab.shown()).find(({ button }) => button.id === id)!;
    return {
        ...lab,
        find,
        nameOf,
        chainOf,
        conditionsOf: (id: string) => find(id).conditions.map((condition) => condition.id),
        facts: () => groupChanges(lab.own(), lab.draft()).map(({ button, facts }) => [button?.id, facts.map(({ kind }) => kind)]),
        /** Publishes the draft. The app must then have what the preview has shown, and the window goes on from there. */
        arrives: async (unseen: RibbonPart["id"][] = []) => {
            await vi.waitFor(() => expect(lab.state().findings).toEqual({ status: "ready", value: [] }));
            const [preview, draft] = [lab.shown(), lab.draft()];
            const result = await lab.run(lab.own(), draft);
            const { app } = PROVEN.proof;
            const named = unseen.map((id) => expect.objectContaining({ id }) as unknown);
            expect(result).toEqual({ ...PROVEN, proof: { ...PROVEN.proof, app: { ...app, unseen: named } } });
            expect(asInApp(await loadBar(createFakeDataverseClient(lab.world), LAB, location))).toEqual(asInApp(preview));
            lab.state().settle(LAB, draft);
            await lab.state().openTable(LAB, location);
        },
    };
}

describe("a button of Microsoft", () => {
    it("stays what and where it is once the user edits it, until something changes", async () => {
        const { state, shown, chainOf, facts, arrives } = await open();
        const before = asInApp(shown());
        state().customize(DEACTIVATE);
        expect(asInApp(shown())).toEqual(before);
        expect(facts()).toEqual([[DEACTIVATE, ["version"]]]);
        expect(state().edits!.past).toHaveLength(1);
        expect(chainOf(DEACTIVATE)).toMatchObject({
            foreignCommand: true,
            unknownCommand: false,
            actions: [{ kind: "javascript", library: "Main_system_library.js", functionName: "XrmCore.Commands.Deactivate.deactivatePrimaryRecord" }],
        });
        // A second time there is nothing left to do.
        expect(state().withCustomized(DEACTIVATE)).toBeNull();
        await arrives();
        expect(asInApp(shown())).toEqual(before);
    });

    it("gets another text, other conditions and another click in one publish, and nothing of it afterwards", async () => {
        const { state, shown, find, nameOf, chainOf, conditionsOf, facts, xmlOf, arrives } = await open();
        const [before, ids] = [asInApp(shown()), conditionsOf(DEACTIVATE)];
        state().customize(DEACTIVATE);
        const button = nameOf(DEACTIVATE);
        state().setText(button, LABEL, "Stilllegen");
        state().removeCondition(button, ACTIVE);
        const added = state().setCondition(button, { kind: "formState", state: "Existing", inverted: false })!;
        state().setAction(button, 1, { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello", parameters: [] });

        expect(find(DEACTIVATE)).toMatchObject({ label: "Stilllegen", command: "cmdkit.Mscrm.Form.cmdkit_lab.Deactivate.Command" });
        const own = [...ids.filter((id) => id !== ACTIVE.id && id !== "Mscrm.OutlookRenderTypeWeb"), added.id];
        expect(conditionsOf(DEACTIVATE).sort()).toEqual(own.sort());
        expect(chainOf(DEACTIVATE).actions).toMatchObject([
            {
                functionName: "XrmCore.Commands.Deactivate.deactivatePrimaryRecord",
                parameters: [{ value: "FirstPrimaryItemId" }, { value: "PrimaryEntityTypeName" }],
            },
            { functionName: "cmdkit.hello" },
        ]);
        expect(facts()).toEqual([[DEACTIVATE, ["version", "command"]]]);
        await arrives();

        // From here on it changes like any other own button.
        state().addCondition(button, ACTIVE);
        state().removeAction(button, 1);
        expect(facts()).toEqual([[DEACTIVATE, ["conditionAdded", "function"]]]);
        await arrives();

        state().leaveOwnVersion(button, true);
        expect(xmlOf(button.action)).toBeUndefined();
        expect(xmlOf("cmdkit.Mscrm.Form.cmdkit_lab.Deactivate.Command")).toBeUndefined();
        expect(facts()).toEqual([[DEACTIVATE, ["original"]]]);
        expect(asInApp(shown())).toEqual(before);
        await arrives();
        expect(asInApp(shown())).toEqual(before);
    });

    it("leaves the command of Microsoft to the others that run it, and to a button that asks for the same as before", async () => {
        const { state, nameOf, chainOf, own, draft, find } = await open();
        state().customize(DEACTIVATE);
        const button = nameOf(DEACTIVATE);
        const { edits } = state();
        state().addCondition(button, ACTIVE);
        state().removeAction(button, 5);
        expect(state().edits).toBe(edits);
        expect(find(DEACTIVATE).command).toBe("Mscrm.Form.Deactivate");
        state().removeCondition(button, ACTIVE);
        expect(chainOf(DEACTIVATE).foreignCommand).toBe(false);
        // The ribbon says nothing about the one of Microsoft.
        expect(draft().parts.length - own().parts.length).toBe(2);
        expect(draft().parts.some(({ id }) => id === "Mscrm.Form.Deactivate")).toBe(false);
    });

    it("keeps the icon the user has given it, and can move and be hidden from there", async () => {
        const { state, nameOf, find, facts, arrives, orderIn } = await open();
        state().setImage({ id: DEACTIVATE, action: null, written: find(DEACTIVATE).written }, "Emoji2");
        const { icon } = find(DEACTIVATE);
        await arrives();
        state().customize(DEACTIVATE);
        state().setText(nameOf(DEACTIVATE), LABEL, "Stilllegen");
        expect(find(DEACTIVATE)).toMatchObject({ label: "Stilllegen", icon });
        await arrives();
        state().moveButton({ id: DEACTIVATE, action: null }, { beside: SAVE, side: "before" });
        expect(find(DEACTIVATE)).toMatchObject({ label: "Stilllegen", icon });
        expect(orderIn("MainTab.Save")[0]).toBe("Deactivate");
        await arrives();
        state().leaveOwnVersion(nameOf(DEACTIVATE), false);
        expect(find(DEACTIVATE)).toMatchObject({ isHidden: true, label: "Deactivate" });
        expect(facts()).toEqual([[DEACTIVATE, ["hidden"]]]);
        await arrives();
    });
});

describe("a menu of Microsoft", () => {
    it("gets another name and keeps its entries, those of the user as well", async () => {
        const { state, shown, find, nameOf, arrives } = await open("view");
        const list = find(EXCEL).menu![0]!.id;
        const entry = state().addButton("Mein Export", { into: list })!;
        const before = asInApp(shown());
        const ids = find(EXCEL).menu![0]!.controls.map(({ id }) => id);
        expect(ids.at(-1)).toBe(entry);
        state().customize(EXCEL);
        expect(asInApp(shown())).toEqual(before);
        state().setText(nameOf(EXCEL), LABEL, "Nach Excel");
        state().removeCondition(nameOf(EXCEL), find(EXCEL).conditions[0]!);
        expect(find(EXCEL).menu![0]!.controls.map(({ id }) => id)).toEqual(ids);
        await arrives();
        expect(find(EXCEL)).toMatchObject({ label: "Nach Excel" });
        state().leaveOwnVersion(nameOf(EXCEL), true);
        await arrives();
        expect(find(EXCEL).label).not.toBe("Nach Excel");
        expect(find(EXCEL).menu![0]!.controls.map(({ id }) => id)).toEqual(ids);
    });

    it("lets one of its entries change on its own", async () => {
        const { state, find, nameOf, arrives } = await open("view");
        const { id, label } = find(EXCEL).menu![0]!.controls[1]!;
        state().customize(id);
        state().setText(nameOf(id), LABEL, "Alles mitnehmen");
        await arrives();
        expect(find(id).label).toBe("Alles mitnehmen");
        // With its menu it goes into the version of that.
        state().customize(EXCEL);
        expect(find(id).label).toBe("Alles mitnehmen");
        await arrives();
        state().leaveOwnVersion(nameOf(EXCEL), true);
        expect(find(id).label).toBe(label);
        await arrives();
    });

    it.each([[[1]], [[-5]], [[1, 50]]])("keeps entries whose actions other tools have numbered %s", async (sequences) => {
        const list = (await open("view")).find(EXCEL).menu![0]!.id;
        const actions = sequences.map((sequence) => {
            const id = `own.Entry${sequence}`;
            const button = `<Button Id="${id}" Command="cmdkit.lab.V1.Command" LabelText="Mine" Sequence="500"/>`;
            const xml = `<CustomAction Id="${id}.Action" Location="${list}._children" Sequence="${sequence}"><CommandUIDefinition>${button}</CommandUIDefinition></CustomAction>`;
            return { id: `${id}.Action`, xml: parseXml(xml) };
        });
        const { state, find, arrives } = await open("view", (ribbon) => ({ ...ribbon, parts: [...ribbon.parts, ...actions] }));
        const entries = () => find(EXCEL).menu![0]!.controls.map(({ id }) => id);
        const before = entries();
        expect(before.filter((id) => id.startsWith("own.Entry"))).toHaveLength(sequences.length);
        state().customize(EXCEL);
        expect(entries()).toEqual(before);
        // The app does not tell the new number of an action.
        await arrives(actions.map(({ id }) => id));
        expect(entries()).toEqual(before);
    });

    it("tells that an entry keeps its changes once nobody knows any more how Microsoft has written it", async () => {
        const { state, shown, find, nameOf, arrives } = await open("view");
        const before = asInApp(shown());
        const { id, label } = find(EXCEL).menu![0]!.controls[1]!;
        state().customize(EXCEL);
        state().setText(nameOf(id), LABEL, "Mine");
        state().moveButton(nameOf(id), { beside: EXCEL, side: "before" });
        expect(state().keepsChanges(nameOf(id))).toBe(false);
        // The app does not name what hides an entry of a menu that is hidden itself.
        await arrives([`cmdkit.${id}.Hide`]);
        expect(state().keepsChanges(nameOf(id))).toBe(true);
        state().leaveOwnVersion(nameOf(id), true);
        expect(find(EXCEL).menu![0]!.controls[1]).toMatchObject({ id, label: "Mine" });
        state().leaveOwnVersion(nameOf(EXCEL), true);
        await arrives();
        expect(find(id).label).toBe(label);
        expect(asInApp(shown())).toEqual(before);
    });

    it("leaves nothing behind of an entry that comes back into it", async () => {
        const { state, find, nameOf, draft } = await open("view");
        const { id } = find(EXCEL).menu![0]!.controls[1]!;
        const parts = () => draft().parts.map((part) => part.id);
        state().customize(EXCEL);
        const before = parts();
        state().removeCondition(nameOf(id), find(id).conditions[0]!);
        state().moveButton(nameOf(id), { beside: EXCEL, side: "before" });
        state().leaveOwnVersion(nameOf(id), true);
        expect(parts()).toEqual(before);
    });

    it.each([
        ["view", "subgrid"],
        ["subgrid", "view"],
    ] as const)("does not take the version of an entry in the %s for one in the %s, where it has the same id", async (first, second) => {
        const { state, find, facts, draft, arrives } = await open("view");
        const { id } = find(EXCEL).menu![0]!.controls[1]!;
        const ids = { view: id, subgrid: "Mscrm.SubGrid.cmdkit_lab.ExportToExcel" };
        for (const location of [first, second]) {
            await state().selectLocation(location);
            state().customize(ids[location]);
        }
        expect(new Map(facts() as [string, string[]][])).toEqual(
            new Map([
                [id, ["version"]],
                [ids.subgrid, ["version"]],
            ]),
        );
        await state().selectLocation("view");
        await arrives();
        state().leaveOwnVersion(
            ownButtons(draft()).find((button) => button.id === id && button.list === null)!,
            true,
        );
        expect(facts()).toEqual([[id, ["original"]]]);
        await arrives();
    });
});
