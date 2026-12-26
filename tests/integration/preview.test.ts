/**
 * The preview must say what the real app does. realApp.json holds the buttons a real model-driven app showed for the lab
 * table in six situations (recorded on 2026-12-24, modern commands on 2026-12-26). Modern commands with the same number stand in an order
 * nobody could explain, so the demo data has them in that order.
 */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createRibbonStore } from "../../src/app/ribbonStore";
import { conditionKey } from "../../src/core/ribbon/conditions";
import { ownChains } from "../../src/core/ribbon/ownChains";
import { answerTo, previewBar, situationWith, type Situation } from "../../src/core/ribbon/preview";
import { loadColumns } from "../../src/core/columns";
import { findRecords, loadRecord, valuesIn } from "../../src/core/records";
import { loadRights } from "../../src/core/rights";
import { loadScreens } from "../../src/core/screens";
import { loadSolutions, loadTables } from "../../src/core/solutions";
import realApp from "../fixtures/realApp.json";

async function open(situation: Situation, change: (world: FakeWorld) => void = () => {}) {
    const world = demoWorld();
    change(world);
    const client = createFakeDataverseClient(world);
    const [table] = await loadTables(client, (await loadSolutions(client))[0]!.id);
    const { getState } = createRibbonStore({ client });
    await getState().openTable(table!, situation.location);
    const { own, bar } = getState();
    if (own.status !== "ready" || bar.status !== "ready") throw new Error("the ribbon did not load");
    const chains = ownChains(own.value, bar.value);
    return {
        table: table!,
        chain: (key: string) => chains.find((chain) => chain.button.id === `cmdkit.lab.${key}.Button`)!,
        chains,
        preview: (...answeredNo: string[]) => previewBar(bar.value, table!, situation, new Set(answeredNo)),
    };
}

const enable = (key: string) => conditionKey({ type: "enable", id: `cmdkit.lab.${key}.Enable` });
const display = (key: string) => conditionKey({ type: "display", id: `cmdkit.lab.${key}.Display` });
/** The modern button that asks for a value of the record. */
const BIG = conditionKey({ type: "display", id: "cmdkit_mod.Big!1!cmdkit_lab" });
const NEW: Situation = { location: "form", record: "new" };
const EXISTING: Situation = { location: "form", record: "existing" };
const INACTIVE: Situation = { location: "form", record: "inactive" };
const rows = (selectedRows: number): Situation => ({ location: "view", selectedRows });

describe("the preview shows the buttons of the real app", () => {
    // The tool cannot know the values of a record. The recorded ones do not meet these conditions.
    it.each([
        ["new", NEW, [enable("FF"), BIG]],
        ["existing", EXISTING, [enable("F6"), enable("FF")]],
        ["inactive", INACTIVE, [enable("F4"), enable("F6"), enable("FE"), display("FD"), BIG]],
        ["view0", rows(0), []],
        ["view1", rows(1), []],
        ["view2", rows(2), []],
    ] as const)("%s", async (name, situation, answeredNo) => {
        const { preview } = await open(situation);
        const visible = preview(...answeredNo).filter((button) => button.visibility.visible);
        expect(visible.map((button) => button.control.id)).toEqual(realApp[name]);
    });
});

describe("the preview with a real record", () => {
    /** What the window does when the user picks a record. */
    async function withRecord(location: "form" | "view", name: string) {
        const client = createFakeDataverseClient(demoWorld());
        const lab = { name: "cmdkit_lab" };
        const [record] = await findRecords(client, lab, name);
        const situation = situationWith(location, valuesIn(await loadRecord(client, lab, record!.id), await loadColumns(client, lab.name)));
        const asked = { tables: [], others: ["BulkDelete", "BulkEdit", "DocumentGeneration", "ExportToExcel", "Flow", "WriteCustomization"] };
        return {
            situation,
            everything: {
                ...situation,
                screens: (await loadScreens(client, lab.name))[location],
                rights: await loadRights(client, { user: null, table: lab.name, record: record!.id, asked }),
            },
        };
    }

    // Nobody has to say any more which conditions the record does not meet.
    it.each([
        ["existing", "form", "Vorschau 1"],
        ["inactive", "form", "Vorschau 3"],
        ["view1", "view", "Vorschau 1"],
    ] as const)("shows the buttons of the real app for it: %s", async (name, location, record) => {
        const { preview } = await open((await withRecord(location, record)).everything);
        const visible = preview().filter((button) => button.visibility.visible);
        expect(visible.map((button) => button.control.id)).toEqual(realApp[name]);
    });

    const NAME = "cmdkit_name";
    it.each([
        ["another value", { Field: NAME, Value: "Vorschau 2" }, "no"],
        ["another value in the opposite", { Field: NAME, Value: "Vorschau 2", InvertResult: "true" }, "yes"],
        ["the same text in other letters", { Field: NAME, Value: "vorschau 3" }, "no"],
        ["an empty column without a default, which the app takes for met", { Field: "cmdkit_kind", Value: "2" }, "yes"],
        ["an empty column that counts as not met", { Field: "cmdkit_kind", Value: "2", Default: "false" }, "no"],
        ["the opposite for an empty column", { Field: "cmdkit_kind", Value: "2", Default: "false", InvertResult: "true" }, "yes"],
        ["that a column is empty", { Field: "cmdkit_kind", Value: "", Default: "false" }, "yes"],
        ["that a column is not empty", { Field: "cmdkit_kind", Value: "", Default: "false", InvertResult: "true" }, "no"],
        // Nobody has seen yet how the app reads another way to write a yes, or how it compares a date.
        ["a yes in another way of writing", { Field: "statuscode", Value: "02", Default: "false" }, "assumed"],
        ["a column of a kind the tool does not know", { Field: "createdon", Value: "x", Default: "false" }, "assumed"],
    ])("answers a rule that asks for %s", async (_, attributes, expected) => {
        const xml = Object.entries(attributes).map(([name, value]) => `${name}="${value}"`);
        const { table, chain } = await open(INACTIVE, ({ tables }) => {
            tables.ribbonrules!.find((row) => row.ruleid === "cmdkit.lab.F4.Enable")!.ruledefinition =
                `<EnableRule Id="cmdkit.lab.F4.Enable"><ValueRule ${xml.join(" ")} /></EnableRule>`;
        });
        expect(answerTo(chain("F4").conditions[0]!, table, (await withRecord("form", "Vorschau 3")).situation, new Set())).toBe(expected);
    });
});

describe("a condition about a column the app does not have at hand", () => {
    const answers = async (attributes: string) => {
        const { table, chain } = await open(EXISTING, ({ tables }) => {
            tables.ribbonrules!.find((row) => row.ruleid === "cmdkit.lab.F4.Enable")!.ruledefinition =
                `<EnableRule Id="cmdkit.lab.F4.Enable"><ValueRule ${attributes} /></EnableRule>`;
        });
        const { form } = await loadScreens(createFakeDataverseClient(demoWorld()), "cmdkit_lab");
        return answerTo(chain("F4").conditions[0]!, table, { ...EXISTING, screens: form }, new Set());
    };

    it("counts the way the rule says for a missing answer", async () => {
        expect(await answers('Field="createdon" Value="x"')).toBe("yes");
        expect(await answers('Field="createdon" Value="x" Default="false"')).toBe("no");
        expect(await answers('Field="createdon" Value="x" Default="false" InvertResult="true"')).toBe("yes");
    });

    it("stays open for a column that is on a form, and for the status, which the app always knows", async () => {
        expect(await answers('Field="cmdkit_kind" Value="2" Default="false"')).toBe("assumed");
        expect(await answers('Field="statecode" Value="0" Default="false"')).toBe("assumed");
        expect(await answers('Field="statuscode" Value="1" Default="false"')).toBe("no");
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

    it("does not claim that a rule it does not know ignores the selection", async () => {
        const { preview } = await open(rows(1), ({ bars }) => {
            const view = bars.HomePageGrid as { Ribbons: Array<{ EnableRules: Record<string, Record<string, unknown>> }> };
            delete view.Ribbons[0]!.EnableRules.cmdkit_lab!["cmdkit.lab.V2.Enable"];
        });
        expect(preview().find((button) => button.control.id === "cmdkit.lab.V2.Button")!.visibility).toEqual({ visible: true });
    });

    it("does not take a command the app data lacks for one without conditions", async () => {
        const { chain } = await open(rows(0), ({ tables, bars }) => {
            tables.ribboncommands = tables.ribboncommands!.filter((row) => row.command !== "cmdkit.lab.V1.Command");
            const view = bars.HomePageGrid as { Ribbons: Array<{ Commands: Record<string, Record<string, unknown>> }> };
            delete view.Ribbons[0]!.Commands.cmdkit_lab!["cmdkit.lab.V1.Command"];
        });
        expect(chain("V1")).toMatchObject({ foreignCommand: true, explained: false });
    });

    it("lets the user answer what the tool cannot know", async () => {
        expect(await reasonFor("R1", EXISTING)).toBe("visible");
        expect(await reasonFor("R1", EXISTING, enable("R1"))).toMatchObject({ kind: "condition", condition: { id: "cmdkit.lab.R1.Enable" } });
    });

    it("does not let an answer overrule what the tool knows", async () => {
        expect(await reasonFor("F2", EXISTING, enable("F2"))).toBe("visible");
    });
});

describe("what a rule asks", () => {
    /** The answers to one rule, given to a button as XML by the own ribbon and as JSON by the app. */
    async function answers(situation: Situation, xml: string, json: object) {
        const { table, chain, preview } = await open(situation, ({ tables, bars }) => {
            const key = situation.location === "form" ? "F2" : "V2";
            tables.ribbonrules!.find((row) => row.ruleid === `cmdkit.lab.${key}.Enable`)!.ruledefinition =
                `<EnableRule Id="cmdkit.lab.${key}.Enable">${xml}</EnableRule>`;
            const form = bars.Form as { Ribbons: Array<{ EnableRules: Record<string, Record<string, unknown>> }> };
            form.Ribbons[0]!.EnableRules.cmdkit_lab!["cmdkit.lab.F2.Enable"] = { Rules: [{ InvertResult: false, ...json }] };
        });
        const own = chain(situation.location === "form" ? "F2" : "V2").conditions[0]!;
        const app = preview()
            .find((button) => button.control.id === "cmdkit.lab.F2.Button")
            ?.control.conditions.find((each) => each.id === own.id);
        return { own: answerTo(own, table, situation, new Set()), app: app && answerTo(app, table, situation, new Set()), checks: app?.checks };
    }
    const type = (name: string) => ({ __type: `${name}RulePart:#Microsoft` });

    it.each([
        [
            "a property the table must not have",
            '<EntityPropertyRule PropertyName="IsActivity" PropertyValue="false" />',
            { ...type("EntityProperty"), PropertyName: 8, PropertyValue: false },
            "yes",
        ],
        [
            "a property the table must have",
            '<EntityPropertyRule PropertyName="IsActivity" PropertyValue="true" />',
            { ...type("EntityProperty"), PropertyName: 8, PropertyValue: true },
            "no",
        ],
        [
            "a switch that is off",
            '<FeatureControlRule FeatureControlBit="FCB.EnableFlowSubMenuUCI" ExpectedValue="false" />',
            { ...type("FeatureControl"), FeatureControlBit: "FCB.EnableFlowSubMenuUCI", ExpectedValue: false },
            "yes",
        ],
        ["another table", '<EntityRule EntityName="account" />', { ...type("Entity"), EntityLogicalName: "account" }, "no"],
        [
            "the opposite, written as a number",
            '<EntityRule EntityName="account" InvertResult="1" />',
            { ...type("Entity"), EntityLogicalName: "account", InvertResult: true },
            "yes",
        ],
        ["a list", '<RelationshipTypeRule RelationshipType="OneToMany" />', { ...type("RelationshipType"), RelationshipType: 1 }, "no"],
    ])("%s", async (_what, xml, json, expected) => {
        expect(await answers(EXISTING, xml, json)).toMatchObject({ own: expected, app: expected });
    });

    it.each([
        ["form state", '<FormStateRule State="" />', { ...type("FormState"), FormState: 5 }],
        ["privilege", '<EntityPrivilegeRule EntityName="account" />', { ...type("Privilege"), PrivilegeType: 7 }],
        ["form state of the old client", '<FormStateRule State="BulkEdit" />', { ...type("FormState"), FormState: 6 }],
        ["relationship", "<RelationshipTypeRule />", { ...type("RelationshipType"), RelationshipType: null }],
        [
            "context of a table",
            '<EntityRule EntityName="cmdkit_lab" Context="HomePageGrid" />',
            { ...type("Entity"), EntityLogicalName: "cmdkit_lab", EntityContextName: "HomePageGrid" },
        ],
    ])("keeps an unknown %s by the name of its rule", async (_what, xml, json) => {
        const { own, app, checks } = await answers(EXISTING, xml, json);
        expect([own, app]).toEqual(["assumed", "assumed"]);
        expect(checks).toMatchObject([{ kind: "other", name: expect.stringMatching(/\w/) as string }]);
    });

    it.each([
        ["the state of the form around it", '<FormStateRule State="Create" />', "assumed"],
        ["the table of the form around it", '<EntityRule EntityName="account" AppliesTo="PrimaryEntity" />', "assumed"],
        ["the table of the rows", '<EntityRule EntityName="account" AppliesTo="SelectedEntity" />', "no"],
        ["a property of the form's table", '<EntityPropertyRule AppliesTo="PrimaryEntity" PropertyName="IsActivity" PropertyValue="true" />', "assumed"],
        ["a property of the rows' table", '<EntityPropertyRule AppliesTo="SelectedEntity" PropertyName="IsActivity" PropertyValue="true" />', "no"],
        ["a list without a relationship", '<RelationshipTypeRule RelationshipType="NoRelationship" />', "no"],
        ["the kind of relationship", '<RelationshipTypeRule RelationshipType="ManyToMany" />', "assumed"],
    ])("in a subgrid: %s", async (_what, xml, expected) => {
        expect((await answers({ location: "subgrid", selectedRows: 0 }, xml, {})).own).toBe(expected);
    });
});

describe("the chain of an own button", () => {
    it("leads from the button over its conditions to what a click does", async () => {
        const { chain } = await open(EXISTING);
        expect(chain("R1")).toMatchObject({
            button: { label: "Eins & <Zwei>", location: "form" },
            conditions: [
                { type: "display", id: "cmdkit.lab.NurAdmin", checks: [{ kind: "privilege", privilege: "Write", table: "cmdkit_lab" }] },
                {
                    type: "enable",
                    id: "cmdkit.lab.R1.Enable",
                    checks: [{ kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.canRun", orUnknown: false }],
                },
            ],
            actions: [{ kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" }],
        });
    });

    it("keeps the parts of an either-or condition together", async () => {
        const { chain } = await open(NEW);
        expect(chain("F6").conditions[0]!.checks).toMatchObject([
            {
                kind: "anyOf",
                groups: [[{ kind: "formState", state: "Create" }], [{ kind: "value", column: "cmdkit_name", value: "Vorschau 2", orUnknown: true }]],
            },
        ]);
    });

    it("tells which other own buttons share a condition", async () => {
        const { chain } = await open(EXISTING, ({ tables }) => {
            const command = tables.ribboncommands!.find((row) => row.command === "cmdkit.lab.R2.Command")!;
            command.commanddefinition = String(command.commanddefinition).replace("cmdkit.lab.R2.Enable", "cmdkit.lab.R1.Enable");
        });
        expect(chain("R1").conditions.map((condition) => condition.usedBy.map(({ id }) => id))).toEqual([[], ["cmdkit.lab.R2.Button"]]);
    });

    it("finds Microsoft's rules and commands in the data of the app", async () => {
        const { chain } = await open(rows(0), ({ tables }) => {
            const action = tables.ribbondiffs!.find((row) => row.diffid === "cmdkit.lab.V1.CustomAction")!;
            action.rdx = String(action.rdx).replace("cmdkit.lab.V1.Command", "Mscrm.DeleteSelectedRecord");
        });
        expect(chain("V5").conditions).toMatchObject([
            { id: "Mscrm.Enabled", checks: [{ kind: "javascript", functionName: "XrmCore.Rules.Enabled.alwaysEnabled" }] },
        ]);
        expect(chain("V1").foreignCommand).toBe(true);
        expect(chain("V1").conditions.map((condition) => condition.id)).toContain("Mscrm.SelectionCountAtLeastOne");
    });

    it("keeps two buttons with the same id apart, one in the view and one in the subgrid", async () => {
        const { chains } = await open(rows(0), ({ tables }) => {
            const action = tables.ribbondiffs!.find((row) => row.diffid === "cmdkit.lab.V1.CustomAction")!;
            const rdx = String(action.rdx).replaceAll("HomepageGrid", "SubGrid").replace("V1.CustomAction", "V1.InSubgrid");
            tables.ribbondiffs!.push({ ...action, diffid: "cmdkit.lab.V1.InSubgrid", rdx });
        });
        const same = chains.filter((chain) => chain.button.id === "cmdkit.lab.V1.Button");
        expect(same.map((chain) => [chain.button.action, chain.button.location])).toEqual([
            ["cmdkit.lab.V1.CustomAction", "view"],
            ["cmdkit.lab.V1.InSubgrid", "subgrid"],
        ]);
    });

    it("shows the address a click opens", async () => {
        const { chain } = await open(EXISTING, ({ tables }) => {
            const command = tables.ribboncommands!.find((row) => row.command === "cmdkit.lab.R2.Command")!;
            command.commanddefinition =
                '<CommandDefinition Id="cmdkit.lab.R2.Command"><Actions><Url Address="https://example.com" /></Actions></CommandDefinition>';
        });
        expect(chain("R2")).toMatchObject({ conditions: [], actions: [{ kind: "url", address: "https://example.com" }] });
    });

    it("shows a rule nobody knows by its name instead of leaving it out", async () => {
        const { chain, preview } = await open(EXISTING, ({ tables, bars }) => {
            tables.ribbonrules = tables.ribbonrules!.filter((row) => row.ruleid !== "cmdkit.lab.R2.Enable");
            const form = bars.Form as { Ribbons: Array<{ EnableRules: Record<string, Record<string, unknown>> }> };
            delete form.Ribbons[0]!.EnableRules.cmdkit_lab!["cmdkit.lab.R2.Enable"];
        });
        const named = { id: "cmdkit.lab.R2.Enable", checks: [{ kind: "unexplained" }] };
        expect(chain("R2")).toMatchObject({ explained: false, conditions: [named] });
        const { control } = preview().find((button) => button.control.id === "cmdkit.lab.R2.Button")!;
        expect(control.conditions.filter((each) => each.id === named.id)).toMatchObject([named]);
    });
});
