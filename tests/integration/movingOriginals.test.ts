/** Moving buttons of Microsoft, from the window to the app, and the way back. How the app takes it was measured on a real environment. */
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl, everyList, loadAppData, rawControls, ribbonId, type AppBar } from "../../src/core/ribbon/appBar";
import { groupChanges } from "../../src/core/ribbon/changeGroups";
import { sameBar, type BarLocation } from "../../src/core/ribbon/location";
import { iconOf } from "../../src/core/ribbon/icon";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { ownButtons, type OwnButton } from "../../src/core/ribbon/ownButtons";
import { ownChains } from "../../src/core/ribbon/ownChains";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import type { Place } from "../../src/core/ribbon/placing";
import { WHOLE_APP } from "../../src/core/ribbon/wholeApp";
import { asInApp } from "../support/bars";
import { menu, placedIn, withParts } from "../support/drafts";
import { openLab } from "../support/openLab";
import { inExportMenu, LAB, PROVEN } from "../support/publishing";

const onForm = (key: string) => `Mscrm.Form.cmdkit_lab.${key}`;
const inView = (key: string) => `Mscrm.HomepageGrid.cmdkit_lab.${key}`;
const DEACTIVATE = onForm("Deactivate");
const EXCEL = inView("ExportToExcel");

async function open(location: BarLocation = "form", prepare?: (ribbon: OwnRibbon) => OwnRibbon, setUp?: (world: FakeWorld) => void) {
    const lab = await openLab(prepare, location, setUp);
    const find = (id: string) => everyControl(lab.shown()).find((control) => control.id === id);
    const isHere = (button: OwnButton) => button.list !== null && sameBar(button.location, lab.state().location);
    const nameOf = (id: string) => ({ id, action: ownButtons(lab.draft()).find((button) => button.id === id && isHere(button))?.action ?? null });
    const idsIn = (id: string) =>
        everyList(lab.shown())
            .find((list) => list.controls.some((control) => control.id === id))!
            .controls.map((control) => control.id);
    return {
        ...lab,
        find,
        nameOf,
        idsIn,
        move: (id: string, place: Place) => lab.state().moveButton(nameOf(id), place),
        leave: (id: string, isShown: boolean) => lab.state().leaveOwnVersion({ id, action: nameOf(id).action! }, isShown),
        /** Everything the app has of each button but its place, its number and whose it is. */
        inApp: async () => {
            const data = await loadAppData(createFakeDataverseClient(lab.world), LAB.name, location);
            const plain = rawControls(data, location).map(({ control: { Menu, ...control } }) => [
                ribbonId(control.Id),
                {
                    ...control,
                    Id: "",
                    Command: "",
                    PopulateQueryCommand: "",
                    commands: [control.Command, control.PopulateQueryCommand].map((each = "") => ribbonId(each)),
                    Sequence: "",
                    SolutionUniqueName: "",
                    isMenu: Boolean(Menu?.MenuSection?.length),
                },
            ]);
            return Object.fromEntries(plain) as Record<string, object>;
        },
        /**
         * Publishes the draft; the app must then have what the preview has shown, and the window goes on from there.
         * @param unseen The actions and hidden places whose change nobody can tell from the app.
         */
        arrives: async (unseen: string[] = []) => {
            expect(lab.state().findings).toEqual({ status: "ready", value: [] });
            const [preview, draft] = [lab.shown(), lab.draft()];
            const app = { ...PROVEN.proof.app, unseen: unseen.map((id) => ({ kind: id.endsWith(".Hide") ? "HideCustomAction" : "CustomAction", id })) };
            expect(await lab.run(lab.own(), draft)).toEqual({ ...PROVEN, proof: { ...PROVEN.proof, app } });
            expect(asInApp(await loadBar(createFakeDataverseClient(lab.world), LAB, location))).toEqual(asInApp(preview));
            lab.state().settle(LAB, draft);
            await lab.state().openTable(LAB, location);
        },
    };
}

describe("a button of Microsoft", () => {
    it.each([
        ["within its group", { beside: onForm("Save"), side: "before" }],
        ["behind an own one", { beside: "cmdkit.lab.R3.Button", side: "after" }],
        ["into another group", { beside: onForm("Assign"), side: "before" }],
    ] as Array<[string, Extract<Place, { beside: string }>]>)("moves %s and stays the same otherwise", async (_, place) => {
        const { state, move, find, idsIn, inApp, arrives, own, draft } = await open();
        const [before, control] = [await inApp(), find(DEACTIVATE)!];
        move(DEACTIVATE, place);
        const ids = idsIn(place.beside);
        expect(ids[ids.indexOf(place.beside) + (place.side === "before" ? -1 : 1)]).toBe(DEACTIVATE);
        expect(find(DEACTIVATE)).toMatchObject({ label: "Deactivate", icon: control.icon, conditions: control.conditions, command: control.command });
        expect(state().edits!.past).toHaveLength(1);
        expect(groupChanges(own(), draft())).toMatchObject([{ button: { id: DEACTIVATE }, facts: [{ kind: "moved" }], changes: [{}, {}] }]);
        await arrives();
        expect(await inApp()).toEqual(before);
        expect(idsIn(place.beside)).toEqual(ids);
    });

    it("can go on from there, and comes back to where it was", async () => {
        const { move, leave, idsIn, find, changes, shown, arrives } = await open();
        const before = asInApp(shown());
        move(DEACTIVATE, { beside: onForm("Save"), side: "before" });
        move(DEACTIVATE, { beside: onForm("Save"), side: "after" });
        expect(idsIn(DEACTIVATE).slice(0, 2)).toEqual([onForm("Save"), DEACTIVATE]);
        leave(DEACTIVATE, true);
        expect(changes()).toEqual([]);

        move(DEACTIVATE, { beside: onForm("Save"), side: "before" });
        await arrives();
        move(DEACTIVATE, { beside: onForm("Assign"), side: "after" });
        expect(changes()).toHaveLength(1);
        leave(DEACTIVATE, true);
        expect(find(DEACTIVATE)).toMatchObject({ label: "Deactivate" });
        await arrives();
        expect(asInApp(shown())).toEqual(before);
    });

    it("is hidden for everybody without its copy, and shown again in its own place", async () => {
        const { state, move, leave, find, shown, arrives, inApp } = await open();
        const before = asInApp(shown());
        move(DEACTIVATE, { beside: onForm("Save"), side: "before" });
        leave(DEACTIVATE, false);
        await arrives();
        expect(await inApp()).not.toHaveProperty([DEACTIVATE]);
        expect(find(DEACTIVATE)).toMatchObject({ isHidden: true });
        state().showAgain(DEACTIVATE);
        await arrives();
        expect(asInApp(shown())).toEqual(before);
    });

    it.each(["comes back", "is hidden"])("leaves a move in the form alone when it %s in the view", async (what) => {
        const { state, move, leave, orderIn } = await open("form");
        move("cmdkit.lab.R1.Button", { beside: onForm("Save"), side: "before" });
        const moved = orderIn("Save");
        await state().selectLocation("view");
        move(EXCEL, { beside: inView("RunReport"), side: "before" });
        leave(EXCEL, what === "comes back");
        await state().selectLocation("form");
        expect(orderIn("Save")).toEqual(moved);
        expect(moved[0]).toBe("R1");
    });

    describe("next to a group of an installed solution, whose id does not tell the bar", () => {
        const VENDOR = "vendor.Group.Controls";
        const install = (world: FakeWorld) => {
            world.bars.Form = JSON.parse(JSON.stringify(world.bars.Form).replaceAll(onForm("MainTab.Collaborate.Controls"), VENDOR));
            world.tables.ribbontabtocommandmaps!.push({ ismanaged: true, controlid: VENDOR, entity: LAB.name });
        };
        const listOf = ({ shown }: { shown: () => AppBar }, list: string) =>
            everyList(shown())
                .find(({ id }) => id === list)!
                .controls.map(({ id }) => id);

        it("leaves the order in there alone when it comes back in the view", async () => {
            const lab = await open("form", (ribbon) => withParts(ribbon, placedIn(VENDOR, "own.A", 1), placedIn(VENDOR, "own.B", 3)), install);
            lab.move("own.B", { beside: "own.A", side: "before" });
            const moved = listOf(lab, VENDOR);
            expect(moved.indexOf("own.B")).toBe(moved.indexOf("own.A") - 1);
            await lab.state().selectLocation("view");
            lab.move(EXCEL, { beside: inView("RunReport"), side: "before" });
            lab.leave(EXCEL, true);
            await lab.state().selectLocation("form");
            expect(listOf(lab, VENDOR)).toEqual(moved);
        });

        it("leaves the view alone when it comes back from there", async () => {
            const lab = await open("view", undefined, install);
            const checker = "AccessChecker.OpenDialog.cmdkit_lab.Button";
            lab.move("cmdkit.lab.V2.Button", { beside: "cmdkit.lab.V1.Button", side: "before" });
            const moved = lab.idsIn("cmdkit.lab.V1.Button");
            await lab.state().selectLocation("form");
            lab.move(checker, { into: VENDOR });
            expect(ownButtons(lab.draft()).find(({ id }) => id === checker)!.location).toBeNull();
            lab.leave(checker, true);
            await lab.state().selectLocation("view");
            expect(lab.idsIn("cmdkit.lab.V1.Button")).toEqual(moved);
        });
    });

    it("stays as it is when it cannot move or stands there already", async () => {
        const { state, move, changes, idsIn } = await open();
        const next = idsIn(DEACTIVATE)[idsIn(DEACTIVATE).indexOf(DEACTIVATE) + 1]!;
        move(DEACTIVATE, { beside: next, side: "before" });
        move("cmdkit_mod.none", { beside: next, side: "before" });
        // It is hidden for everybody.
        move(onForm("SaveAndClose"), { beside: next, side: "before" });
        expect(changes()).toEqual([]);
        expect(state().edits).toBeNull();
    });

    it("takes the icon along that it was given before", async () => {
        const { state, move, find, arrives, draft } = await open();
        state().setImage({ id: DEACTIVATE, action: null, written: find(DEACTIVATE)!.written }, "Add");
        await arrives();
        move(DEACTIVATE, { beside: onForm("Save"), side: "before" });
        expect(ownButtons(draft()).filter(({ id }) => id === DEACTIVATE)).toHaveLength(1);
        expect(find(DEACTIVATE)).toMatchObject({ icon: { kind: "image", file: "Add" }, label: "Deactivate" });
        await arrives();
    });

    it("moves too when another tool has written it anew in its place", async () => {
        const changed = `<CustomAction Id="other.Deactivate" Location="${DEACTIVATE}" Sequence="60"><CommandUIDefinition><Button Id="${DEACTIVATE}" Command="Mscrm.Form.Deactivate" LabelText="Stop" Sequence="60" /></CommandUIDefinition></CustomAction>`;
        const { move, find, idsIn, arrives } = await open("form", (ribbon) => withParts(ribbon, changed));
        move(DEACTIVATE, { beside: onForm("Save"), side: "before" });
        expect(idsIn(DEACTIVATE)[0]).toBe(DEACTIVATE);
        expect(find(DEACTIVATE)).toMatchObject({ label: "Stop" });
        await arrives();
    });

    it("reads like Microsoft's among the own ones", async () => {
        const { move, draft, shown } = await open();
        move(DEACTIVATE, { beside: onForm("Save"), side: "before" });
        const chain = ownChains(draft(), shown()).find(({ button }) => button.id === DEACTIVATE)!;
        expect(chain.button.label).toBe("Deactivate");
        expect(chain.explained).toBe(true);
        expect(chain.conditions.map(({ id }) => id)).toContain("Mscrm.PrimaryIsActive");
    });
});

describe("a menu of Microsoft", () => {
    it.each([
        ["with its entries", EXCEL],
        ["that the app fills by itself", inView("WordTemplate")],
        ["with menus in it", inView("Flows.RefreshCommandBar.Flows")],
    ])("%s moves as a whole", async (_, id) => {
        const { move, idsIn, find, inApp, arrives } = await open("view");
        const [before, entries] = [await inApp(), find(id)!.menu];
        move(id, { beside: inView("NewRecord"), side: "before" });
        expect(idsIn(id)[0]).toBe(id);
        const plain = (menu: typeof entries) => JSON.parse(JSON.stringify(menu, (key, value: unknown) => (key === "written" ? undefined : value))) as unknown;
        expect(plain(find(id)!.menu)).toEqual(plain(entries));
        await arrives();
        expect(await inApp()).toEqual(before);
    });

    it("keeps the own entries, wherever it goes", async () => {
        const { move, leave, idsIn, find, arrives, shown } = await open("view", (ribbon) => withParts(ribbon, inExportMenu));
        const before = asInApp(shown());
        const entries = () => find(EXCEL)!.menu![0]!.controls.map(({ id }) => id);
        const [first] = entries();
        expect(entries()).toContain("own.Export.Button");
        move(EXCEL, { beside: inView("NewRecord"), side: "before" });
        expect(entries()).toContain("own.Export.Button");
        await arrives();
        // Among Microsoft's, its number no longer counts: the menu is written by the ribbon now.
        move("own.Export.Button", { beside: first!, side: "before" });
        move("cmdkit.lab.V1.Button", { beside: first!, side: "after" });
        expect(entries().slice(0, 3)).toEqual(["own.Export.Button", first, "cmdkit.lab.V1.Button"]);
        await arrives();
        leave(EXCEL, true);
        expect(idsIn(EXCEL)[0]).not.toBe(EXCEL);
        expect(entries()).toEqual(expect.arrayContaining(["own.Export.Button", "cmdkit.lab.V1.Button", first]));
        // They are the same ones, only written elsewhere.
        await arrives(["own.Export.CustomAction", "cmdkit.lab.V1.CustomAction"]);
        expect(entries()).toHaveLength(before.groups.flatMap(({ list }) => list.controls).find(({ id }) => id === EXCEL)!.menu![0]!.controls.length + 1);
    });

    it("leaves out what is hidden in it, and has it again when it comes back", async () => {
        const entry = inView("StaticWorksheetAll");
        const { state, move, leave, find, arrives, changes } = await open("view");
        state().hide(entry);
        move(EXCEL, { beside: inView("NewRecord"), side: "before" });
        expect(find(EXCEL)!.menu![0]!.controls.map(({ id }) => id)).not.toContain(entry);
        await arrives();
        leave(EXCEL, true);
        state().showAgain(entry);
        await arrives();
        expect(find(EXCEL)!.menu![0]!.controls.map(({ id }) => id)).toContain(entry);
        expect(changes()).toEqual([]);
    });

    it("lets one of its entries move, also out of it", async () => {
        const entry = inView("StaticWorksheetAll");
        const { move, find, idsIn, arrives } = await open("view");
        const [first] = find(EXCEL)!.menu![0]!.controls;
        move(entry, { beside: first!.id, side: "before" });
        expect(idsIn(first!.id)[0]).toBe(entry);
        await arrives();
        move(entry, { beside: inView("NewRecord"), side: "before" });
        expect(idsIn(inView("NewRecord")).slice(0, 2)).toEqual([entry, inView("NewRecord")]);
        await arrives();
    });
});

describe("the original of a moved button", () => {
    const FIRST = { beside: inView("NewRecord"), side: "before" } as const;
    const hides = (draft: OwnRibbon) => draft.parts.filter(({ xml }) => xml.name === "HideCustomAction" && xml.attributes.Location?.includes("HomepageGrid"));

    const ownMenu = menu("own.Extra", "A")
        .replace("Mscrm.Form.cmdkit_lab.MainTab.Save", inView("MainTab.Management"))
        .replaceAll("cmdkit.lab.R1", "cmdkit.lab.V1");

    it.each([
        ["published before", true],
        ["not published yet", false],
    ])("is hidden once when the button goes on into another menu, %s", async (_, isPublished) => {
        const button = inView("Edit");
        const { draft, find, move, arrives } = await open("view", (ribbon) => withParts(ribbon, ownMenu));
        move(button, FIRST);
        if (isPublished) await arrives();
        const [list] = find("own.Extra.Menu")!.menu!;
        move(button, { into: list!.id });
        expect(find("own.Extra.Menu")!.menu![0]!.controls.map(({ id }) => id)).toContain(button);
        expect(hides(draft())).toHaveLength(1);
        await arrives();
    });

    it("is hidden once when an entry goes back into its moved menu", async () => {
        const entry = inView("StaticWorksheetAll");
        const { draft, find, move, arrives } = await open("view");
        move(EXCEL, FIRST);
        move(entry, FIRST);
        await arrives([`cmdkit.${entry}.Hide`]);
        move(entry, { into: find(EXCEL)!.menu![0]!.id });
        expect(find(EXCEL)!.menu![0]!.controls.at(-1)!.id).toBe(entry);
        expect(hides(draft())).toHaveLength(2);
        await arrives();
    });
});

describe("an entry of a menu of Microsoft", () => {
    const ENTRY = inView("StaticWorksheetAll");
    const FIRST = { beside: inView("NewRecord"), side: "before" } as const;
    /** With a way to publish after each step, or only at the end. */
    async function openMenu(isEach: boolean) {
        const lab = await open("view");
        const entries = () => lab.find(EXCEL)!.menu![0]!.controls.flatMap(({ id, isHidden }) => (isHidden ? [] : [id]));
        const places = () => everyControl(lab.shown()).filter(({ id, isHidden }) => id === ENTRY && !isHidden).length;
        /** Where the menu is hidden already, the app does not name what is hidden in it. */
        const unnamed = [`cmdkit.${ENTRY}.Hide`];
        return { ...lab, unnamed, entries, places, before: asInApp(lab.shown()), old: entries(), step: () => (isEach ? lab.arrives() : Promise.resolve()) };
    }

    describe.each([
        ["published step by step", true],
        ["published at the end", false],
    ])("%s", (_, isEach) => {
        it("stays where the user has put it when its menu goes back, and then goes back itself", async () => {
            const { move, leave, unnamed, step, arrives, entries, places, old, before, shown, idsIn } = await openMenu(isEach);
            move(EXCEL, FIRST);
            await step();
            move(ENTRY, FIRST);
            if (isEach) await arrives(unnamed);
            leave(EXCEL, true);
            await arrives();
            expect([places(), entries()]).toEqual([1, old.filter((id) => id !== ENTRY)]);
            expect(idsIn(ENTRY)).toContain(FIRST.beside);
            leave(ENTRY, true);
            await arrives();
            expect(asInApp(shown())).toEqual(before);
        });

        it("goes back into its menu, also when that stands elsewhere now", async () => {
            const { state, nameOf, find, move, leave, step, arrives, entries, places, old, before, shown, changes } = await openMenu(isEach);
            move(ENTRY, FIRST);
            await step();
            move(EXCEL, FIRST);
            if (!isEach) state().setText({ id: ENTRY, action: nameOf(ENTRY).action! }, { attribute: "LabelText", language: null }, "Other");
            await step();
            leave(ENTRY, true);
            expect(find(ENTRY)).toMatchObject({ label: "Static Worksheet" });
            expect([places(), entries()]).toEqual([1, old]);
            await arrives();
            expect(entries()).toEqual(old);
            leave(EXCEL, true);
            await arrives();
            expect(asInApp(shown())).toEqual(before);
            if (!isEach) expect(changes()).toEqual([]);
        });

        it("is hidden for everybody when it goes out of a moved menu, which the changes say", async () => {
            const { state, own, draft, move, leave, unnamed, step, arrives, entries, places, old, before, shown } = await openMenu(isEach);
            move(EXCEL, FIRST);
            await step();
            leave(ENTRY, false);
            expect([places(), entries()]).toEqual([0, old.filter((id) => id !== ENTRY)]);
            const parts = groupChanges(own(), draft()).filter(({ changes }) => changes.some(({ part }) => part.id.endsWith(`${ENTRY}.Hide`)));
            expect(parts).toHaveLength(1);
            if (isEach) expect(parts[0]!.facts).toMatchObject([{ kind: "hidden", button: { id: ENTRY } }]);
            await arrives(unnamed);
            leave(EXCEL, true);
            await arrives();
            expect(places()).toBe(0);
            state().showAgain(ENTRY);
            await arrives();
            expect(asInApp(shown())).toEqual(before);
        });
    });

    it("comes back into its moved menu as long as it is known how it is written", async () => {
        const { state, move, arrives, entries, old } = await openMenu(false);
        state().hide(ENTRY);
        move(EXCEL, FIRST);
        expect(entries()).not.toContain(ENTRY);
        state().showAgain(ENTRY);
        expect(entries()).toEqual(old);
        await arrives();
        expect(entries()).toEqual(old);
    });

    it("waits for the original of its menu when only that knows how it is written", async () => {
        const { state, move, leave, arrives, entries, old, changes, draft } = await openMenu(true);
        state().hide(ENTRY);
        await arrives();
        move(EXCEL, FIRST);
        await arrives();
        expect(state().withShown(ENTRY)).toBeNull();
        state().showAgain(ENTRY);
        expect(changes()).toEqual([]);
        leave(EXCEL, true);
        expect(state().withShown(ENTRY)).not.toEqual(draft());
        state().showAgain(ENTRY);
        await arrives();
        expect(entries()).toEqual(old);
    });

    it("leaves the one of the subgrid with the same id alone, which has to stay in its menu", async () => {
        const { state, move, arrives } = await openMenu(false);
        move(ENTRY, FIRST);
        await arrives();
        const [MENU, NEW] = ["ExportToExcel", "NewRecord"].map((key) => `Mscrm.SubGrid.cmdkit_lab.${key}`) as [string, string];
        const lab = await open("subgrid");
        const entries = () => lab.find(MENU)!.menu![0]!.controls.map(({ id, isHidden }) => [id, isHidden]);
        const before = entries();
        expect(before).toContainEqual([ENTRY, undefined]);
        lab.state().hide(ENTRY);
        lab.move(ENTRY, { beside: NEW, side: "before" });
        expect(lab.changes()).toEqual([]);
        lab.move(MENU, { beside: NEW, side: "before" });
        lab.move(ENTRY, { beside: NEW, side: "before" });
        lab.leave(ENTRY, false);
        expect(entries()).toEqual(before);
        await lab.arrives();
        lab.leave(MENU, true);
        await lab.arrives();
        expect(entries()).toEqual(before);
        expect(state().own.status).toBe("ready");
    });

    describe("whose id the subgrid has too, while both menus have moved", () => {
        const [MENU, NEW] = ["ExportToExcel", "NewRecord"].map((key) => `Mscrm.SubGrid.cmdkit_lab.${key}`) as [string, string];
        async function openBoth() {
            const lab = await openMenu(false);
            const inView = { id: ENTRY, action: null, written: lab.find(ENTRY)!.written! };
            lab.state().setImage(inView, "Add");
            /** Does something in the subgrid, and tells the entries of the menu there. */
            const inSubgrid = async (change = () => {}) => {
                await lab.state().selectLocation("subgrid");
                change();
                const entries = lab.find(MENU)!.menu![0]!.controls.map(({ id, label, icon }) => [id, label, icon]);
                await lab.state().selectLocation("view");
                return entries;
            };
            const original = await inSubgrid();
            const before = await inSubgrid(() => {
                lab.move(MENU, { beside: NEW, side: "before" });
                lab.state().setText({ id: ENTRY, action: lab.nameOf(ENTRY).action! }, { attribute: "LabelText", language: null }, "Mine");
            });
            expect(before).toContainEqual([ENTRY, "Mine", lab.find(EXCEL)!.icon]);
            expect(lab.find(ENTRY)!.icon).toEqual(iconOf("Add"));
            lab.move(EXCEL, FIRST);
            return { ...lab, original, inSubgrid, inBoth: [before, lab.old] };
        }

        it("comes back into the one of the view", async () => {
            const { state, move, leave, arrives, inSubgrid, inBoth, entries, places } = await openBoth();
            leave(ENTRY, false);
            state().showAgain(ENTRY);
            expect([await inSubgrid(), entries()]).toEqual(inBoth);
            move(ENTRY, FIRST);
            leave(ENTRY, true);
            expect([await inSubgrid(), entries(), places()]).toEqual([...inBoth, 1]);
            await arrives();
            expect([await inSubgrid(), entries(), places()]).toEqual([...inBoth, 1]);
        });

        it("stands once in the subgrid when the menu there goes back", async () => {
            const { own, draft, move, leave, unnamed, arrives, original, inSubgrid, idsIn } = await openBoth();
            move(ENTRY, FIRST);
            await arrives(unnamed);
            expect(await inSubgrid(() => leave(MENU, true))).toEqual(original);
            expect(groupChanges(own(), draft())).toMatchObject([{ facts: [{ kind: "original", button: { id: MENU } }] }]);
            await arrives();
            expect(await inSubgrid()).toEqual(original);
            expect(idsIn(ENTRY)).toContain(FIRST.beside);
        });
    });

    it("is hidden in the view only, also when its menu in the subgrid has moved", async () => {
        const lab = await open("subgrid");
        lab.move("Mscrm.SubGrid.cmdkit_lab.ExportToExcel", { beside: "Mscrm.SubGrid.cmdkit_lab.NewRecord", side: "before" });
        await lab.arrives();
        await lab.state().selectLocation("view");
        lab.state().hide(ENTRY);
        expect(lab.find(ENTRY)).toMatchObject({ isHidden: true });
        await lab.state().selectLocation("subgrid");
        expect(lab.find(ENTRY)).not.toHaveProperty("isHidden");
    });

    it("stays in its moved menu until it is known whether it is one of the user", async () => {
        const { state, hold, find, draft, move, arrives, changes } = await open("view", (ribbon) => withParts(ribbon, inExportMenu));
        const OWN = "own.Export.Button";
        move(EXCEL, FIRST);
        move(OWN, { beside: ENTRY, side: "before" });
        expect(ownButtons(draft()).find(({ id }) => id === OWN)).toMatchObject({ isInline: true });
        await arrives();
        const release = hold("ribbontabtocommandmaps");
        const opening = state().openTable(LAB, "view");
        await vi.waitFor(() => expect([state().own.status, state().bar.status]).toEqual(["ready", "ready"]));
        expect(state().surroundings).toBeNull();
        move(OWN, FIRST);
        expect(changes()).toEqual([]);
        release();
        await opening;
        await vi.waitFor(() => expect(state().surroundings).not.toBeNull());
        move(OWN, FIRST);
        expect(find(EXCEL)!.menu![0]!.controls.map(({ id }) => id)).not.toContain(OWN);
        expect(changes().filter(({ kind }) => kind === "HideCustomAction")).toEqual([]);
    });

    it("stays in its menu with an own one whose action comes early", async () => {
        const early = inExportMenu.replace(/Sequence="\d+"/, 'Sequence="0"');
        const { move, find, arrives } = await open("view", (ribbon) => withParts(ribbon, early));
        const before = find(EXCEL)!.menu![0]!.controls.map(({ id }) => id);
        move(EXCEL, FIRST);
        expect(find(EXCEL)!.menu![0]!.controls.map(({ id }) => id)).toEqual(before);
        await arrives(["own.Export.CustomAction"]);
    });
});

it("nothing at the very top moves", async () => {
    const { state, shown, draft } = await openLab();
    await state().openTable({ ...WHOLE_APP, displayName: "Whole app" }, "top");
    const [first, second] = everyControl(shown()).map(({ id }) => id);
    expect(state().withMoved({ id: first!, action: null }, { beside: second!, side: "after" })).toBe(draft());
});
