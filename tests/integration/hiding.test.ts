/** Hiding buttons of Microsoft for everybody and showing them again, from the window to the app. */
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { entriesIn, everyControl, rawControls, type AppBar, type AppMetadata } from "../../src/core/ribbon/appBar";
import { belongsTo, type BarLocation } from "../../src/core/ribbon/location";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { previewBar } from "../../src/core/ribbon/preview";
import { asInApp } from "../support/bars";
import { hiddenGroup, moved, withParts, without } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";
import { EXPORT_MENU, inExportMenu, LAB, PROVEN } from "../support/publishing";

const FORM = "Mscrm.Form.cmdkit_lab";
const EXPORT = "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel";
const SAVE_AND_CLOSE = `${FORM}.SaveAndClose`;
const CLEAN = { status: "ready", value: [] };

const hiding = (id: string) => `<HideCustomAction HideActionId="own.${id}.Hide" Location="${id}" />`;

const inView = (xml: string) =>
    xml.replace("Mscrm.Form.cmdkit_lab.MainTab.Save", "Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management").replaceAll("cmdkit.lab.R1", "cmdkit.lab.V1");

const keysOf = (bar: AppBar, group: string) =>
    bar.groups.find(({ id }) => id.endsWith(`.${group}`))!.list.controls.map(({ id }) => id.replace(/^Mscrm\.\w+\.cmdkit_lab\.|^cmdkit\.lab\.|\.Button$/g, ""));

async function open(prepare?: (ribbon: OwnRibbon) => OwnRibbon, location: BarLocation = "form") {
    const lab = await openLab(prepare, location);
    const situation = location === "form" ? ({ location, record: "existing" } as const) : ({ location, selectedRows: 0 } as const);
    const find = (id: string) => everyControl(lab.shown()).find((control) => control.id === id);
    /** Everything in a group, also what is hidden. */
    const placesIn = (group: string) => keysOf(lab.shown(), group);
    const visibilityOf = (id: string) => previewBar(lab.shown(), LAB, situation, new Set()).find(({ control }) => control.id === id)?.visibility;
    return {
        ...lab,
        find,
        placesIn,
        inApp: async (group: string) => keysOf(await loadBar(createFakeDataverseClient(lab.world), LAB, location), group),
        visibilityOf,
        /** Publishes the draft and takes it for the state of the environment. The app must then have what the preview has shown. */
        publishDraft: async () => {
            expect(lab.state().findings).toEqual(CLEAN);
            const [preview, draft] = [lab.shown(), lab.draft()];
            expect(await lab.run(lab.own(), draft)).toEqual(PROVEN);
            expect(asInApp(await loadBar(createFakeDataverseClient(lab.world), LAB, location))).toEqual(asInApp(preview));
            lab.state().settle(LAB, draft);
            await lab.state().openTable(LAB, location);
            return preview;
        },
    };
}

describe("a button of Microsoft", () => {
    const DELETE = `${FORM}.Delete`;

    it("is hidden for everybody, keeps its place for the user, and comes back", async () => {
        const { state, changes, xmlOf, visibilityOf, placesIn, publishDraft, inApp } = await open();
        const before = placesIn("Save");
        expect(visibilityOf(DELETE)).toEqual({ visible: true });
        state().hide(DELETE);
        expect(xmlOf(`cmdkit.${DELETE}.Hide`)).toBe(`<HideCustomAction HideActionId="cmdkit.${DELETE}.Hide" Location="${DELETE}" />`);
        expect(visibilityOf(DELETE)).toEqual({ visible: false, reason: { kind: "hiddenForAll" } });
        expect(placesIn("Save")).toEqual(before);
        // Once more changes nothing.
        state().hide(DELETE);
        expect(changes()).toHaveLength(1);

        await publishDraft();
        expect(await inApp("Save")).not.toContain("Delete");
        expect(visibilityOf(DELETE)).toEqual({ visible: false, reason: { kind: "hiddenForAll" } });
        expect(placesIn("Save")).toEqual(before);

        state().showAgain(DELETE);
        expect(visibilityOf(DELETE)).toEqual({ visible: true });
        await publishDraft();
        expect(await inApp("Save")).toEqual(before.filter((key) => key !== "SaveAndClose"));
    });

    it("that was hidden long ago is there with its name, its icon and its place, and a button can go beside it", async () => {
        const { state, find, placesIn, publishDraft } = await open();
        expect(find(SAVE_AND_CLOSE)).toMatchObject({ label: "Save & Close", icon: { kind: "image", file: "SaveAndClose" }, isHidden: true });
        expect(placesIn("Save").slice(0, 4)).toEqual(["Save", "SaveAsComplete", "SaveAndClose", "NewRecord"]);
        state().showAgain(SAVE_AND_CLOSE);
        expect(find(SAVE_AND_CLOSE)).not.toHaveProperty("isHidden");
        state().moveButton(buttonOf("R1"), { beside: SAVE_AND_CLOSE, side: "after" });
        expect(placesIn("Save").slice(2, 4)).toEqual(["SaveAndClose", "R1"]);
        await publishDraft();
        expect(placesIn("Save").slice(2, 4)).toEqual(["SaveAndClose", "R1"]);
    });

    it.each(["form", "view", "subgrid"] as const)(
        "keeps its place in the %s, whatever its number is",
        async (location) => {
            const { state, shown, publishDraft } = await open((ribbon) => without(ribbon, "cmdkit.lab.HideFlow"), location);
            const order = () => everyControl(shown()).map(({ id }) => id);
            const before = order();
            for (const id of before.filter((each) => each.startsWith("Mscrm.") && belongsTo(each, location))) {
                state().hide(id);
                await publishDraft();
                expect(order()).toEqual(before);
                // It goes out together with the next one.
                state().showAgain(id);
                expect(order()).toEqual(before);
            }
            await publishDraft();
        },
        60_000,
    );

    it("has a button of the user beside it where the app will have it", async () => {
        const { state, placesIn, publishDraft } = await open(undefined, "view");
        for (const [group, key] of [
            ["Management", "ChangeDataSetControlButton"],
            ["ExportData", "ImportDataFromExcel"],
        ] as const) {
            const id = `Mscrm.HomepageGrid.cmdkit_lab.${key}`;
            state().hide(id);
            await publishDraft();
            state().showAgain(id);
            state().moveButton(buttonOf("V1"), { beside: id, side: "after" });
            const order = placesIn(group);
            expect(order[order.indexOf(key) + 1]).toBe("V1");
            await publishDraft();
        }
    });

    it("counts for the order of the others while it is hidden", async () => {
        const { state, inApp, publishDraft } = await open(undefined, "view");
        const inView = (key: string) => `Mscrm.HomepageGrid.cmdkit_lab.${key}`;
        state().moveButton(buttonOf("V1"), { beside: inView("Deactivate"), side: "after" });
        for (const key of ["OpenActiveStage", "DeleteMenu"]) state().hide(inView(key));
        await publishDraft();
        expect((await inApp("Management")).slice(4, 7)).toEqual(["Deactivate", "V1", "ChangeDataSetControlButton"]);
    });

    it.each([
        [
            "command",
            "NewRecord",
            '<CommandDefinition Id="Mscrm.NewRecordFromGrid"><EnableRules><EnableRule Id="own.One" /></EnableRules><DisplayRules /><Actions /></CommandDefinition>',
            '<EnableRule Id="own.One"><SelectionCountRule Minimum="1" /></EnableRule>',
        ],
        ["rule", "NewRecord", '<EnableRule Id="Mscrm.IsValidForHierarchyView"><SelectionCountRule Minimum="1" /></EnableRule>'],
    ])("comes back with the %s of the table in place of the one of Microsoft", async (_, key, ...parts) => {
        const id = `Mscrm.HomepageGrid.cmdkit_lab.${key}`;
        const { state, find, visibilityOf, publishDraft } = await open((ribbon) => withParts(ribbon, hiding(id), ...parts), "view");
        expect(find(id)).toMatchObject({ isHidden: true });
        state().showAgain(id);
        expect(visibilityOf(id)).toMatchObject({ visible: false, reason: { kind: "condition" } });
        await publishDraft();
        expect(visibilityOf(id)).toMatchObject({ visible: false, reason: { kind: "condition" } });
    });

    it("does not come back when the table has a command for it that keeps it from the app", async () => {
        const command =
            '<CommandDefinition Id="Mscrm.SaveAndClosePrimary"><EnableRules /><DisplayRules><DisplayRule Id="Mscrm.HideOnModern" /></DisplayRules><Actions /></CommandDefinition>';
        const { state, own, draft, run, find, inApp } = await open((ribbon) => withParts(ribbon, command));
        state().showAgain(SAVE_AND_CLOSE);
        expect(find(SAVE_AND_CLOSE)).toBeUndefined();
        expect((await run(own(), draft())).kind).toBe("written");
        expect(await inApp("Save")).not.toContain("SaveAndClose");
    });

    it("comes back with its group, which the app does not have while it is empty", async () => {
        const { state, shown, placesIn, publishDraft, world, own, run, draft: draftNow } = await open();
        const groups = shown().groups.map(({ id }) => id);
        const group = shown().groups.find(({ id }) => id.endsWith(".Collaborate"))!;
        const places = placesIn("Collaborate");
        for (const { id } of group.list.controls) state().hide(id);
        await publishDraft();
        const withoutGroup = structuredClone(world.bars.Form) as AppMetadata;
        const [tab] = withoutGroup.Ribbons![0]!.Layout!.Tabs!.Tab!;
        tab!.Groups!.Group = tab!.Groups!.Group!.filter(({ Id }) => !Id.endsWith(".Collaborate"));
        world.bars.Form = withoutGroup;
        await state().openTable(LAB, "form");
        expect(shown().groups.map(({ id }) => id)).toEqual(groups);
        expect(placesIn("Collaborate")).toEqual(places);
        // A button of the user can go in there at once.
        state().showAgain(`${FORM}.Assign`);
        state().moveButton(buttonOf("R1"), { beside: `${FORM}.Assign`, side: "after" });
        const [preview, draft] = [shown(), draftNow()];
        expect(placesIn("Collaborate").slice(2, 4)).toEqual(["Assign", "R1"]);
        expect(await run(own(), draft)).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(world), LAB, "form"))).toEqual(asInApp(preview));
    });

    it("comes back with a group that was hidden as a whole", async () => {
        const { state, own, placesIn, shown, publishDraft, requests } = await open((ribbon) =>
            withParts(ribbon, hiddenGroup("Collaborate"), hiding(`${FORM}.Assign`)),
        );
        const hasGroup = () => shown().groups.some(({ id }) => id.endsWith(".Collaborate"));
        const asksForPicture = () => requests.some((url) => decodeURIComponent(url).includes("16_SSF.svg"));
        expect(asksForPicture()).toBe(false);
        state().showAgain(`${FORM}.Assign`);
        expect(hasGroup()).toBe(false);
        await publishDraft();
        const withGroupHidden = own();
        state().showAgain(`${FORM}.MainTab.Collaborate`);
        expect(placesIn("Collaborate").slice(1, 4)).toEqual(["QueueItemDetail", "Assign", "ViewHierarchy"]);
        // One of them has a picture of its own.
        expect(asksForPicture()).toBe(true);
        await publishDraft();
        expect(hasGroup()).toBe(true);
        // The way back, as the history offers it.
        state().replaceDraft(withGroupHidden);
        expect(hasGroup()).toBe(false);
        await publishDraft();
        expect(hasGroup()).toBe(false);
    });

    it("that has only been moved is not hidden", async () => {
        const { find, state, changes, placesIn, publishDraft } = await open((ribbon) =>
            withParts(without(ribbon, "cmdkit.lab.HideFlow"), ...moved(`${FORM}.Assign`)),
        );
        expect(find(`${FORM}.Assign`)).toMatchObject({ label: "Moved" });
        expect(find(`${FORM}.Assign`)).not.toHaveProperty("isHidden");
        // Without the own one, the hidden one is left.
        state().deleteButton({ id: `${FORM}.Assign`, action: `${FORM}.Assign.CustomAction` });
        expect(changes()).toHaveLength(1);
        expect(find(`${FORM}.Assign`)).toMatchObject({ label: "Assign", isHidden: true });
        state().showAgain(`${FORM}.Assign`);
        expect(find(`${FORM}.Assign`)).toMatchObject({ label: "Assign" });
        expect(placesIn("Collaborate").slice(1, 4)).toEqual(["QueueItemDetail", "Assign", "ViewHierarchy"]);
        await publishDraft();
    });

    it("stays with its group when the app goes on showing that although the published ribbon hides it", async () => {
        const { world, state, shown } = await openLab();
        const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.HideFlow")!;
        row.rdx = String(row.rdx).replace("SaveAndClose", "MainTab.Collaborate");
        await state().openTable(LAB, "form");
        expect(shown().groups.map(({ id }) => id)).toContain(`${FORM}.MainTab.Collaborate`);
    });

    it("stays when the app goes on showing it although the published ribbon hides it", async () => {
        const { world, state, find } = await openLab().then(async (lab) => {
            const row = lab.world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.HideFlow")!;
            row.rdx = String(row.rdx).replace("SaveAndClose", "Close");
            await lab.state().openTable(LAB, "form");
            return { ...lab, find: (id: string) => everyControl(lab.shown()).find((control) => control.id === id) };
        });
        expect(world.bars.Form).toBeDefined();
        expect(find(`${FORM}.Close`)).not.toHaveProperty("isHidden");
        state().showAgain(`${FORM}.Close`);
        expect(find(`${FORM}.Close`)).not.toHaveProperty("isHidden");
    });

    it("can be shown again after any other changes, which leaves nothing behind", async () => {
        const { state, shown, own, draft } = await open(undefined, "view");
        const ids = everyControl(shown())
            .map(({ id }) => id)
            .filter((id) => id.startsWith("Mscrm."));
        fc.assert(
            fc.property(fc.uniqueArray(fc.constantFrom(...ids), { minLength: 1, maxLength: 6 }), (chosen) => {
                const hidden = () => everyControl(shown()).flatMap(({ id, isHidden }) => (isHidden ? [id] : []));
                chosen.forEach((id) => state().hide(id));
                expect(new Set(hidden())).toEqual(new Set(chosen));
                [...chosen].sort().forEach((id) => state().showAgain(id));
                expect(hidden()).toEqual([]);
                expect(draft()).toEqual(own());
            }),
            { numRuns: 30 },
        );
    });
});

describe("a menu of Microsoft", () => {
    it("loses single entries, and goes with the last one", async () => {
        const { state, find, visibilityOf, publishDraft } = await open(undefined, "view");
        const entries = entriesIn(find(EXPORT)!);
        expect(entries.length).toBeGreaterThan(1);
        state().hide(entries[0]!.id);
        expect(visibilityOf(EXPORT)).toEqual({ visible: true });
        await publishDraft();
        expect(entriesIn(find(EXPORT)!).map(({ id, isHidden }) => [id, isHidden])).toEqual(entries.map(({ id }, index) => [id, index ? undefined : true]));
        for (const { id } of entries) state().hide(id);
        expect(visibilityOf(EXPORT)).toEqual({ visible: false, reason: { kind: "emptyMenu" } });
    });

    it("that is hidden is there with its entries, and comes back with them", async () => {
        const entry = EXPORT_MENU.controlid.replace(".Controls", "");
        const { find, state, publishDraft } = await open((ribbon) => withParts(ribbon, hiding(EXPORT)), "view");
        const menu = find(EXPORT)!;
        expect(menu.isHidden).toBe(true);
        const entries = entriesIn(menu).map(({ id }) => id);
        expect(entries.length).toBeGreaterThan(1);
        expect(new Set(entries).size).toBe(entries.length);
        state().showAgain(entry);
        await publishDraft();
        expect(entriesIn(find(EXPORT)!).map(({ id }) => id)).toEqual(entries);
    });

    it("takes own entries along when it is hidden", async () => {
        const { state, visibilityOf, find, publishDraft } = await open((ribbon) => withParts(ribbon, inExportMenu), "view");
        const entries = () => entriesIn(find(EXPORT)!).map(({ id }) => id);
        const before = entries();
        expect(before).toContain("own.Export.Button");
        state().hide(EXPORT);
        expect(visibilityOf(EXPORT)).toEqual({ visible: false, reason: { kind: "hiddenForAll" } });
        expect(entries()).toEqual(before);
        await publishDraft();
        expect(entries()).toEqual(before);
        state().showAgain(EXPORT);
        expect(entries()).toEqual(before);
        await publishDraft();
        expect(entries()).toEqual(before);
    });

    it("comes back without the entry that stands somewhere else now", async () => {
        const entry = `${EXPORT}.All`;
        const { state, shown, publishDraft } = await open((ribbon) => withParts(ribbon, hiding(EXPORT), ...moved(entry).map(inView)), "view");
        const labels = () => everyControl(shown()).flatMap(({ id, label }) => (id === entry ? [label] : []));
        expect(labels()).toEqual(["Moved"]);
        state().showAgain(EXPORT);
        expect(labels()).toEqual(["Moved"]);
        await publishDraft();
    });
});

it.each(["cmdkit.lab.HideFlow", "cmdkit.lab.R1.CustomAction"])("%s is there once when Dataverse has written it down twice", async (id) => {
    const { world, state, own, run, draft } = await openLab();
    const rows = world.tables.ribbondiffs!;
    // Seen on a real environment: two rows that only differ in how they spell the tab.
    const row = rows.find(({ diffid }) => diffid === id)!;
    row.tabid = "Mscrm.Form.{!EntityLogicalName}.MainTab";
    rows.push({ ...row, tabid: "Mscrm.Form.cmdkit_lab.MainTab" });
    await state().openTable(LAB, "form");
    expect(own().parts.filter((part) => part.id === id)).toHaveLength(1);
    expect(state().findings).toEqual(CLEAN);
    state().showAgain(SAVE_AND_CLOSE);
    expect(await run(own(), draft())).toEqual(PROVEN);
});

describe("what the hidden buttons look like", () => {
    const asksContact = (url: string) => decodeURIComponent(url).includes('"contact"');

    it("is only looked up where something is hidden, and once for every bar", async () => {
        const untouched = await openLab((ribbon) => without(ribbon, "cmdkit.lab.HideFlow"));
        expect(untouched.requests.filter(asksContact)).toEqual([]);
        const { state, requests } = await openLab();
        const asked = () => requests.filter(asksContact).length;
        expect(asked()).toBe(1);
        await state().selectLocation("view");
        expect(asked()).toBe(1);
        const both = await openLab((ribbon) => withParts(ribbon, hiding(EXPORT)));
        await both.state().selectLocation("view");
        await both.state().selectLocation("form");
        await both.state().selectLocation("view");
        expect(both.requests.filter(asksContact)).toHaveLength(2);
    });

    it("is tried again when it did not load, and holds nothing up", async () => {
        const lab = await openLab();
        const { state, shown } = lab;
        const inner = lab.client.getJson.bind(lab.client);
        let isBroken = true;
        lab.client.getJson = (url) => (isBroken && asksContact(url) ? Promise.reject(new Error("503")) : inner(url));
        await state().openTable(LAB, "form");
        const isKnown = () => everyControl(shown()).some(({ id }) => id === SAVE_AND_CLOSE);
        expect(isKnown()).toBe(false);
        expect(state()).toMatchObject({ own: { status: "ready" }, bar: { status: "ready" }, findings: CLEAN });
        isBroken = false;
        await state().selectLocation("form");
        expect(isKnown()).toBe(true);
    });

    it("leaves out what somebody has added to the other table or changed in it", async () => {
        const lab = await open((ribbon) => withParts(ribbon, hiding(EXPORT), hiding("Mscrm.HomepageGrid.cmdkit_lab.Edit")), "view");
        const { state, find, client } = lab;
        const entries = () => entriesIn(find(EXPORT)!).map(({ id }) => id);
        const before = entries();
        const inner = client.getJson.bind(client);
        client.getJson = async (url) => {
            const answer = (await inner(url)) as { Metadata: string };
            if (!asksContact(url)) return answer;
            const metadata = JSON.parse(answer.Metadata) as AppMetadata;
            const [ribbon] = metadata.Ribbons!;
            const controls = rawControls(metadata, "view").map(({ control }) => control);
            const raw = (id: string) => controls.find(({ Id }) => Id.endsWith(`.${id}`))!;
            Object.assign(raw("Edit"), { LabelText: "Kontakt bearbeiten", SolutionUniqueName: "Active" });
            raw("ExportToExcel").Menu!.MenuSection![0]!.Item!.Items!.push(
                { Id: "own.contact.ToSap", LabelText: "An SAP", SolutionUniqueName: "Active" },
                { Id: "vendor.contact.ToMail", LabelText: "An Mailverteiler", SolutionUniqueName: "Vendor" },
            );
            Object.assign(ribbon!.Commands!.contact![raw("ExportToExcel").Command!.split("|").at(-1)!]!, { SolutionUniqueName: "Active", EnableRules: [] });
            return { Metadata: JSON.stringify(metadata) };
        };
        await state().openTable(LAB, "view");
        expect(find("Mscrm.HomepageGrid.cmdkit_lab.Edit")).toBeUndefined();
        expect(entries()).toEqual(before);
        // Nobody knows what the command asks for in other tables.
        expect(find(EXPORT)!.conditions).toMatchObject([{ checks: [{ kind: "unexplained" }] }]);
    });

    it("counts only for the table that is open", async () => {
        const { state, hold, requests } = await openLab();
        const asked = () => requests.filter(asksContact).length;
        const before = asked();
        const release = hold('"contact"');
        const first = state().openTable(LAB, "form");
        await vi.waitFor(() => expect(asked()).toBe(before + 1));
        const second = state().openTable({ ...LAB, name: "account" }, "form");
        release();
        await Promise.all([first, second]);
        expect(state().originals).toEqual({});
    });
});
