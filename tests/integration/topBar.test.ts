/** The bar at the very top of every app. It belongs to no table, and its ribbon also holds what somebody has given to all tables. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createFakeLocalStore } from "../../src/adapters/fake/fakeLocalStore";
import { createRibbonStore } from "../../src/app/ribbonStore";
import { entriesIn, everyControl } from "../../src/core/ribbon/appBar";
import type { NewAction } from "../../src/core/ribbon/commandEditing";
import { checkRibbon } from "../../src/core/ribbon/check";
import { draftBar } from "../../src/core/ribbon/draftBar";
import { createHistory, historyEntries } from "../../src/core/ribbon/history";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { loadOwnRibbon, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { previewBar } from "../../src/core/ribbon/preview";
import { publishRibbon } from "../../src/core/ribbon/publish";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { loadSurroundings } from "../../src/core/ribbon/surroundings";
import { WHOLE_APP } from "../../src/core/ribbon/wholeApp";
import type { DataverseActions } from "../../src/core/ports";
import { asInApp } from "../support/bars";
import { PROVEN } from "../support/publishing";

const APP = { ...WHOLE_APP, displayName: "Whole app" };
const HELLO = { kind: "javascript" as const, library: "cmdkit_/lab.js", functionName: "cmdkit.hello", parameters: [] } satisfies NewAction;
/** A button somebody has given to all tables. It is part of the same ribbon. */
const FOR_ALL_TABLES = [
    [
        "ribbondiffs",
        "diffid",
        "rdx",
        "all.Button.Action",
        `<CustomAction Id="all.Button.Action" Location="Mscrm.HomepageGrid.{!EntityLogicalName}.MainTab.Management.Controls._children" Sequence="10"><CommandUIDefinition><Button Id="all.Button" Command="all.Command" LabelText="For all" Sequence="300" /></CommandUIDefinition></CustomAction>`,
    ],
    [
        "ribboncommands",
        "command",
        "commanddefinition",
        "all.Command",
        `<CommandDefinition Id="all.Command"><EnableRules /><DisplayRules /><Actions /></CommandDefinition>`,
    ],
] as const;
/** A button at the top whose command and rule a button of a table uses too. */
const SHARED_WITH_TABLE = [
    [
        "ribbondiffs",
        "diffid",
        "rdx",
        "top.Action",
        `<CustomAction Id="top.Action" Location="Mscrm.GlobalTab.New.Controls._children" Sequence="10"><CommandUIDefinition><Button Id="top.Button" Command="shared.Command" LabelText="Shared" Sequence="10" /></CommandUIDefinition></CustomAction>`,
        null,
    ],
    [
        "ribboncommands",
        "command",
        "commanddefinition",
        "shared.Command",
        `<CommandDefinition Id="shared.Command"><EnableRules><EnableRule Id="shared.Rule" /></EnableRules><DisplayRules /><Actions /></CommandDefinition>`,
        null,
    ],
    ["ribbonrules", "ruleid", "ruledefinition", "shared.Rule", `<EnableRule Id="shared.Rule"><FormStateRule State="Existing" /></EnableRule>`, null],
    [
        "ribbondiffs",
        "diffid",
        "rdx",
        "tab.Action",
        `<CustomAction Id="tab.Action" Location="Mscrm.Form.cmdkit_lab.MainTab.Save.Controls._children" Sequence="10"><CommandUIDefinition><Button Id="tab.Button" Command="shared.Command" LabelText="Of the table" Sequence="900" /></CommandUIDefinition></CustomAction>`,
        "cmdkit_lab",
    ],
] as const;
const PLACE_FOR_ALL = { ismanaged: true, entity: null, controlid: "Mscrm.HomepageGrid.{!EntityLogicalName}.MainTab.Management.Controls" };

async function openTop({
    setUp = () => {},
    wrap = (each) => each,
}: { setUp?: (world: FakeWorld) => void; wrap?: (actions: DataverseActions) => DataverseActions } = {}) {
    const world = demoWorld();
    setUp(world);
    const client = createFakeDataverseClient(world);
    const actions = createFakeDataverseActions(world);
    const history = createHistory(createFakeLocalStore(), "https://lab.example");
    const { getState: state } = createRibbonStore({ client });
    await state().loadSolutions();
    const { solutions } = state();
    const lab = solutions.status === "ready" ? solutions.value.find(({ name }) => name === "cmdkit_lab") : undefined;
    await state().selectSolution(lab!);
    const open = () => state().openTable(APP, "top");
    await open();
    const own = () => {
        const { own } = state();
        if (own.status !== "ready") throw new Error("The own ribbon did not load.");
        return own.value;
    };
    const draft = () => state().edits?.draft ?? own();
    const shown = () => {
        const { bar, originals } = state();
        if (bar.status !== "ready") throw new Error(JSON.stringify(bar));
        return draftBar(bar.value, own(), draft(), originals.top);
    };
    const labels = () => everyControl(shown()).flatMap(({ label, isHidden }) => (isHidden ? [] : [label]));
    const steps: string[] = [];
    const publish = async (wanted: OwnRibbon = draft(), base = own(), sent: OwnRibbon[] = []) => {
        const tools = {
            client,
            actions: { ...actions, ...wrap(actions) },
            history,
            wait: () => Promise.resolve(),
            onStep: (step: string) => void steps.push(step),
        };
        return publishRibbon(tools, { solutionId: lab!.id, base, draft: wanted, sent });
    };
    const nameOf = (id: string) => {
        const { action } = ownButtons(draft()).find((button) => button.id === id)!;
        return { id, action };
    };
    const inSolution = () => world.tables.solutioncomponents!.filter((row) => row._solutionid_value === lab!.id && row.componenttype === 50);
    return { world, client, history, state, open, own, draft, shown, labels, steps, publish, nameOf, inSolution };
}
type Opened = Awaited<ReturnType<typeof openTop>>;

/** Adds a button that runs something. */
function add({ state, nameOf }: Opened, label: string, place: Parameters<ReturnType<Opened["state"]>["addButton"]>[1] = null) {
    const id = state().addButton(label, place)!;
    state().setAction(nameOf(id), 0, HELLO);
    return id;
}

describe("the bar at the very top of every app", () => {
    it("takes a button and a menu, and shows them as the preview did, once the ribbon is proven to be in the environment, the solution and the app", async () => {
        const top = await openTop();
        const { state, shown, labels, publish, client, inSolution, steps } = top;
        expect(labels()).toEqual(["Copilot", "Teams Chat"]);
        const second = add(top, "Hilfe");
        const first = add(top, "Suche", { beside: second, side: "before" });
        const menu = state().addButton("Mehr", { beside: first, side: "after" }, "menu")!;
        const list = ownButtons(top.draft()).find(({ id }) => id === menu)!.menu![0]!;
        add(top, "Eintrag", { into: list });
        state().setImage(top.nameOf(first), "$webresource:cmdkit_/star.svg");
        expect(labels()).toEqual(["Suche", "Mehr", "Eintrag", "Hilfe", "Copilot", "Teams Chat"]);
        await expect.poll(() => state().findings).toEqual({ status: "ready", value: [] });

        expect(inSolution()).toEqual([]);
        expect(await publish()).toEqual(PROVEN);
        expect(steps).toEqual(["check", "backup", "import", "publish", "refresh", "prove"]);
        expect(inSolution()).toHaveLength(1);
        const preview = asInApp(shown());
        const inApp = await loadBar(client, APP, "top");
        expect(asInApp(inApp)).toEqual(preview);
        expect(entriesIn(everyControl(inApp).find(({ id }) => id === menu)!).map(({ label }) => label)).toEqual(["Eintrag"]);
        // No table has got anything of it.
        expect(ownButtons(await loadOwnRibbon(client, "cmdkit_lab")).map(({ label }) => label)).not.toContain("Suche");
    });

    it("goes back to an earlier version, which was kept before the first change", async () => {
        const top = await openTop();
        add(top, "Hilfe");
        await top.publish();
        const [newest, original] = historyEntries(await top.history.load(APP.name));
        expect([newest?.state, original?.state]).toEqual(["proven", "original"]);
        const published = await loadOwnRibbon(top.client, APP.name);
        expect(changesBetween(newest!.ribbon!, published)).toEqual([]);
        expect(await top.publish(original!.ribbon!, published)).toEqual(PROVEN);
        expect((await loadOwnRibbon(top.client, APP.name)).parts).toEqual([]);
        expect(everyControl(await loadBar(top.client, APP, "top")).map(({ label }) => label)).toEqual(["Copilot", "Teams Chat"]);
    });

    it("keeps what somebody has given to all tables", async () => {
        const setUp = (world: FakeWorld) => {
            for (const [set, idColumn, xmlColumn, id, xml] of FOR_ALL_TABLES)
                world.tables[set]!.push({ ismanaged: false, entity: null, [idColumn]: id, [xmlColumn]: xml });
            world.tables.ribbontabtocommandmaps!.push(PLACE_FOR_ALL);
        };
        const top = await openTop({ setUp });
        expect(ownButtons(top.own()).map(({ label, location }) => [label, location])).toEqual([["For all", "view"]]);
        expect(top.state().findings).toEqual({ status: "ready", value: [] });
        add(top, "Hilfe");
        expect(top.labels()).not.toContain("For all");
        expect(await top.publish()).toMatchObject({ kind: "written", proof: { environment: [], solution: [], app: { missing: [] } } });
        expect(ownButtons(await loadOwnRibbon(top.client, APP.name)).map(({ label }) => label)).toEqual(expect.arrayContaining(["For all", "Hilfe"]));
    });

    describe("with a command that a button of a table runs too", () => {
        const setUp = (world: FakeWorld) => {
            for (const [set, idColumn, xmlColumn, id, xml, entity] of SHARED_WITH_TABLE)
                world.tables[set]!.push({ ismanaged: false, entity, [idColumn]: id, [xmlColumn]: xml, ...(set === "ribbonrules" && { ruletype: 1 }) });
        };
        const idsIn = ({ parts }: OwnRibbon) => parts.map(({ id }) => id).sort();
        const problemsOfTable = async ({ client }: Opened) => {
            const table = await loadOwnRibbon(client, "cmdkit_lab");
            return checkRibbon(table, await loadSurroundings(client, table), table).filter(({ part, blocks }) => blocks && part.id === "tab.Action");
        };
        const ready = async (top: Opened) => {
            await expect.poll(() => top.state().findings).toEqual({ status: "ready", value: [] });
            expect(await problemsOfTable(top)).toEqual([]);
        };

        it("deletes the button and keeps the rest for the table", async () => {
            const top = await openTop({ setUp });
            await ready(top);
            top.state().deleteButton(top.nameOf("top.Button"));
            expect(idsIn(top.draft())).toEqual(["shared.Command", "shared.Rule"]);
            expect(await top.publish()).toMatchObject({ kind: "written", proof: { environment: [] } });
            expect(await problemsOfTable(top)).toEqual([]);
        });

        it("gives the button a command of its own when it changes, so the one of the table stays as it is", async () => {
            const top = await openTop({ setUp });
            await ready(top);
            top.state().setAction(top.nameOf("top.Button"), 0, HELLO);
            expect(top.draft().parts).toEqual(expect.arrayContaining(top.own().parts.filter(({ id }) => id.startsWith("shared."))));
            expect(ownButtons(top.draft())[0]!.command).not.toBe("shared.Command");
        });

        it("keeps it when going back to a version from before", async () => {
            const top = await openTop({ setUp });
            await ready(top);
            top.state().replaceDraft({ table: APP.name, parts: [] });
            expect(idsIn(top.draft())).toEqual(["shared.Command", "shared.Rule"]);
        });

        it("lets it go when Microsoft has one of the same name, which the table then uses again", async () => {
            const top = await openTop({
                setUp: (world) => {
                    setUp(world);
                    world.tables.ribboncommands!.push({ ismanaged: true, entity: null, command: "shared.Command" });
                    world.tables.ribbonrules!.push({ ismanaged: true, entity: null, ruleid: "shared.Rule", ruletype: 1 });
                },
            });
            await ready(top);
            top.state().replaceDraft({ table: APP.name, parts: [] });
            expect(top.draft().parts).toEqual([]);
            expect(await top.publish()).toMatchObject({ kind: "written", proof: { environment: [] } });
        });

        it("changes a condition of the button only for the button", async () => {
            const top = await openTop({ setUp });
            await ready(top);
            const shared = () => top.draft().parts.filter(({ id }) => id.startsWith("shared."));
            const before = shared();
            const rule = { type: "enable" as const, id: "shared.Rule" };
            top.state().setCondition(top.nameOf("top.Button"), { kind: "formState", state: "Create", inverted: false }, { name: rule, forAll: true });
            expect(shared()).toEqual(before);
            top.state().undo();
            top.state().removeCondition(top.nameOf("top.Button"), rule);
            expect(shared()).toEqual(before);
            expect(ownButtons(top.draft())[0]!.command).not.toBe("shared.Command");
        });

        it("notices a table that began to use it after a publish nobody knows the end of", async () => {
            const top = await openTop({ setUp });
            const { parts } = top.own();
            const base = { table: APP.name, parts: [] };
            // The one before brought the command after all.
            expect(await top.publish(base, base, [{ table: APP.name, parts }])).toMatchObject({
                kind: "blocked",
                findings: [{ part: { id: "shared.Command" }, problem: { kind: "neededByTables" } }],
            });
        });

        it("sends no draft that lacks it", async () => {
            const top = await openTop({ setUp });
            expect(await top.publish({ table: APP.name, parts: [] })).toEqual({
                kind: "blocked",
                findings: [{ part: { kind: "CommandDefinition", id: "shared.Command" }, problem: { kind: "neededByTables" }, blocks: true }],
            });
        });
    });

    it("does not claim that it saw a button for all tables go, because it only looks at the top", async () => {
        const setUp = (world: FakeWorld) => {
            for (const [set, idColumn, xmlColumn, id, xml] of FOR_ALL_TABLES)
                world.tables[set]!.push({ ismanaged: false, entity: null, [idColumn]: id, [xmlColumn]: xml });
            world.tables.ribbontabtocommandmaps!.push(PLACE_FOR_ALL);
        };
        const top = await openTop({ setUp });
        expect(await top.publish({ table: APP.name, parts: [] })).toMatchObject({
            kind: "written",
            proof: { environment: [], app: { missing: [], unseen: [{ kind: "CustomAction", id: "all.Button.Action" }] } },
        });
    });

    it("sends nothing when the solution cannot take it, or when a button would run what is not there", async () => {
        const sent: string[] = [];
        const wrap = (actions: DataverseActions): DataverseActions => ({
            execute: (name, parameters) => {
                sent.push(name);
                return name === "AddSolutionComponent" ? Promise.resolve({}) : actions.execute(name, parameters);
            },
        });
        const top = await openTop({ wrap });
        const id = add(top, "Hilfe");
        expect(await top.publish()).toMatchObject({ kind: "failed", step: "check", message: "cmdkit_lab still lacks the ribbon of the whole app." });
        top.state().setAction(top.nameOf(id), 0, { ...HELLO, functionName: "cmdkit.nothing" });
        await expect.poll(() => top.state().findings.status).toBe("ready");
        expect(await top.publish()).toMatchObject({ kind: "blocked", findings: [{ problem: { kind: "missing", what: "function" } }] });
        expect(sent).toEqual(["AddSolutionComponent"]);
    });

    it("stops at what somebody else has published there meanwhile", async () => {
        const [mine, theirs] = [await openTop(), await openTop()];
        add(mine, "Hilfe");
        const base = mine.own();
        add(theirs, "Fremd");
        await mine.publish(theirs.draft(), base);
        const result = await mine.publish();
        if (result.kind !== "conflict") throw new Error(result.kind);
        expect(ownButtons(result.current).map(({ label }) => label)).toEqual(["Fremd"]);
    });

    it("tells which buttons are hidden, as far as a page without a selection can", async () => {
        const top = await openTop();
        const { state, nameOf, shown } = top;
        const [plain, selection, onForm] = [add(top, "Immer"), add(top, "Auswahl"), add(top, "Formular")];
        state().setCondition(nameOf(selection), { kind: "selection", minimum: 1, maximum: null, inverted: false });
        state().setCondition(nameOf(onForm), { kind: "formState", state: "Create", inverted: false });
        const visible = previewBar(shown(), APP, { location: "top" }, new Set()).flatMap(({ control, visibility }) => (visibility.visible ? [control.id] : []));
        // Whether a form is open depends on the page.
        expect(visible).toEqual(expect.arrayContaining([plain, onForm]));
        expect(visible).not.toContain(selection);
    });
});
