/** Publishing modern commands: rows of their own beside the ribbon, which Dataverse takes in one transaction. */
import fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { addButton, removeCondition, setAction } from "../../src/core/ribbon/commandEditing";
import { makeCondition } from "../../src/core/ribbon/conditionEditing";
import { setImage, setText } from "../../src/core/ribbon/editing";
import { groupChanges } from "../../src/core/ribbon/changeGroups";
import { ribbonOf } from "../../src/core/ribbon/history";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { ofModern, ofRibbon } from "../../src/core/ribbon/modernParts";
import { modernChanges } from "../../src/core/ribbon/modernProof";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { ownChains } from "../../src/core/ribbon/ownChains";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { deleteButton, moveButton, setApp } from "../../src/core/ribbon/placing";
import { loadSurroundings } from "../../src/core/ribbon/surroundings";
import { carryOver, changesBetween, versionOf } from "../../src/core/ribbon/ribbonChanges";
import { edited } from "../support/drafts";
import { openLab } from "../support/openLab";
import { LAB, proofOf, PROVEN, publish, type Actions } from "../support/publishing";

const NONE = new Set<string>();
const idOf = (key: string, location = 0) => `cmdkit_mod.${key}!cmdkit_lab!${location}`;
const modern = (key: string, location = 0) => ({ id: idOf(key, location), action: idOf(key, location) });
/** An entry of the menu D1, which holds it. */
const K1 = { id: idOf("K1"), action: idOf("D1") };
const renameK1 = (ribbon: OwnRibbon) => setText(ribbon, K1, { attribute: "LabelText", language: null }, "Uno", NONE);
const rename = (ribbon: OwnRibbon, key: string, label: string) => setText(ribbon, modern(key), { attribute: "LabelText", language: null }, label, NONE);
const renameR1 = (ribbon: OwnRibbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "Uno");
const everyModern = (ribbon: OwnRibbon) => ownButtons(ribbon).filter((button) => button.modern && !button.isInline);
/** The rows as Dataverse holds them, without the ids it gives them, by their unique names. */
const rowsIn = ({ tables }: FakeWorld): Record<string, Record<string, unknown>> => {
    const nameOf = (row: unknown) => {
        const { uniquename, name } = row as { uniquename?: string; name?: string };
        return uniquename ?? name;
    };
    const meaningOf = (value: unknown) =>
        Array.isArray(value) ? value.map(nameOf).sort() : value !== null && typeof value === "object" ? nameOf(value) : value;
    const isSaid = ([column, value]: [string, unknown]) => value !== null && !["appactionid", "appactionruleid", "ContextEntity"].includes(column);
    const rows = [...tables.appactions!, ...tables.appactionrules!].filter((row) => nameOf(row)?.startsWith("cmdkit_"));
    return Object.fromEntries(
        rows.map((row): [string, Record<string, unknown>] => {
            const says = Object.entries(row).filter(isSaid);
            return [nameOf(row) ?? "", Object.fromEntries(says.map(([column, value]) => [column, meaningOf(value)]))];
        }),
    );
};

describe("publishing modern commands", () => {
    /** One of everything a user can do. */
    function manyChanges(base: OwnRibbon): OwnRibbon {
        const added = addButton(base, base, { kind: "menu", location: "form", prefix: "cmdkit", label: "Mehr", isModern: true }, NONE);
        const [list] = ownButtons(added.ribbon).find(({ id }) => id === added.button.id)!.menu!;
        const inIt = addButton(added.ribbon, base, { kind: "button", location: "form", prefix: "cmdkit", label: "Neu", isModern: true }, NONE);
        let draft = moveButton(inIt.ribbon, null, inIt.button, { into: list! }, NONE);
        // It is written into the menu now.
        const { id, action } = ownButtons(draft).find((button) => button.id === inIt.button.id)!;
        const entry = { id, action };
        draft = setAction(draft, entry, 0, { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" }, NONE);
        draft = makeCondition(draft, entry, { kind: "formState", state: "Create", inverted: true }, "cmdkit", NONE)!.ribbon;
        draft = moveButton(draft, null, modern("C4"), { into: list! }, NONE);
        draft = setImage(rename(draft, "M1", "Uno"), modern("M1"), "$webresource:cmdkit_/star.svg");
        return deleteButton(deleteButton(draft, modern("D1"), NONE), modern("C1"), NONE);
    }

    it("proves new, changed, moved and deleted ones everywhere, without an import of the ribbon", async () => {
        const done = await publish(manyChanges);
        expect(proofOf(done)).toEqual({ ...PROVEN.proof, verdict: "proven" });
        expect(done.sent).toEqual(["transaction"]);
        expect(done.steps).toEqual(["check", "backup", "commands", "prove"]);
        const inApp = await done.inApp();
        expect(inApp.get(idOf("M1"))).toMatchObject({ label: "Uno", icon: { kind: "webResource", name: "cmdkit_/star.svg" } });
        for (const key of ["D1", "K1", "C1"]) expect(inApp.has(idOf(key))).toBe(false);
        const menu = [...inApp.values()].find(({ label }) => label === "Mehr")!;
        expect(menu.menu!.flatMap(({ controls }) => controls.map(({ label }) => label))).toEqual(["Neu", "Modern C4"]);
        // Nothing of the deleted ones is left, not even the rule only one of them had.
        expect(done.world.tables.appactionrules!.map(({ uniquename }) => uniquename)).not.toContain("cmdkit_mod.Big!1!cmdkit_lab");
    });

    it("brings all of them back to the letter after they were deleted", async () => {
        const { world, run, base, stored } = await publish((ribbon) => ribbon);
        const before = rowsIn(world);
        const nothing = everyModern(base).reduce((draft, button) => deleteButton(draft, button, NONE), base);
        expect(proofOf({ result: await run(base, nothing) }).verdict).toBe("proven");
        expect(rowsIn(world)).toEqual({});
        expect(proofOf({ result: await run(await stored(), base) }).verdict).toBe("proven");
        expect(rowsIn(world)).toEqual(before);
    });

    it("sends them before the ribbon when both have changed, and proves both", async () => {
        const done = await publish((ribbon) => rename(renameR1(ribbon), "M1", "Uno"));
        expect(proofOf(done).verdict).toBe("proven");
        expect(done.sent[0]).toBe("transaction");
        expect(done.sent.filter((name) => name === "transaction")).toHaveLength(1);
        const labels = [...(await done.inApp()).values()].map(({ label }) => label);
        expect(labels.filter((label) => label.startsWith("Uno"))).toHaveLength(2);
    });

    it("changes nothing at all when Dataverse refuses one of them", async () => {
        const refusing = (actions: Actions): Actions => ({
            ...actions,
            transact: (requests) => actions.transact!([...requests, { method: "DELETE", url: "appactions(00000000-0000-4000-8000-000000000000)" }]),
        });
        const { result, base, stored, sent } = await publish((ribbon) => rename(renameR1(ribbon), "M1", "Uno"), { wrapActions: refusing });
        expect(result).toMatchObject({ kind: "failed", step: "commands", message: expect.stringContaining("does not exist") as string });
        expect(sent).toEqual(["transaction"]);
        expect(changesBetween(base, await stored())).toEqual([]);
    });

    it("goes on where it broke off when only they had arrived", async () => {
        let isBroken = true;
        const breaking = (actions: Actions): Actions => ({
            ...actions,
            execute: (name, parameters) => (isBroken ? Promise.reject(new Error("The connection broke.")) : actions.execute(name, parameters)),
        });
        const { result, base, draft, run, stored } = await publish((ribbon) => rename(renameR1(ribbon), "M1", "Uno"), { wrapActions: breaking });
        expect(result).toMatchObject({ kind: "failed", step: "import" });
        expect(modernChanges(await stored(), draft)).toEqual([]);
        isBroken = false;
        expect(proofOf({ result: await run(base, draft) })).toMatchObject({ environment: [], solution: [], app: { missing: [] } });
        expect(changesBetween(ofRibbon(await stored()), ofRibbon(draft))).toEqual([]);
    });

    it("sends nothing when somebody else has changed one since", async () => {
        const change = (world: FakeWorld) => void (world.tables.appactions!.find(({ uniquename }) => uniquename === idOf("M2"))!.buttonlabeltext = "Theirs");
        const { result, sent } = await publish((ribbon) => rename(ribbon, "M1", "Uno"), { meddle: change });
        expect(result.kind).toBe("conflict");
        if (result.kind !== "conflict") return;
        expect(modernChanges(result.base, result.current)).toEqual([{ kind: "CommandDefinition", id: idOf("M2") }]);
        expect(sent).toEqual([]);
    });

    it("says what is missing where when Dataverse reports a success that is none", async () => {
        const lying = (actions: Actions): Actions => ({ ...actions, transact: () => Promise.resolve() });
        const add = (ribbon: OwnRibbon) =>
            addButton(rename(ribbon, "M1", "Uno"), ribbon, { kind: "button", location: "form", prefix: "cmdkit", label: "Neu", isModern: true }, NONE).ribbon;
        const done = await publish(add, { wrapActions: lying });
        const [added] = ofModern(done.draft).parts.filter(({ id }) => id.includes("Button1"));
        const missing = ["M1"].map((key) => ({ kind: "CommandDefinition", id: idOf(key) }));
        const both = expect.arrayContaining([...missing, { kind: "CommandDefinition", id: added!.id }]) as unknown;
        expect(proofOf(done)).toMatchObject({ verdict: "missing", environment: both, app: { missing: both } });
    });

    it("brings a change into the solution that another one had made without it", async () => {
        const outside = ({ tables }: FakeWorld) =>
            void (tables.solutioncomponents = tables.solutioncomponents!.filter(({ componenttype }) => componenttype === 1));
        const done = await publish((ribbon) => rename(ribbon, "M1", "Uno"), { setUp: outside });
        expect(proofOf(done)).toMatchObject({ verdict: "proven", solution: [] });
        expect(done.world.tables.solutioncomponents).toHaveLength(2);
    });

    it("keeps the state from before, and brings it back", async () => {
        const { history, run, stored, world, base } = await publish(manyChanges);
        const original = (await history.load("cmdkit_lab")).find(({ state }) => state === "original");
        const before = rowsIn(world);
        expect(proofOf({ result: await run(await stored(), ribbonOf(original!)) }).verdict).toBe("proven");
        expect(modernChanges(base, await stored())).toEqual([]);
        expect(rowsIn(world)).not.toEqual(before);
    });

    const HELLO = { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" } as const;
    const rowOf = ({ tables }: FakeWorld, key: string) => tables.appactions!.find(({ uniquename }) => uniquename === idOf(key))!;
    const withRow = (key: string, says: Record<string, unknown>) => (world: FakeWorld) => void Object.assign(rowOf(world, key), says);
    const isNew = { kind: "formState", state: "Create", inverted: false } as const;

    it.each([
        ["a formula", { visibilitytype: 1, visibilityformulafunctionname: "isVisible" }],
        ["nothing", { visibilitytype: 0 }],
    ])("does not bring an old rule back to life when a button that went by %s gets a condition", async (_, says) => {
        const change = (ribbon: OwnRibbon) => {
            const free = ownChains(ribbon, null)
                .find(({ button }) => button.id === idOf("C1"))!
                .conditions.reduce((draft, condition) => removeCondition(draft, modern("C1"), condition, NONE), ribbon);
            return makeCondition(free, modern("C1"), isNew, "cmdkit", NONE)!.ribbon;
        };
        const done = await publish(change, { setUp: withRow("C1", says) });
        expect(proofOf(done).verdict).toBe("proven");
        expect((await done.inApp()).get(idOf("C1"))!.conditions).toHaveLength(1);
    });

    const parameters = fc.array(
        fc.record(
            {
                value: fc.constantFrom(null, "1", "5", "null", 5, true, false),
                type: fc.constantFrom(1, 5, 9, 13, 18, 19, 20, 21, 23, 99),
                more: fc.constant("x"),
            },
            { requiredKeys: ["type"] },
        ),
        { maxLength: 3 },
    );
    it("keeps what a function gets as it is stored, whatever that is", async () => {
        const stored = fc.oneof(
            parameters.map((all) => JSON.stringify(all)),
            fc.constantFrom(null, "", "no JSON", "{}", '[ {"value": null, "type": 5} ]'),
        );
        const meaning = (json: string | null) => {
            try {
                return JSON.parse(json || "[]") as unknown;
            } catch {
                return json;
            }
        };
        const keys = ["M1", "M2", "C1", "C2", "C4"];
        const inRows = (world: FakeWorld) => keys.map((key) => rowOf(world, key).onclickeventjavascriptparameters as string | null);
        await fc.assert(
            fc.asyncProperty(fc.array(stored, { minLength: keys.length, maxLength: keys.length }), async (texts) => {
                const setUp = (world: FakeWorld) => keys.forEach((key, index) => withRow(key, { onclickeventjavascriptparameters: texts[index] })(world));
                const renamed = await publish((ribbon) => keys.reduce((draft, key) => rename(draft, key, `New ${key}`), ribbon), { setUp });
                expect(proofOf(renamed).verdict).toBe("proven");
                expect(inRows(renamed.world)).toEqual(texts);

                const without = (ribbon: OwnRibbon) => keys.reduce((draft, key) => deleteButton(draft, modern(key), NONE), ribbon);
                const { world, run, base, stored } = await publish(without, { setUp });
                expect(proofOf({ result: await run(await stored(), base) }).verdict).toBe("proven");
                expect(inRows(world).map(meaning)).toEqual(texts.map(meaning));
            }),
            { numRuns: 12 },
        );
    }, 30_000);

    it("publishes other changes of a table with a parameter nobody knows", async () => {
        const setUp = withRow("M1", { onclickeventjavascriptparameters: '[{"type":99,"value":null}]' });
        expect(proofOf(await publish(renameR1, { setUp })).verdict).toBe("proven");
    });

    it("gives another function what the one in its place got, also when nobody knows what that is", async () => {
        const text = '[{"type":99,"value":null}]';
        const other = { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.canRun" } as const;
        const done = await publish((ribbon) => setAction(ribbon, modern("M1"), 0, other, NONE), {
            setUp: withRow("M1", { onclickeventjavascriptparameters: text }),
        });
        expect(proofOf(done).verdict).toBe("proven");
        expect(rowOf(done.world, "M1")).toMatchObject({ onclickeventjavascriptfunctionname: "cmdkit.canRun", onclickeventjavascriptparameters: text });
    });

    it("knows its own state again, in whatever order the rules come back", async () => {
        const two = (ribbon: OwnRibbon) => {
            const once = makeCondition(ribbon, modern("M1"), isNew, "zzz", NONE)!.ribbon;
            return makeCondition(once, modern("M1"), { kind: "formState", state: "Disabled", inverted: true }, "aaa", NONE)!.ribbon;
        };
        const { run, stored, draft, history } = await publish(two);
        expect(changesBetween(draft, await stored())).toEqual([]);
        expect(versionOf(draft)).toBe(versionOf(await stored()));
        const base = await stored();
        expect(proofOf({ result: await run(base, rename(base, "M2", "Dos")) }).verdict).toBe("proven");
        expect((await history.load("cmdkit_lab")).map(({ state }) => state)).toEqual(["original", "proven", "proven"]);
    });

    it("knows the state again after everything a user can do", async () => {
        const { draft, stored } = await publish(manyChanges);
        expect(changesBetween(draft, await stored())).toEqual([]);
    });

    /** Two apps, the first of which has nothing to do with the menu. */
    const SECOND = { appmoduleid: "a2a2a2a2-0000-4000-8000-000000000002", name: "Second App" };
    const THIRD = { ...SECOND, appmoduleid: "a3a3a3a3-0000-4000-8000-000000000003", name: "Third App" };
    const menuOfSecond = (world: FakeWorld) => {
        for (const app of [SECOND, THIRD]) world.tables.appmodules!.push({ ...world.tables.appmodules![0], ...app, appmoduleidunique: app.appmoduleid });
        rowOf(world, "D1").AppModuleId = SECOND;
    };
    const listOf = (ribbon: OwnRibbon, key: string) => ownButtons(ribbon).find(({ id }) => id === idOf(key))!.menu![0]!;

    it("proves entries of a menu that only one app shows, in that app", async () => {
        const change = (ribbon: OwnRibbon) => {
            const list = listOf(ribbon, "D1");
            const added = addButton(renameK1(ribbon), ribbon, { kind: "button", location: "form", prefix: "cmdkit", label: "Neu", isModern: true }, NONE);
            return [added.button, modern("M1")].reduce((draft, button) => moveButton(draft, null, button, { into: list }, NONE), added.ribbon);
        };
        const { result, draft, run, stored } = await publish(change, { setUp: menuOfSecond });
        expect(proofOf({ result }).verdict).toBe("proven");
        const inMenu = ownButtons(draft).filter(({ list }) => list === listOf(draft, "D1"));
        expect(inMenu.map(({ label, modern }) => [label, modern!.app])).toEqual(
            ["Uno", "Modern K2", "Neu", "Modern M1 drei"].map((label) => [label, SECOND.name]),
        );
        const base = await stored();
        expect(proofOf({ result: await run(base, deleteButton(base, K1, NONE)) }).verdict).toBe("proven");
    });

    it("does not put a button for one app into the menu of another one, where nobody would see it", async () => {
        const setUp = (world: FakeWorld) => {
            menuOfSecond(world);
            rowOf(world, "M1").AppModuleId = THIRD;
            rowOf(world, "M2").AppModuleId = SECOND;
        };
        const { base } = await publish((ribbon) => ribbon, { setUp });
        const moved = (key: string) => moveButton(base, null, modern(key), { into: listOf(base, "D1") }, NONE);
        expect(changesBetween(base, moved("M1"))).toEqual([]);
        expect(changesBetween(base, moved("M2"))).not.toEqual([]);
    });

    it("proves a change of an entry whose menu is switched off", async () => {
        const done = await publish(renameK1, { setUp: withRow("D1", { isdisabled: true }) });
        expect(proofOf(done).verdict).toBe("proven");
    });

    it("brings the group of a menu back with its conditions, its app and its icon", async () => {
        const setUp = (world: FakeWorld) => {
            menuOfSecond(world);
            const [rule] = rowOf(world, "C1").appaction_appactionrule_classicrules as unknown[];
            Object.assign(rowOf(world, "G1"), {
                visibilitytype: 2,
                appaction_appactionrule_classicrules: [rule],
                AppModuleId: SECOND,
                fonticon: "$clientsvg:Add",
            });
            rowOf(world, "M1").fonticon = "$clientsvg:Add";
        };
        const { world, run, base, stored, result } = await publish((ribbon) => deleteButton(deleteButton(ribbon, modern("D1"), NONE), modern("M1"), NONE), {
            setUp,
        });
        const before = demoWorld();
        setUp(before);
        expect(proofOf({ result }).verdict).toBe("proven");
        expect(rowsIn(world)).not.toHaveProperty([idOf("G1")]);
        expect(proofOf({ result: await run(await stored(), base) }).verdict).toBe("proven");
        expect(rowsIn(world)).toEqual(rowsIn(before));
    });

    it("keeps a rule that a command of somebody else goes by as well", async () => {
        const { base, world, run } = await publish((ribbon) => ribbon, { setUp: usedByOthers });
        const surroundings = await loadSurroundings(createFakeDataverseClient(world), base);
        const draft = deleteButton(base, modern("C1"), surroundings);
        expect(proofOf({ result: await run(base, draft) }).verdict).toBe("proven");
        expect(world.tables.appactionrules!.map(({ uniquename }) => uniquename)).toContain(BIG);
    });

    it("can always go back to a text with a character that XML does not know", async () => {
        const text = JSON.stringify([{ type: 21, value: "\u0001" }]);
        const { history, world, run, stored } = await publish((ribbon) => deleteButton(ribbon, modern("M1"), NONE), {
            setUp: withRow("M1", { onclickeventjavascriptparameters: text }),
        });
        const [original] = await history.load("cmdkit_lab");
        expect(proofOf({ result: await run(await stored(), ribbonOf(original!)) }).verdict).toBe("proven");
        expect(rowOf(world, "M1").onclickeventjavascriptparameters).toBe(text);
    });

    it("sends nothing when the state from before could not be brought back", async () => {
        const { result, sent } = await publish((ribbon) => rename(ribbon, "M2", "Dos"), { setUp: withRow("M1", { buttonlabeltext: "\u0001" }) });
        expect(result).toMatchObject({ kind: "failed", step: "backup", problem: "unreadable" });
        expect(sent).toEqual([]);
    });

    it("takes the icon away from a button that also has one behind it", async () => {
        const setUp = withRow("C4", { fonticon: "Add" });
        const done = await publish((ribbon) => setImage(ribbon, modern("C4"), null), { setUp });
        expect(proofOf(done).verdict).toBe("proven");
        expect((await done.inApp()).get(idOf("C4"))!.icon).toEqual({ kind: "none" });
        const kept = await publish((ribbon) => rename(ribbon, "C4", "Vier"), { setUp });
        expect(rowOf(kept.world, "C4").fonticon).toBe("Add");
    });

    it("lets a plan say that a function gets nothing instead of what nobody knows", async () => {
        const done = await publish((ribbon) => setAction(ribbon, modern("M1"), 0, { ...HELLO, parameters: [] }, NONE), {
            setUp: withRow("M1", { onclickeventjavascriptparameters: '[{"type":99,"value":null}]' }),
        });
        expect(rowOf(done.world, "M1").onclickeventjavascriptparameters).toBe("[]");
    });

    it("proves a button that goes by rules and has none", async () => {
        const done = await publish((ribbon) => rename(ribbon, "M1", "Uno"), { setUp: withRow("M1", { visibilitytype: 2 }) });
        expect(proofOf(done).verdict).toBe("proven");
    });

    it("says of a formula that comes back that the app does not show it", async () => {
        const setUp = withRow("M1", { onclickeventtype: 1, onclickeventformulafunctionname: "run" });
        const { run, base, stored, world } = await publish((ribbon) => deleteButton(ribbon, modern("M1"), NONE), { setUp });
        const back = proofOf({ result: await run(await stored(), base) });
        expect(back).toMatchObject({ verdict: "notVisible", app: { unseen: [{ kind: "CommandDefinition", id: idOf("M1") }] } });
        const again = await publish((ribbon) => rename(ribbon, "M1", "Uno"), { setUp });
        expect(proofOf(again).verdict).toBe("proven");
        expect(rowOf(world, "M1")).toMatchObject({ onclickeventformulafunctionname: "run" });
    });

    const BIG = "cmdkit_mod.Big!1!cmdkit_lab";
    /** A command of an installed solution, which goes by the rule of C1. */
    const usedByOthers = (world: FakeWorld) => {
        const theirs = { uniquename: "other_theirs!cmdkit_lab!0", appactionid: "b1b1b1b1-0000-4000-8000-000000000001", ismanaged: true };
        world.tables.appactions!.push({ ...rowOf(world, "C1"), ...theirs });
    };

    it("keeps the rule of a deleted button that somebody else has given to another one meanwhile", async () => {
        const giveToM1 = (world: FakeWorld) => {
            const rules = rowOf(world, "C1").appaction_appactionrule_classicrules;
            Object.assign(rowOf(world, "M1"), { visibilitytype: 2, appaction_appactionrule_classicrules: rules });
        };
        const { base, draft, result, run, stored, world, inApp } = await publish((ribbon) => deleteButton(ribbon, modern("C1"), NONE), { meddle: giveToM1 });
        expect(result.kind).toBe("conflict");
        const current = await stored();
        expect(proofOf({ result: await run(current, carryOver(base, draft, current)!) }).verdict).toBe("proven");
        expect((await inApp()).get(idOf("M1"))!.conditions).toHaveLength(1);
        expect((await inApp()).has(idOf("C1"))).toBe(false);

        // Whoever makes such a draft: a button must never lose its condition without a word.
        const broken = { ...current, parts: current.parts.filter(({ id }) => id !== BIG) };
        expect(await run(await stored(), broken)).toMatchObject({ kind: "failed", step: "check" });
        expect(rowsIn(world)).toHaveProperty([BIG]);
    });

    it("goes back to a version from before a rule that somebody else goes by now", async () => {
        const lab = await openLab(undefined, "form", usedByOthers);
        await vi.waitFor(() => expect(lab.state().surroundings).not.toBeNull());
        const own = lab.own();
        const version = { ...own, parts: deleteButton(own, modern("C1"), NONE).parts.filter(({ id }) => id !== BIG) };
        lab.state().replaceDraft(version);
        expect(proofOf({ result: await lab.run(own, lab.draft()) }).verdict).toBe("proven");
        expect(rowsIn(lab.world)).toHaveProperty([BIG]);
        expect(rowsIn(lab.world)).not.toHaveProperty([idOf("C1")]);
    });

    it("proves a new entry in the menu of an installed solution that only one app shows, in that app", async () => {
        const setUp = (world: FakeWorld) => {
            menuOfSecond(world);
            for (const key of ["D1", "G1", "K1", "K2"]) rowOf(world, key).ismanaged = true;
        };
        const add = (ribbon: OwnRibbon) => {
            const { ribbon: added, button } = addButton(
                ribbon,
                ribbon,
                { kind: "button", location: "form", prefix: "cmdkit", label: "Neu", isModern: true },
                NONE,
            );
            return moveButton(added, bar, button, { into: idOf("G1") }, NONE);
        };
        const prepared = await publish((ribbon) => ribbon, { setUp });
        const bar = await loadBar(createFakeDataverseClient(prepared.world), LAB, "form");
        const done = await publish(add, { setUp });
        expect(ownButtons(done.draft).find(({ label }) => label === "Neu")!.list).toBe(idOf("G1"));
        expect(proofOf(done).verdict).toBe("proven");
    });

    it("makes a button anew that is for another app than the one of the same name in the environment", async () => {
        const setUp = (world: FakeWorld) => {
            menuOfSecond(world);
            rowOf(world, "D1").AppModuleId = null;
        };
        const [labApp] = demoWorld().tables.appmodules!;
        const inApp = (ribbon: OwnRibbon, app: { id: string; name: string } | null) => {
            // A changed text, a deleted entry and a moved one go along.
            const changed = deleteButton(rename(ribbon, "D1", app?.name ?? "Every"), { ...modern("K2"), action: idOf("D1") }, NONE);
            return setApp(moveButton(changed, null, modern("M1"), { into: listOf(ribbon, "D1") }, NONE), modern("D1"), app);
        };
        const { world, run, base, stored } = await publish((ribbon) => ribbon, { setUp });
        const before = rowsIn(world);
        const only = inApp(base, { id: String(labApp!.appmoduleid), name: String(labApp!.name) });
        const facts = groupChanges(base, only).find(({ button }) => button?.id === idOf("D1"))!.facts;
        expect(facts).toContainEqual(expect.objectContaining({ kind: "app" }));
        expect(proofOf({ result: await run(base, only) }).verdict).toBe("proven");
        expect(rowOf(world, "D1").AppModuleId).toMatchObject({ name: "Command Lab App" });
        const second = setApp(await stored(), modern("D1"), { id: SECOND.appmoduleid, name: SECOND.name });
        expect(proofOf({ result: await run(await stored(), second) }).verdict).toBe("proven");
        expect(rowOf(world, "D1").AppModuleId).toMatchObject({ name: SECOND.name });
        // The way back to a version from before.
        expect(proofOf({ result: await run(await stored(), base) }).verdict).toBe("proven");
        expect(rowsIn(world)).toEqual(before);
    });

    it("moves an own entry of such a menu again", async () => {
        const setUp = (world: FakeWorld) => {
            for (const key of ["D1", "G1", "K1"]) rowOf(world, key).ismanaged = true;
            const added = {
                ...rowOf(world, "K1"),
                appactionid: "a0000000-0000-4000-8000-000000000001",
                uniquename: idOf("K3"),
                name: "K3",
                buttonlabeltext: "Drei",
                ismanaged: false,
            };
            world.tables.appactions!.push({ ...added, sequence: 30, appaction_appactionrule_classicrules: [] });
            rowOf(world, "K2").sequence = 40;
        };
        const { world } = await publish((ribbon) => ribbon, { setUp });
        const bar = await loadBar(createFakeDataverseClient(world), LAB, "form");
        const done = await publish((ribbon) => moveButton(ribbon, bar, modern("K3"), { beside: idOf("K2"), side: "after" }, NONE), { setUp });
        expect(proofOf(done).verdict).toBe("proven");
        const menu = (await done.inApp()).get(idOf("D1"))!.menu!;
        expect(menu.flatMap(({ controls }) => controls.map(({ label }) => label))).toEqual(["Modern K1", "Modern K2", "Drei"]);
    });

    it("gives a new one no name that an installed solution has taken", async () => {
        const taken = "cmdkit_cmdkit_lab.Button1!cmdkit_lab!0";
        const rule = "cmdkit_cmdkit_lab.FormState!1!cmdkit_lab";
        const setUp = (world: FakeWorld) => {
            const row = { ismanaged: true, uniquename: taken, name: "Button1", hidden: true, appaction_appactionrule_classicrules: [] };
            world.tables.appactions!.push({ ...rowOf(world, "M1"), ...row, appactionid: "installed" });
            world.tables.appactionrules!.push({
                ...world.tables.appactionrules![0],
                uniquename: rule,
                name: rule,
                ismanaged: true,
                type: 1,
                appactionruleid: "installed",
            });
        };
        const { state, draft } = await openLab(undefined, "form", setUp);
        const id = state().addButton("Neu", null, "button", true)!;
        expect(id).toBe("cmdkit_cmdkit_lab.Button2!cmdkit_lab!0");
        const button = ownButtons(draft()).find((each) => each.id === id)!;
        const condition = state().setCondition(button, { kind: "formState", state: "Create", inverted: false })!;
        expect(condition.id).toBe("cmdkit_cmdkit_lab.FormState.2!1!cmdkit_lab");
    });

    it("says that no app shows an entry whose menu and group are for different ones", async () => {
        const setUp = (world: FakeWorld) => {
            menuOfSecond(world);
            rowOf(world, "G1").AppModuleId = THIRD;
        };
        expect(proofOf(await publish(renameK1, { setUp }))).toMatchObject({ verdict: "notVisible", app: { missing: [] } });
    });

    it("is not held up by another modern button that has been broken before", async () => {
        const setUp = withRow("M2", { onclickeventjavascriptfunctionname: "cmdkit.gone" });
        expect(proofOf(await publish((ribbon) => rename(renameR1(ribbon), "M1", "Uno"), { setUp })).verdict).toBe("proven");
        const touched = await publish((ribbon) => setAction(ribbon, modern("M1"), 0, { ...HELLO, functionName: "cmdkit.gone" }, NONE), { setUp });
        expect(touched.result).toMatchObject({ kind: "blocked", findings: [{ part: { id: idOf("M1") } }] });
    });

    it("finds a script in the environment whatever the case of its name", async () => {
        const done = await publish((ribbon) => setAction(rename(ribbon, "M1", "Uno"), modern("M1"), 0, { ...HELLO, library: "cmdkit_/LAB.js" }, NONE));
        expect(proofOf(done).verdict).toBe("proven");
        expect(changesBetween(done.draft, await done.stored())).toEqual([]);
    });

    it("sends nothing at all when the ToolBox cannot send all changes as one", async () => {
        const done = await publish((ribbon) => rename(renameR1(ribbon), "M1", "Uno"), { wrapActions: (actions) => ({ ...actions, transact: null }) });
        expect(done.result).toMatchObject({ kind: "failed", step: "check" });
        expect(done.sent).toEqual([]);
        expect(await done.history.load("cmdkit_lab")).toEqual([]);
        const classic = await publish(renameR1, { wrapActions: (actions) => ({ ...actions, transact: null }) });
        expect(proofOf(classic).verdict).toBe("proven");
    });
});
