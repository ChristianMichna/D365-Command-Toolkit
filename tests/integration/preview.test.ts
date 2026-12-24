/**
 * The preview must say what the real app does. realApp.json holds the buttons a real model-driven app showed for the lab
 * table in six situations (recorded on 2026-12-24, without modern commands, which the tool does not read yet).
 */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createRibbonStore } from "../../src/app/ribbonStore";
import { conditionKey } from "../../src/core/ribbon/conditions";
import { ownChains } from "../../src/core/ribbon/ownChains";
import { previewBar, type Situation } from "../../src/core/ribbon/preview";
import { loadSolutions, loadTables } from "../../src/core/solutions";
import realApp from "../fixtures/realApp.json";

async function open(situation: Situation, change: (world: FakeWorld) => void = () => {}) {
    const world = demoWorld();
    change(world);
    const client = createFakeDataverseClient(world);
    const [table] = await loadTables(client, (await loadSolutions(client))[0]!.id);
    const { getState } = createRibbonStore({ client });
    await getState().openTable(table!);
    await getState().selectLocation(situation.location);
    const { own, bar } = getState();
    if (own.status !== "ready" || bar.status !== "ready") throw new Error("the ribbon did not load");
    const chains = ownChains(own.value, bar.value);
    return {
        chain: (key: string) => chains.find((chain) => chain.button.id === `cmdkit.lab.${key}.Button`)!,
        chains,
        preview: (...answeredNo: string[]) => previewBar(bar.value, table!, situation, new Set(answeredNo)),
    };
}

const enable = (key: string) => conditionKey({ type: "enable", id: `cmdkit.lab.${key}.Enable` });
const display = (key: string) => conditionKey({ type: "display", id: `cmdkit.lab.${key}.Display` });
const NEW: Situation = { location: "form", record: "new" };
const EXISTING: Situation = { location: "form", record: "existing" };
const INACTIVE: Situation = { location: "form", record: "inactive" };
const rows = (selectedRows: number): Situation => ({ location: "view", selectedRows });

describe("the preview shows the buttons of the real app", () => {
    // The tool cannot know the values of a record. The recorded ones do not meet these conditions.
    it.each([
        ["new", NEW, [enable("FF")]],
        ["existing", EXISTING, [enable("F6"), enable("FF")]],
        ["inactive", INACTIVE, [enable("F4"), enable("F6"), enable("FE"), display("FD")]],
        ["view0", rows(0), []],
        ["view1", rows(1), []],
        ["view2", rows(2), []],
    ] as const)("%s", async (name, situation, answeredNo) => {
        const { preview } = await open(situation);
        const visible = preview(...answeredNo).filter((button) => button.visibility.visible);
        expect(visible.map((button) => button.control.id)).toEqual(realApp[name]);
    });
});

describe("why a button is missing", () => {
    const reasonFor = async (key: string, situation: Situation, ...answeredNo: string[]) => {
        const { preview } = await open(situation);
        const { visibility } = preview(...answeredNo).find((button) => button.control.id === `cmdkit.lab.${key}.Button`)!;
        return visibility.visible ? "visible" : visibility.reason;
    };

    it("names the first condition that is not met", async () => {
        expect(await reasonFor("F2", NEW)).toMatchObject({ kind: "condition", condition: { type: "enable", id: "cmdkit.lab.F2.Enable" } });
        expect(await reasonFor("FC", NEW)).toMatchObject({ kind: "condition", condition: { type: "display", id: "cmdkit.lab.FC.Display" } });
        expect(await reasonFor("V4", rows(2))).toMatchObject({ kind: "condition", condition: { id: "cmdkit.lab.V4.Enable" } });
    });

    it("says that the app hides buttons without a selection rule as soon as a row is selected", async () => {
        expect(await reasonFor("V1", rows(0))).toBe("visible");
        expect(await reasonFor("V1", rows(1))).toEqual({ kind: "ignoresSelection" });
        expect(await reasonFor("V3", rows(1))).toBe("visible");
    });

    it("lets the user answer what the tool cannot know", async () => {
        expect(await reasonFor("R1", EXISTING)).toBe("visible");
        expect(await reasonFor("R1", EXISTING, enable("R1"))).toMatchObject({ kind: "condition", condition: { id: "cmdkit.lab.R1.Enable" } });
    });

    it("does not let an answer overrule what the tool knows", async () => {
        expect(await reasonFor("F2", EXISTING, enable("F2"))).toBe("visible");
    });

    it("marks which conditions are only assumed", async () => {
        const { preview } = await open(EXISTING);
        const assumed = (key: string) => {
            const { visibility } = preview().find((button) => button.control.id === `cmdkit.lab.${key}.Button`)!;
            return visibility.visible && visibility.assumed.map((condition) => condition.id);
        };
        expect(assumed("R1")).toEqual(["cmdkit.lab.NurAdmin", "cmdkit.lab.R1.Enable"]);
        expect(assumed("F2")).toEqual([]);
    });
});

describe("the chain of an own button", () => {
    it("leads from the button over its conditions to what a click does", async () => {
        const { chain } = await open(EXISTING);
        expect(chain("R1")).toMatchObject({
            button: { label: "Eins & <Zwei>", location: "form" },
            conditions: [
                { type: "display", id: "cmdkit.lab.NurAdmin", checks: [{ kind: "privilege", privilege: "Write", table: "cmdkit_lab" }] },
                { type: "enable", id: "cmdkit.lab.R1.Enable", checks: [{ kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.canRun" }] },
            ],
            actions: [{ kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" }],
        });
    });

    it("keeps the parts of an either-or condition together", async () => {
        const { chain } = await open(NEW);
        expect(chain("F6").conditions[0]!.checks).toMatchObject([
            { kind: "anyOf", groups: [[{ kind: "formState", state: "Create" }], [{ kind: "value", column: "cmdkit_name", value: "Vorschau 2" }]] },
        ]);
    });

    it("tells which other own buttons share a condition", async () => {
        const { chain } = await open(EXISTING, ({ tables }) => {
            const command = tables.ribboncommands!.find((row) => row.command === "cmdkit.lab.R2.Command")!;
            command.commanddefinition = String(command.commanddefinition).replace("cmdkit.lab.R2.Enable", "cmdkit.lab.R1.Enable");
        });
        expect(chain("R1").conditions.map((condition) => condition.usedBy)).toEqual([[], ["cmdkit.lab.R2.Button"]]);
    });

    it("finds Microsoft's rules and commands in the data of the app", async () => {
        const { chain } = await open(rows(0), ({ tables }) => {
            const action = tables.ribbondiffs!.find((row) => row.diffid === "cmdkit.lab.V1.CustomAction")!;
            action.rdx = String(action.rdx).replace("cmdkit.lab.V1.Command", "Mscrm.DeleteSelectedRecord");
        });
        expect(chain("V5").conditions).toMatchObject([
            { id: "Mscrm.Enabled", checks: [{ kind: "javascript", functionName: "XrmCore.Rules.Enabled.alwaysEnabled" }] },
        ]);
        expect(chain("V1").fromMicrosoft).toBe(true);
        expect(chain("V1").conditions.map((condition) => condition.id)).toContain("Mscrm.SelectionCountAtLeastOne");
    });

    it("shows a rule nobody knows by its name instead of leaving it out", async () => {
        const { chain } = await open(EXISTING, ({ tables }) => {
            tables.ribbonrules = tables.ribbonrules!.filter((row) => row.ruleid !== "cmdkit.lab.R2.Enable");
        });
        expect(chain("R2").conditions).toMatchObject([{ id: "cmdkit.lab.R2.Enable" }]);
    });
});
