/** Hiding buttons of Microsoft for everybody and showing them again, from the window to the app. */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { entriesIn, everyControl, loadAppBar, type AppBar, type AppMetadata } from "../../src/core/ribbon/appBar";
import type { BarLocation } from "../../src/core/ribbon/location";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { previewBar } from "../../src/core/ribbon/preview";
import { asInApp } from "../support/bars";
import { moved, withParts, without } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";
import { EXPORT_MENU, inExportMenu, LAB, PROVEN } from "../support/publishing";

const FORM = "Mscrm.Form.cmdkit_lab";
const EXPORT = "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel";
const SAVE_AND_CLOSE = `${FORM}.SaveAndClose`;
const CLEAN = { status: "ready", value: [] };

const hiding = (id: string) => `<HideCustomAction HideActionId="own.${id}.Hide" Location="${id}" />`;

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
        inApp: async (group: string) => keysOf(await loadAppBar(createFakeDataverseClient(lab.world), LAB, location), group),
        visibilityOf,
        /** Publishes the draft and takes it for the state of the environment. The app must then have what the preview has shown. */
        publishDraft: async () => {
            expect(lab.state().findings).toEqual(CLEAN);
            const [preview, draft] = [lab.shown(), lab.draft()];
            expect(await lab.run(lab.own(), draft)).toEqual(PROVEN);
            expect(asInApp(await loadAppBar(createFakeDataverseClient(lab.world), LAB, location))).toEqual(asInApp(preview));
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

    it("comes back with its group, which the app does not have while it is empty", async () => {
        const { state, shown, placesIn, publishDraft, world } = await open();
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
    });

    it("that has only been moved is not hidden", async () => {
        const { find, state, changes } = await open((ribbon) => withParts(ribbon, ...moved(`${FORM}.Assign`)));
        expect(find(`${FORM}.Assign`)).toMatchObject({ label: "Moved" });
        expect(find(`${FORM}.Assign`)).not.toHaveProperty("isHidden");
        // Without the own one, the hidden one is left.
        state().deleteButton({ id: `${FORM}.Assign`, action: `${FORM}.Assign.CustomAction` });
        expect(changes()).toHaveLength(1);
        expect(find(`${FORM}.Assign`)).toMatchObject({ label: "Assign", isHidden: true });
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
        const { state, visibilityOf, find } = await open((ribbon) => withParts(ribbon, inExportMenu), "view");
        state().hide(EXPORT);
        expect(visibilityOf(EXPORT)).toEqual({ visible: false, reason: { kind: "hiddenForAll" } });
        expect(entriesIn(find(EXPORT)!).map(({ id }) => id)).toContain("own.Export.Button");
    });
});

describe("what the hidden buttons look like", () => {
    const asksContact = (url: string) => decodeURIComponent(url).includes('"contact"');

    it("is only looked up where something is hidden, and once", async () => {
        const { state, requests } = await openLab();
        const asked = () => requests.filter(asksContact).length;
        expect(asked()).toBe(1);
        await state().selectLocation("view");
        await state().selectLocation("form");
        expect(asked()).toBe(1);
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

    it("counts only for the table that is open", async () => {
        const { state, hold } = await openLab((ribbon) => without(ribbon, "own."));
        const release = hold('"contact"');
        const first = state().openTable(LAB, "form");
        const second = state().openTable({ ...LAB, name: "account" }, "form");
        release();
        await Promise.all([first, second]);
        expect(state().originals).toEqual({});
    });
});
