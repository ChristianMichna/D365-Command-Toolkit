/** Publishing modern commands: rows of their own beside the ribbon, which Dataverse takes in one transaction. */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { addButton, removeCondition, setAction } from "../../src/core/ribbon/commandEditing";
import { makeCondition } from "../../src/core/ribbon/conditionEditing";
import { setImage, setText } from "../../src/core/ribbon/editing";
import { ribbonOf } from "../../src/core/ribbon/history";
import { ofModern, ofRibbon } from "../../src/core/ribbon/modernParts";
import { modernChanges } from "../../src/core/ribbon/modernProof";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { ownChains } from "../../src/core/ribbon/ownChains";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { deleteButton, moveButton } from "../../src/core/ribbon/placing";
import { changesBetween, versionOf } from "../../src/core/ribbon/ribbonChanges";
import { edited } from "../support/drafts";
import { proofOf, PROVEN, publish, type Actions } from "../support/publishing";

const NONE = new Set<string>();
const idOf = (key: string, location = 0) => `cmdkit_mod.${key}!cmdkit_lab!${location}`;
const modern = (key: string, location = 0) => ({ id: idOf(key, location), action: idOf(key, location) });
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

    it("sends nothing at all when the ToolBox cannot send all changes as one", async () => {
        const done = await publish((ribbon) => rename(renameR1(ribbon), "M1", "Uno"), { wrapActions: (actions) => ({ ...actions, transact: null }) });
        expect(done.result).toMatchObject({ kind: "failed", step: "check" });
        expect(done.sent).toEqual([]);
        expect(await done.history.load("cmdkit_lab")).toEqual([]);
        const classic = await publish(renameR1, { wrapActions: (actions) => ({ ...actions, transact: null }) });
        expect(proofOf(classic).verdict).toBe("proven");
    });
});
