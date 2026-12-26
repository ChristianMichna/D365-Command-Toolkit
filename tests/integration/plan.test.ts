/** What an AI gets when it has a plan checked: what the ribbon would be with it, or everything that is wrong with the plan. */
import { afterEach, describe, expect, it } from "vitest";
import type { PlanReport } from "../../src/core/agent/checkPlan";
import { call, connect, disconnect, read, resultOf, store, withoutBar } from "../support/agent";
import { menu, moved, placedIn } from "../support/drafts";

const TARGET = { solution: "cmdkit_lab", table: "cmdkit_lab" };
const R1 = "cmdkit.lab.R1.Button";
const R3 = "cmdkit.lab.R3.Button";
const F1 = "cmdkit.lab.F1.Button";
const SAVE = "Mscrm.Form.cmdkit_lab.Save";
const ACTIVATE = "Mscrm.Form.cmdkit_lab.Activate";
const SAVE_AND_CLOSE = "Mscrm.Form.cmdkit_lab.SaveAndClose";
const EXPORT = "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel";
const hello = { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" };

type Input = Record<string, unknown>;

async function check(changes: Input[], more: Input = {}): Promise<PlanReport> {
    const { version } = await read({ table: "cmdkit_lab" });
    return (await resultOf({ action: "check", ...TARGET, version, changes, ...more })) as PlanReport;
}
async function after(changes: Input[], more?: Input) {
    const report = await check(changes, more);
    if (!report.valid) throw new Error(JSON.stringify(report.problems));
    const { ownButtons, bar, problems, hidden } = report.after;
    expect(problems).toEqual([]);
    return { ...report, hidden, order: bar?.map(({ label }) => label), find: (id: string | undefined) => ownButtons.find((button) => button.id === id) };
}
async function problemsOf(changes: Input[], more?: Input) {
    const report = await check(changes, more);
    return report.valid ? [] : report.problems;
}

afterEach(disconnect);

describe("a plan for the bar at the very top of every app", () => {
    const TOP = { solution: "cmdkit_lab", bar: "top" };
    const TEAMS = "Mscrm.TeamsChatCommandButton";
    const checkTop = async (changes: Input[], more: Input = {}) => {
        const { version } = await read(TOP);
        return (await resultOf({ action: "check", ...TOP, version, changes, ...more })) as PlanReport;
    };

    it("finds the bar without a table, and builds a button and a menu there", async () => {
        connect();
        expect(await read({ bar: "top" })).toMatchObject({ table: null, ownButtons: [], bar: [{ label: "Copilot" }, { id: TEAMS }], problems: [] });
        const report = await checkTop([
            { do: "addButton", name: "help", label: "Help desk" },
            { do: "setIcon", button: "help", icon: "Phone" },
            { do: "setAction", button: "help", action: { kind: "url", address: "https://example.com" } },
            { do: "addCondition", button: "help", condition: { kind: "formState", state: "Existing" } },
            { do: "addButton", name: "more", label: "More", menu: true, place: { before: "help" } },
            { do: "addButton", name: "entry", label: "Entry", place: { into: "more" } },
            { do: "setAction", button: "entry", action: hello },
            { do: "hide", button: TEAMS },
        ]);
        if (!report.valid) throw new Error(JSON.stringify(report.problems));
        const { table, bar, ownButtons, problems } = report.after;
        expect({ table, problems }).toEqual({ table: null, problems: [] });
        expect(bar).toMatchObject([{ label: "More", entries: [{ label: "Entry" }] }, { label: "Help desk" }, { label: "Copilot" }]);
        // Dataverse has no modern commands there.
        expect(JSON.stringify(bar)).not.toContain('"modern"');
        expect(ownButtons.find(({ id }) => id === report.newButtons.help)).toMatchObject({ bar: "top", click: [{ kind: "url" }] });
    });

    it("refuses what cannot work there", async () => {
        connect();
        const add = { do: "addButton", name: "new", label: "New" };
        const asks = (condition: Input): Input[] => [add, { do: "addCondition", button: "new", condition }];
        const problemOf = async (changes: Input[]) => {
            const report = await checkTop(changes);
            return report.valid ? null : report.problems.map(({ problem }) => problem).join();
        };
        const nothing = "no selected rows and no record whose columns";
        expect(await problemOf(asks({ kind: "selection", minimum: 1 }))).toContain(nothing);
        expect(await problemOf(asks({ kind: "value", column: "cmdkit_kind", value: "2" }))).toContain(nothing);
        expect(await problemOf(asks({ kind: "privilege", privilege: "Write" }))).toContain("must name a table");
        expect(await problemOf(asks({ kind: "privilege", privilege: "Write", table: "cmdkit_lab" }))).toBeNull();
        for (const value of ["SelectedControlSelectedItemIds", "PrimaryControl"]) {
            const asksWith = { ...hello, parameters: [{ element: "CrmParameter", value }] };
            const isEmpty = `At the very top "${value}" is always empty`;
            expect(await problemOf([add, { do: "setAction", button: "new", action: asksWith }])).toContain(isEmpty);
            expect(await problemOf(asks(asksWith))).toContain(isEmpty);
        }
        expect(await problemOf([{ ...add, onlyInApp: "Sales" }])).toContain("Every app shows a button of the ribbon");
        expect(await call({ action: "read", bar: "top", table: "cmdkit_lab" })).toEqual({
            status: "error",
            error: "The bar at the very top belongs to no table. Leave table out.",
        });
        // The tool keeps it under the name "null", which stands for no bar of a table.
        const plan = { solution: "cmdkit_lab", version: "1", summary: "New", changes: [add] };
        for (const action of ["read", "check", "propose"])
            for (const bar of [{}, { bar: "form" }, { bar: "view" }])
                expect(await call({ action, ...plan, table: "null", ...bar })).toEqual({
                    status: "error",
                    error: 'There is no table "null". For the bar at the very top set bar to "top" and leave table out.',
                });
    });
});

describe("a plan of an AI", () => {
    it("changes own modern commands like any other button, but not those of others", async () => {
        const modern = "cmdkit_mod.C2!cmdkit_lab!0";
        const ofOthers = "cmdkit_mod.C1!cmdkit_lab!0";
        connect((world) => void (world.tables.appactions!.find(({ uniquename }) => uniquename === ofOthers)!.ismanaged = true));
        const { bar } = await read({ table: "cmdkit_lab" });
        expect(bar!.find(({ id }) => id === modern)).toEqual({ id: modern, label: "Modern C2", isOwn: true, modern: { onlyInApp: null } });
        expect(bar!.find(({ id }) => id === ofOthers)).toMatchObject({ isOwn: false });
        const { order } = await after([{ do: "moveButton", button: R3, place: { after: "cmdkit_mod.D1!cmdkit_lab!0" } }]);
        expect(order!.at(order!.indexOf("Drei") - 1)).toBe("Modern D1");
        const canRun = { ...hello, functionName: "cmdkit.canRun" };
        const { find } = await after([
            { do: "setText", button: modern, text: "label", value: "Other" },
            { do: "setAction", button: modern, at: 0, action: canRun },
            { do: "addCondition", button: modern, condition: { kind: "value", column: "cmdkit_kind", value: "2" } },
        ]);
        expect(find(modern)).toMatchObject({ texts: { label: [{ language: null, text: "Other" }] }, click: [canRun] });
        const changes = (button: string): Input[] => [
            { do: "hide", button },
            { do: "setIcon", button, icon: "Edit" },
            { do: "setText", button, text: "label", value: "Other" },
        ];
        const problem = `"${ofOthers}" is a modern command of an installed solution or for all tables. Nobody can change it here.`;
        expect(await problemsOf(changes(ofOthers))).toMatchObject([{ problem }, { problem }, { problem }]);
        expect(await problemsOf([{ do: "setAction", button: modern, action: hello }])).toMatchObject([
            { problem: expect.stringContaining("only one thing") as string },
        ]);
    });

    it("builds a new button from nothing to a click", async () => {
        connect();
        const { order, find, newButtons } = await after([
            { do: "addButton", name: "release", label: "Release", classic: true, place: { after: ACTIVATE } },
            { do: "setText", button: "release", text: "tooltip", value: "Releases the record" },
            { do: "setIcon", button: "release", icon: "$webresource:cmdkit_/star.svg" },
            { do: "setAction", button: "release", action: { ...hello, parameters: [{ element: "CrmParameter", value: "PrimaryControl" }] } },
            { do: "setAction", button: "release", action: { kind: "url", address: "https://example.com" } },
            { do: "addCondition", button: "release", condition: { kind: "formState", state: "Create", inverted: true } },
            { do: "addCondition", button: "release", condition: { kind: "value", column: "cmdkit_kind", value: "2" } },
        ]);
        expect(order!.at(order!.indexOf("Release") - 1)).toBe("Activate");
        expect(find(newButtons.release)).toMatchObject({
            texts: { label: [{ language: null, text: "Release" }], tooltip: [{ language: null, text: "Releases the record" }] },
            icon: "$webresource:cmdkit_/star.svg",
            inApp: true,
            click: [
                { ...hello, parameters: [{ element: "CrmParameter", value: "PrimaryControl" }] },
                { kind: "url", address: "https://example.com" },
            ],
            conditions: [
                { checks: [{ kind: "formState", state: "Create", inverted: true }] },
                { checks: [{ kind: "value", column: "cmdkit_kind", value: "2", orUnknown: false, inverted: false }] },
            ],
        });
    });

    it("makes a new button a modern one that may be for one app, unless it says otherwise", async () => {
        connect();
        const app = "Command Lab App";
        const {
            find,
            newButtons,
            order,
            after: result,
        } = await after([
            { do: "addButton", name: "more", label: "More", menu: true, onlyInApp: app, place: { after: R1 } },
            { do: "addButton", name: "inside", label: "Inside", place: { into: "more" } },
            { do: "setAction", button: "inside", action: hello },
            { do: "addButton", name: "classic", label: "Classic", classic: true },
        ]);
        expect(order!.at(order!.indexOf("More") - 1)).toBe("Eins & <Zwei>");
        expect(result.bar!.find(({ id }) => id === newButtons.more)).toMatchObject({ modern: { onlyInApp: app } });
        expect(find(newButtons.inside)).toMatchObject({ inMenus: [newButtons.more] });
        expect(result.bar!.find(({ id }) => id === newButtons.classic)).not.toHaveProperty("modern");
        const add = { do: "addButton", name: "new", label: "New" };
        const says = (text: string) => ({ problem: expect.stringContaining(text) as string });
        expect(await problemsOf([{ ...add, onlyInApp: "Nothing" }])).toMatchObject([says(`There is no app "Nothing" for this table, only ${app}.`)]);
        expect(await problemsOf([{ ...add, classic: true, onlyInApp: app }])).toMatchObject([says("Every app shows a button of the ribbon")]);
        expect(await problemsOf([add, { do: "setAction", button: "new", action: { kind: "url", address: "https://example.com" } }])).toMatchObject([
            says("A new button can with classic: true"),
        ]);
    });

    it("fills a new menu with new and old buttons, and puts one into a menu of Microsoft", async () => {
        connect();
        const { order, find, newButtons } = await after([
            { do: "addButton", name: "more", label: "More", menu: true, classic: true, place: { before: SAVE } },
            { do: "addButton", name: "inside", label: "Inside", place: { into: "more" } },
            { do: "moveButton", button: R1, place: { into: "more" } },
            { do: "moveButton", button: R3, place: { before: "inside" } },
        ]);
        expect(order![0]).toBe("More");
        expect(order).not.toContain("Drei");
        for (const id of [R1, R3, newButtons.inside]) expect(find(id)!.inMenus).toEqual([newButtons.more]);

        const view = await after([{ do: "addButton", name: "export", label: "Mine", place: { into: EXPORT } }], { bar: "view" });
        expect(view.find(view.newButtons.export)!.inMenus).toEqual([EXPORT]);
    });

    it("hides buttons of Microsoft, shows them again and gives them another icon", async () => {
        connect();
        const {
            hidden,
            order,
            find,
            newButtons,
            after: report,
        } = await after([
            { do: "hide", button: ACTIVATE },
            { do: "showAgain", button: SAVE_AND_CLOSE },
            { do: "addButton", name: "new", label: "New one", place: { after: SAVE_AND_CLOSE } },
            { do: "setIcon", button: SAVE, icon: "Edit" },
        ]);
        expect(hidden).toEqual([ACTIVATE]);
        expect(order).not.toContain("Activate");
        // It is not in the data of the app yet, and still it stands where it will.
        const ids = report.bar!.map(({ id }) => id);
        expect(ids.slice(ids.indexOf(SAVE_AND_CLOSE)).slice(0, 2)).toEqual([SAVE_AND_CLOSE, newButtons.new]);
        expect(find(newButtons.new)).toMatchObject({ inApp: true });
        expect(report.otherChanges).toEqual([{ kind: "CustomAction", id: `cmdkit.${SAVE}.Icon` }]);
        // Its own one comes back.
        const again = await after([
            { do: "setIcon", button: SAVE, icon: "Edit" },
            { do: "setIcon", button: SAVE, icon: null },
            { do: "hide", button: ACTIVATE },
        ]);
        expect(again.after.otherChanges).toEqual([]);
    });

    it("changes a text in one language or in all", async () => {
        connect((world) => (world.languages = [1033, 1031]));
        const one = await after([{ do: "setText", button: R3, text: "label", value: "Three", language: "1031" }]);
        expect(one.find(R3)!.texts.label).toEqual([
            { language: "1033", text: "Drei" },
            { language: "1031", text: "Three" },
        ]);
        const all = await after([
            { do: "setText", button: R3, text: "label", value: "Three", language: "1031" },
            { do: "setText", button: R3, text: "label", value: "3" },
            { do: "setText", button: R3, text: "tooltip", value: "" },
        ]);
        expect(all.find(R3)!.texts).toMatchObject({ label: ["1033", "1031"].map((language) => ({ language, text: "3" })), tooltip: [{ text: "" }] });
    });

    it("changes a tooltip that says the same as the label with it, in every language", async () => {
        connect((world) => (world.languages = [1033, 1031]));
        const { find } = await after([{ do: "setText", button: R3, text: "label", value: "Neu" }]);
        expect(find(R3)!.texts).toMatchObject({ label: [{ language: "1033", text: "Neu" }], tooltipTitle: [{ language: null, text: "Neu" }] });
    });

    it("does not change a text for everybody when the plan names a language", async () => {
        connect((world) => {
            world.languages = [1033, 1031];
            store(world, menu("own.M", "A").replace('LabelText="Menu"', 'LabelText="$Resources:Mscrm.Text"'));
        });
        const set = (button: string, text: string, language?: string) => ({ do: "setText", button, text, value: "Nur deutsch", language });
        const problem = expect.stringMatching(/^This text is not there yet or belongs to Microsoft/) as string;
        const add = { do: "addButton", name: "new", label: "New", classic: true };
        expect(await problemsOf([add, set("new", "tooltip", "1031"), set("own.M.Menu", "label", "1031")])).toEqual([
            { change: 1, problem },
            { change: 2, problem },
        ]);
        const { find, newButtons } = await after([
            add,
            { do: "setText", button: "new", text: "tooltip", value: "In English" },
            set("new", "tooltip", "1031"),
            set("new", "label", "1031"),
        ]);
        const texts = (english: string) => [
            { language: "1033", text: english },
            { language: "1031", text: "Nur deutsch" },
        ];
        expect(find(newButtons.new)!.texts).toMatchObject({ tooltip: texts("In English"), label: texts("New") });
    });

    it("takes a text for every language, also where it says that already", async () => {
        connect((world) => (world.languages = [1033, 1031]));
        const label = (value: string, language: string) => ({ do: "setText", button: "new", text: "label", value, language });
        const { find, newButtons } = await after([
            { do: "addButton", name: "new", label: "Release", classic: true },
            label("Release", "1033"),
            label("Freigeben", "1031"),
        ]);
        expect(find(newButtons.new)!.texts.label).toEqual([
            { language: "1033", text: "Release" },
            { language: "1031", text: "Freigeben" },
        ]);
    });

    it("moves a button the app does not have", async () => {
        connect((world) => store(world, placedIn("Mscrm.Form.cmdkit_lab.MainTab.Save.Controls", "own.New", 100)));
        const { find } = await after([{ do: "moveButton", button: "own.New", place: { after: R1 } }]);
        expect(find("own.New")).toMatchObject({ inApp: false });
    });

    it("names a button that comes back without the tool knowing how it looks", async () => {
        const id = "Mscrm.Form.cmdkit_lab.OnlyHere";
        connect((world) => {
            world.tables.ribbontabtocommandmaps!.push({ ismanaged: true, entity: "cmdkit_lab", controlid: id });
            store(world, `<HideCustomAction HideActionId="own.Hide" Location="${id}" />`);
        });
        const show = { do: "showAgain", button: id };
        const missing = `Missing in it, because only the app knows how they look: ${id}`;
        expect((await after([show])).after.barProblem).toBe(missing);
        expect(await problemsOf([show, { do: "addButton", name: "new", label: "New", place: { after: id } }])).toEqual([
            { change: 1, problem: `There is no button "${id}" in this bar, as far as is known (${missing}).` },
        ]);
        // The one the tool knows is no gap.
        expect((await after([{ do: "showAgain", button: SAVE_AND_CLOSE }])).after.barProblem).toBeUndefined();
    });

    it.each([
        [
            "was moved",
            (id: string) => moved(id),
            (id: string) => [
                { do: "deleteButton", button: id },
                { do: "showAgain", button: id },
            ],
        ],
        [
            "had an own one in its place",
            (id: string) => [placedIn("", "own.Instead", 10).replace("._children", id)],
            () => [{ do: "deleteButton", button: "own.Instead" }],
        ],
    ])("names a button the tool does not know that %s and comes back", async (_how, stored, bringBack) => {
        const id = "Mscrm.Form.cmdkit_lab.OnlyHere";
        connect((world) => {
            world.tables.ribbontabtocommandmaps!.push({ ismanaged: true, entity: "cmdkit_lab", controlid: id });
            store(world, ...stored(id));
        });
        const missing = `Missing in it, because only the app knows how they look: ${id}`;
        expect((await read({ table: "cmdkit_lab" })).barProblem).toBeUndefined();
        expect((await after(bringBack(id))).after.barProblem).toBe(missing);
        expect(await problemsOf([...bringBack(id), { do: "moveButton", button: R1, place: { after: id } }])).toMatchObject([
            { problem: `There is no button "${id}" in this bar, as far as is known (${missing}).` },
        ]);
    });

    it("tells when the icon of a button can change that was moved and comes back", async () => {
        connect((world) => store(world, ...moved(ACTIVATE)));
        const changes = [
            { do: "deleteButton", button: ACTIVATE },
            { do: "showAgain", button: ACTIVATE },
        ];
        expect((await after(changes)).order).toContain("Activate");
        expect(await problemsOf([...changes, { do: "setIcon", button: ACTIVATE, icon: "Edit" }])).toEqual([
            { change: 2, problem: `The icon of "${ACTIVATE}" can only change once this plan has been published and the button is back.` },
        ]);
    });

    it("takes the name of a button that is gone for a new one", async () => {
        connect();
        const add = (label: string) => ({ do: "addButton", name: "new", label });
        const { find, newButtons } = await after([add("First"), { do: "deleteButton", button: "new" }, add("Second")]);
        expect(find(newButtons.new)).toMatchObject({ label: "Second" });
        // The next one may get its id, but it is not the one the plan means.
        const other = { do: "addButton", name: "other", label: "Other" };
        const change = { do: "setText", button: "new", text: "label", value: "Third" };
        expect(await problemsOf([add("First"), { do: "deleteButton", button: "new" }, other, change])).toEqual([
            { change: 3, problem: 'There is no button "new", because change 1 deletes it.' },
        ]);
    });

    it("moves buttons and menus of Microsoft, and brings the originals back", async () => {
        connect();
        const move: Input = { do: "moveButton", button: SAVE, place: { after: R3 } };
        const moved = await after([move, { do: "setText", button: SAVE, text: "label", value: "Keep" }]);
        expect(moved.order!.at(moved.order!.indexOf("Drei") + 1)).toBe("Keep");
        expect(moved.find(SAVE)).toMatchObject({ isOwnVersion: true, command: { id: "Mscrm.SavePrimary", isOwn: false } });
        expect(moved.find(SAVE)!.click).toMatchObject([{ kind: "javascript", library: "Main_system_library.js" }]);
        const { order: before } = await after([{ do: "setIcon", button: R1, icon: "Add" }]);
        const back = await after([move, { do: "showAgain", button: SAVE }, { do: "setIcon", button: R1, icon: "Add" }]);
        expect(back.order).toEqual(before);
        expect(back.find(SAVE)).toBeUndefined();
        for (const change of ["hide", "deleteButton"])
            expect((await after([move, { do: change, button: SAVE }])).order).toEqual(before!.filter((label) => label !== "Save"));
        const [excel, entry] = ["ExportToExcel", "StaticWorksheetAll"].map((key) => `Mscrm.HomepageGrid.cmdkit_lab.${key}`);
        const menuFirst: Input[] = [
            { do: "moveButton", button: excel, place: { before: "Mscrm.HomepageGrid.cmdkit_lab.NewRecord" } },
            { do: "moveButton", button: entry, place: { before: excel } },
            { do: "showAgain", button: excel },
        ];
        const { order, find } = await after(menuFirst, { bar: "view" });
        expect(order![0]).toBe("Static Worksheet");
        expect([find(excel), find(entry)]).toMatchObject([undefined, { isOwnVersion: true }]);
        const splits = [
            {
                do: "moveButton",
                button: "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel",
                place: { into: "Mscrm.HomepageGrid.cmdkit_lab.Flows.RefreshCommandBar" },
            },
        ];
        expect(await problemsOf(splits, { bar: "view" })).toHaveLength(1);
    });

    it("cannot move a button that stands in the place of another one", async () => {
        connect((world) => store(world, placedIn("", "own.Instead", 10).replace("._children", ACTIVATE)));
        expect(await problemsOf([{ do: "moveButton", button: "own.Instead", place: { after: R1 } }])).toEqual([
            { change: 0, problem: '"own.Instead" stands in the place of another button and cannot be moved.' },
        ]);
    });

    it.each([
        ["after", -1],
        ["before", 1],
    ])("stands right %s the button the plan says, or tells the next place that is free", async (side, step) => {
        connect();
        const { bar } = await read({ table: "cmdkit_lab", bar: "view" });
        const moved = (id: string) => check([{ do: "moveButton", button: "cmdkit.lab.V5.Button", place: { [side]: id } }], { bar: "view" });
        let full = 0;
        for (const { id } of bar!.filter(({ isOwn }) => !isOwn)) {
            const report = await moved(id);
            if (report.valid) {
                const ids = report.after.bar!.map((button) => button.id);
                expect(ids[ids.indexOf("cmdkit.lab.V5.Button") + step]).toBe(id);
                continue;
            }
            full++;
            const [, free] = /^The numbers of the other buttons leave no room right .* The next free place is \w+ "(.+)"\.$/.exec(report.problems[0]!.problem)!;
            expect((await moved(free!)).valid).toBe(true);
        }
        expect(full).toBeGreaterThan(0);
    });

    it("changes, takes away and shares conditions by the names it has read", async () => {
        connect();
        const state = { type: "enable", id: "cmdkit.lab.F1.Enable" };
        const { ownButtons } = await read({ table: "cmdkit_lab" });
        // What can be changed comes in the form a plan writes it, with everything a change must repeat.
        const demandOf = (id: string) => ownButtons.find((button) => button.id === id)!.conditions![0]!.demand;
        expect(demandOf(F1)).toEqual({ kind: "formState", state: "Create", inverted: false });
        expect(demandOf(R3)).toMatchObject({ kind: "javascript", parameters: [{ element: "CrmParameter", value: "PrimaryControl" }] });
        expect(demandOf("cmdkit.lab.FA.Button")).toBeNull();

        const either = {
            kind: "anyOf",
            of: [
                { kind: "formState", state: "Create" },
                { kind: "selection", minimum: 1, maximum: null },
            ],
        };
        const { find } = await after([
            { do: "addCondition", button: R3, condition: state },
            { do: "removeCondition", button: R3, condition: { type: "enable", id: "cmdkit.lab.R3.Enable" } },
            { do: "changeCondition", button: F1, condition: state, to: either },
        ]);
        expect(find(R3)!.conditions).toMatchObject([{ ...state, checks: [{ kind: "formState", state: "Create" }], sharedWith: [] }]);
        expect(find(F1)!.conditions).toMatchObject([{ checks: [{ kind: "anyOf" }] }]);
        const forAll = await after([
            { do: "addCondition", button: R3, condition: state },
            { do: "changeCondition", button: F1, condition: state, to: either, forAll: true },
        ]);
        expect(forAll.find(R3)!.conditions).toMatchObject([{ id: "cmdkit.lab.R3.Enable" }, { ...state, checks: [{ kind: "anyOf" }], sharedWith: [F1] }]);
    });

    it("keeps what it cannot check but the ribbon has already", async () => {
        const world = connect((world) => {
            const [script] = world.tables.webresourceset!.filter(({ name }) => name === "cmdkit_/lab.js");
            // The app does not find these.
            script!.content = Buffer.from("const cmdkit = { hello() {}, canRun() {}, other() {} };").toString("base64");
        });
        const column = { kind: "value", column: "createdon", value: "x", orUnknown: true, inverted: false };
        await after([
            { do: "setAction", button: R1, at: 0, action: { ...hello, parameters: [] } },
            { do: "changeCondition", button: F1, condition: { type: "enable", id: "cmdkit.lab.F1.Enable" }, to: column },
            { do: "addCondition", button: F1, condition: { kind: "value", column: "cmdkit_kind", value: "" } },
        ]);
        // Another script with a function of the same name is another matter.
        world.tables.webresourceset!.push({ name: "x.js", webresourcetype: 3, content: "", dependencyxml: null });
        expect(await problemsOf([{ do: "setAction", button: R1, action: { ...hello, library: "x.js" } }])).toHaveLength(1);
        const other = { do: "setAction", button: R1, action: { ...hello, functionName: "cmdkit.other" } };
        expect(await problemsOf([other])).toMatchObject([{ problem: expect.stringMatching(/finds no function "cmdkit.other"/) as string }]);
    });

    it("changes what a click does, and deletes a button", async () => {
        connect();
        const { find } = await after([
            { do: "setAction", button: R3, at: 0, action: { kind: "url", address: "/main.aspx" } },
            { do: "setAction", button: R1, action: hello },
            { do: "removeAction", button: R1, at: 0 },
            { do: "deleteButton", button: F1 },
        ]);
        expect(find(R3)!.click).toEqual([{ kind: "url", address: "/main.aspx" }]);
        expect(find(R1)!.click).toEqual([{ ...hello, parameters: [] }]);
        expect(find(F1)).toBeUndefined();
    });

    it("still works for the own buttons when the app does not tell its bar", async () => {
        connect((world) => store(world, menu("own.M", "A")), withoutBar);
        const { find, after: report } = await after([
            { do: "addButton", name: "new", label: "New", place: { into: "own.M.Menu" } },
            { do: "addButton", name: "loose", label: "Loose" },
        ]);
        expect(report).toMatchObject({ bar: null, barProblem: "Gone." });
        expect(find("cmdkit.cmdkit_lab.Button1.Button")!.inMenus).toEqual(["own.M.Menu"]);
        const problems = await problemsOf([
            { do: "hide", button: SAVE },
            { do: "addButton", name: "new", label: "New", place: { after: SAVE } },
            { do: "moveButton", button: R1, place: { after: R3 } },
        ]);
        const problem = `There is no button "${SAVE}" in this bar, as far as is known (Gone.).`;
        expect(problems.map((each) => each.problem)).toEqual([problem, problem, "The places in the bar are not known: the app did not tell its bar (Gone.)."]);
    });
});

describe("a plan that does not work", () => {
    it("is refused when the ribbon is not the one it builds on", async () => {
        const world = connect();
        const { version } = await read({ table: "cmdkit_lab" });
        store(world, menu("own.M", "A"));
        expect(await call({ action: "check", ...TARGET, version, changes: [{ do: "deleteButton", button: R1 }] })).toEqual({
            status: "error",
            error: "The ribbon of this table, or the draft of the user, is not the one the plan builds on. Call read again and make the plan from there.",
        });
    });

    it("tells what would break the ribbon, and who has broken it", async () => {
        connect((world) => {
            // Somebody has broken it before.
            store(world, menu("own.M", "A").replaceAll("cmdkit.lab.R1.Command", "own.Nothing"));
        });
        const number = (value: string) => ({ do: "setAction", button: R1, action: { ...hello, parameters: [{ element: "IntParameter", value }] } });
        expect(await problemsOf([number("5"), number("x")])).toEqual([
            { change: 1, problem: expect.stringMatching(/^This would break the ribbon: .*badValue/) as string },
        ]);
        expect(await problemsOf([number("5")])).toEqual([]);
    });

    it("tells when a button goes whose script another one needs", async () => {
        connect((world) => {
            world.tables.webresourceset!.push({ name: "other.js", webresourcetype: 3, content: btoa("other.only = 1;"), dependencyxml: null });
            for (const row of world.tables.ribboncommands!) {
                const calls = (library: string) => {
                    const action = `<Actions><JavaScriptFunction Library="$webresource:${library}" FunctionName="other.only" /></Actions>`;
                    row.commanddefinition = String(row.commanddefinition).replace(/<Actions>.*<\/Actions>/s, action);
                };
                if (row.command === "cmdkit.lab.R2.Command") calls("other.js");
                if (row.command === "cmdkit.lab.R3.Command") calls("cmdkit_/lab.js");
            }
        });
        const rename = { do: "setText", button: R3, text: "label", value: "Three" };
        expect(await problemsOf([rename])).toEqual([]);
        expect(await problemsOf([rename, { do: "deleteButton", button: "cmdkit.lab.R2.Button" }])).toEqual([
            { change: 1, problem: expect.stringMatching(/^This would break the ribbon: .*other\.only/) as string },
        ]);
    });

    it("tells everything that is wrong at once", async () => {
        connect();
        const broken = { ...hello, functionName: "cmdkit.nothing" };
        expect(
            await problemsOf([
                { do: "addButton", name: "new", label: "New", place: { after: "nope" } },
                { do: "setAction", button: "new", action: hello },
                { do: "setText", button: R1, text: "label", value: "" },
                { do: "setAction", button: R1, action: broken },
                { do: "setIcon", button: R1, icon: "Edit" },
            ]),
        ).toEqual([
            { change: 0, problem: 'There is no button "nope" in this bar.' },
            { change: 1, problem: 'There is no button "new", because change 0 does not work.' },
            { change: 2, problem: "The label must not be empty." },
            { change: 3, problem: expect.stringContaining('no function "cmdkit.nothing"') as string },
        ]);
    });

    it("says so when a change builds on one nobody can read", async () => {
        connect();
        const problems = await problemsOf([
            { do: "addButton", name: "new", lable: "New" },
            { do: "setAction", button: "new", action: hello },
        ]);
        expect(problems[1]!.problem).toBe('There is no button "new", because change 0 does not work.');
    });

    it("does not blame the plan when the environment fails", async () => {
        connect(
            undefined,
            (getJson) => (url) => (decodeURIComponent(url).includes("filter=webresourcetype eq 3") ? Promise.reject(new Error("503")) : getJson(url)),
        );
        const { version } = await read({ table: "cmdkit_lab" });
        const changes = [{ do: "setAction", button: R1, action: hello }];
        expect(await call({ action: "check", ...TARGET, version, changes })).toEqual({ status: "error", error: "503" });
    });

    it("does not change a condition for all when somebody else goes by it", async () => {
        const condition = { type: "enable", id: "cmdkit.lab.F1.Enable" };
        const command = `<CommandDefinition Id="Mscrm.SavePrimary"><EnableRules><EnableRule Id="${condition.id}" /></EnableRules><DisplayRules /><Actions /></CommandDefinition>`;
        connect((world) => store(world, command));
        const change = { do: "changeCondition", button: F1, condition, to: { kind: "formState", state: "Disabled" } };
        const problem = expect.stringMatching(/also goes by .* Leave forAll out/) as string;
        expect(await problemsOf([{ ...change, forAll: true }])).toEqual([{ change: 0, problem }]);
        expect(await problemsOf([change])).toEqual([]);
    });

    it("knows which icons of Microsoft cannot change", async () => {
        connect();
        const icon = (button: string) => ({ do: "setIcon", button, icon: "Edit" });
        const [ofView] = await problemsOf([icon("Mscrm.HomepageGrid.cmdkit_lab.StaticWorksheetAll")], { bar: "subgrid" });
        expect(ofView!.problem).toMatch(/belongs to the view/);
        const problems = await problemsOf([
            { do: "hide", button: ACTIVATE },
            icon(ACTIVATE),
            icon("Mscrm.HomepageGrid.cmdkit_lab.MBPF.ConvertTo"),
            { do: "showAgain", button: SAVE_AND_CLOSE },
            icon(SAVE_AND_CLOSE),
        ]);
        expect(problems).toEqual([
            { change: 1, problem: `The icon of "${ACTIVATE}" cannot change while it is hidden.` },
            { change: 4, problem: `The icon of "${SAVE_AND_CLOSE}" can only change once this plan has been published and the button is back.` },
        ]);
        const unknown = "Mscrm.SubGrid.cmdkit_lab.ChangeLayout.LeftRight";
        expect(await problemsOf([icon(unknown)], { bar: "subgrid" })).toEqual([
            { change: 0, problem: `The icon of "${unknown}" cannot change, because only the app knows how this button is written.` },
        ]);
    });

    const demand = (condition: Input) => ({ do: "addCondition", button: R1, condition });
    it.each<[string, Input, string | RegExp]>([
        ["no change of the language", { do: "publish" }, /^do must be one of "addButton", "moveButton"/],
        ["a word it does not know", { do: "hide", button: SAVE, forever: true }, 'There is no "forever" here. Known are: do, button.'],
        ["something missing", { do: "deleteButton" }, "button must be a text."],
        ["a place in two ways", { do: "moveButton", button: R1, place: { before: R3, after: R3 } }, "place must have exactly one of before, after, into."],
        ["a button of another bar", { do: "deleteButton", button: "cmdkit.lab.V1.Button" }, 'There is no button "cmdkit.lab.V1.Button" in this bar.'],
        ["deleting a button of Microsoft", { do: "deleteButton", button: SAVE }, /belongs to Microsoft or an installed solution/],
        ["hiding an own button", { do: "hide", button: R1 }, /is an own button\. Use deleteButton/],
        ["hiding what is hidden", { do: "hide", button: "Mscrm.Form.cmdkit_lab.SaveAndClose" }, "This changes nothing."],
        ["showing what is not hidden", { do: "showAgain", button: SAVE }, `This ribbon does not hide "${SAVE}".`],
        [
            "a character no ribbon can hold",
            { do: "setText", button: R1, text: "label", value: "a\u0001" },
            "value holds a character that is not allowed in XML.",
        ],
        ["a menu that is none", { do: "moveButton", button: R1, place: { into: R3 } }, `"${R3}" is not a menu.`],
        [
            "a button beside itself",
            { do: "moveButton", button: R1, place: { after: R1 } },
            "It cannot stand there, or it does already. Modern commands and buttons of the ribbon cannot stand in the same menu, and only modern commands in groups the ribbon does not have.",
        ],
        ["a name that is taken", { do: "addButton", name: R1, label: "x" }, `There is a button "${R1}" already. Choose another name.`],
        ["an icon nobody has", { do: "setIcon", button: R1, icon: "Nope" }, /^There is no icon "Nope"\. Microsoft's are: .*Add, /],
        [
            "a picture nobody has",
            { do: "setIcon", button: R1, icon: "$webresource:nope.svg" },
            'There is no picture "nope.svg". Only SVG web resources can be icons.',
        ],
        ["a script as a picture", { do: "setIcon", button: R1, icon: "$webresource:cmdkit_/lab.js" }, /^There is no picture/],
        [
            "a language nobody has",
            { do: "setText", button: R1, text: "label", value: "x", language: "1036" },
            'The environment does not have the language "1036", only 1033, 1031.',
        ],
        ["an action that is not there", { do: "removeAction", button: F1, at: 0 }, "A click on this button does nothing at place 0."],
        [
            "an address the app cannot open",
            { do: "setAction", button: R1, action: { kind: "url", address: "javascript:x" } },
            /^action.address must begin with https:/,
        ],
        [
            "a value for no function",
            { do: "setAction", button: R1, action: { ...hello, parameters: [{ element: "CrmParameter", value: "Nope" }] } },
            /^action.parameters\[0\] /,
        ],
        [
            "a condition that is not there",
            { do: "removeCondition", button: R1, condition: { type: "enable", id: "nope" } },
            'This button has no enable condition "nope". It has: cmdkit.lab.R1.Enable.',
        ],
        ["a condition nobody defines", demand({ type: "enable", id: "nope" }), 'There is no enable condition "nope".'],
        ["a state no form has", demand({ kind: "formState", state: "Open" }), 'condition.state must be one of "Create", "Existing", "ReadOnly", "Disabled".'],
        [
            "a column the table does not have",
            demand({ kind: "value", column: "nope", value: "1" }),
            /^condition: a condition cannot ask for the column "nope"\. It can for: .*cmdkit_kind/,
        ],
        [
            "a value the column does not have",
            demand({ kind: "value", column: "cmdkit_kind", value: "Big" }),
            'condition: "cmdkit_kind" has no value "Big". It has: 1 (Small), 2 (Big).',
        ],
        ["a table nobody has", demand({ kind: "privilege", privilege: "Read", table: "nope" }), 'condition: there is no table "nope".'],
        [
            "a rule no command can hold",
            demand({
                kind: "anyOf",
                of: [
                    { kind: "selection", minimum: 1 },
                    { kind: "privilege", privilege: "Read" },
                ],
            }),
            "One condition cannot ask for all of this. Use several, all of them must hold.",
        ],
        [
            "selected rows on a form",
            demand({ kind: "selection", minimum: 1 }),
            "A form has no selected rows, so this never holds there and the button would never show.",
        ],
        ["numbers the wrong way round", demand({ kind: "selection", minimum: 2, maximum: 1 }), "condition.maximum must not be smaller than minimum."],
    ])("says what to change: %s", async (_name, change, problem) => {
        connect();
        const expected = typeof problem === "string" ? problem : (expect.stringMatching(problem) as string);
        expect(await problemsOf([change])).toEqual([{ change: 0, problem: expected }]);
    });

    it("refuses a condition about the form in a view, but not beside another one that is enough", async () => {
        connect();
        const add = (condition: Input) => ({ do: "addCondition", button: "cmdkit.lab.V5.Button", condition });
        const [state, selection] = [
            { kind: "formState", state: "Existing" },
            { kind: "selection", minimum: 1 },
        ];
        const problem = "A view has no form, so this never holds there and the button would never show.";
        const ofForm = { type: "enable", id: "cmdkit.lab.F1.Enable" };
        expect(await problemsOf([add(state), add(ofForm)], { bar: "view" })).toEqual([
            { change: 0, problem },
            { change: 1, problem },
        ]);
        await after([add({ kind: "anyOf", of: [state, selection] }), add({ ...state, inverted: true })], { bar: "view" });
    });

    it("cannot change conditions and clicks nobody here knows", async () => {
        connect((world) => {
            store(world, menu("own.M", "A").replaceAll("cmdkit.lab.R1.Command", "other.Command"));
        });
        const [action, condition, other, shorter] = await problemsOf([
            { do: "setAction", button: "own.M.Menu", action: hello },
            demand({ kind: "formState", state: "Create" }),
            {
                do: "changeCondition",
                button: "cmdkit.lab.FA.Button",
                condition: { type: "display", id: "cmdkit.lab.FA.Display" },
                to: { kind: "formState", state: "Create" },
            },
            {
                do: "changeCondition",
                button: "cmdkit.lab.F6.Button",
                condition: { type: "enable", id: "cmdkit.lab.F6.Enable" },
                to: { kind: "formState", state: "Create" },
            },
            { ...demand({ kind: "formState", state: "Create" }), button: "own.M.Menu" },
        ]);
        expect(action!.problem).toMatch(/runs a command the app does not tell everything about/);
        expect(condition).toMatchObject({ change: 2, problem: expect.stringMatching(/cannot be changed/) as string });
        expect(other).toMatchObject({ change: 3, problem: expect.stringMatching(/leaves out/) as string });
        expect(shorter).toMatchObject({ change: 4, problem: action!.problem });
    });

    it.each<[string, Input, string]>([
        ["no solution", { solution: undefined }, "solution must be a text."],
        [
            "a table that is not in the solution",
            { table: "contact" },
            'There is no table "contact" in the solution "cmdkit_lab". Call read with the solution to list its tables.',
        ],
        ["no version", { version: undefined }, "version must be a text."],
        ["no changes", { changes: [] }, "changes must be a list with at least one change."],
    ])("cannot be read: %s", async (_name, more, error) => {
        connect();
        expect(await call({ action: "check", ...TARGET, version: "x", changes: [{}], ...more })).toEqual({ status: "error", error });
    });
});
