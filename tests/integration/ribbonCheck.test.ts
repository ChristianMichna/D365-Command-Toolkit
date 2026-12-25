import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createRibbonStore } from "../../src/app/ribbonStore";
import type { DataverseClient } from "../../src/core/ports";

const LAB = { name: "cmdkit_lab", displayName: "Command Lab", traits: [] };

const COLUMN: Record<string, string> = { ribbondiffs: "rdx", ribboncommands: "commanddefinition", ribbonrules: "ruledefinition" };
const NAME: Record<string, string> = { ribbondiffs: "diffid", ribboncommands: "command", ribbonrules: "ruleid" };

/** The findings of the lab table after a change to what Dataverse holds. */
async function findingsAfter(change: (world: FakeWorld) => void, wrap: (client: DataverseClient) => DataverseClient = (client) => client) {
    const world = demoWorld();
    change(world);
    const { getState } = createRibbonStore({ client: wrap(createFakeDataverseClient(world)) });
    await getState().openTable(LAB, "form");
    return getState().findings;
}

/** Changes the XML of one stored part. */
const edit = (table: "ribbondiffs" | "ribboncommands" | "ribbonrules", id: string, from: string | RegExp, to: string) => (world: FakeWorld) => {
    const row = world.tables[table]!.find((each) => each[NAME[table]!] === id)!;
    const before = String(row[COLUMN[table]!]);
    row[COLUMN[table]!] = before.replace(from, to);
    if (row[COLUMN[table]!] === before) throw new Error(`Nothing to replace in ${id}`);
};
const remove = (table: "ribbondiffs" | "ribboncommands" | "ribbonrules", id: string) => (world: FakeWorld) => {
    world.tables[table] = world.tables[table]!.filter((row) => row[NAME[table]!] !== id);
};
/** Adds own parts to the lab table. */
const addParts = (world: FakeWorld, ...parts: string[]) =>
    world.tables.ribbondiffs!.push(
        ...parts.map((rdx) => ({ ismanaged: false, entity: "cmdkit_lab", diffid: /(?:Id|TabCommand)="([^"]*)"/.exec(rdx)![1], rdx })),
    );
const action = (id: string, location: string, content: string) =>
    `<CustomAction Id="${id}" Location="${location}" Sequence="5"><CommandUIDefinition>${content}</CommandUIDefinition></CustomAction>`;
const group = (template: string) =>
    action(
        "own.group",
        "Mscrm.Form.cmdkit_lab.MainTab.Groups._children",
        `<Group Id="own.Group" Command="Mscrm.Enabled" Title="$LocLabels:Entity.btnAddtoconfiguration.LabelText" Template="${template}"><Controls Id="own.Group.Controls" /></Group>`,
    );
const ready = (...value: unknown[]) => ({ status: "ready", value });

const ACTION = "cmdkit.lab.R1.CustomAction";
const COMMAND = "cmdkit.lab.R1.Command";
const RULE = "cmdkit.lab.R1.Enable";

describe("checking the ribbon of a table", () => {
    it("finds nothing in a ribbon that works, whose rules and places partly come from Microsoft", async () => {
        expect(await findingsAfter(() => {})).toEqual(ready());
    });

    // Most of these are among the broken ribbons Dataverse took without an error.
    it.each([
        ["a command nobody defines", remove("ribboncommands", COMMAND), ACTION, { kind: "missing", what: "command", id: COMMAND }],
        ["a rule nobody defines", remove("ribbonrules", RULE), COMMAND, { kind: "missing", what: "enableRule", id: RULE }],
        [
            "a place that does not exist",
            edit("ribbondiffs", ACTION, "MainTab.Save", "MainTab.Gone"),
            ACTION,
            { kind: "missing", what: "place", id: "Mscrm.Form.cmdkit_lab.MainTab.Gone.Controls" },
        ],
        [
            "a script that does not exist",
            edit("ribboncommands", COMMAND, "cmdkit_/lab.js", "cmdkit_/gone.js"),
            COMMAND,
            { kind: "missing", what: "webResource", id: "cmdkit_/gone.js" },
        ],
        [
            "an attribute the schema does not know",
            edit("ribbondiffs", ACTION, "<Button ", '<Button Nonsense="1" '),
            ACTION,
            { kind: "unknownAttribute", element: "Button", attribute: "Nonsense" },
        ],
        [
            "elements in the wrong order",
            edit("ribboncommands", COMMAND, /(<EnableRules>.*<\/EnableRules>)(<DisplayRules>.*<\/DisplayRules>|<DisplayRules \/>)/, "$2$1"),
            COMMAND,
            { kind: "arrangement", element: "CommandDefinition" },
        ],
        [
            "a function its script does not have",
            edit("ribboncommands", COMMAND, "cmdkit.hello", "cmdkit.goodbye"),
            COMMAND,
            { kind: "missing", what: "function", id: "cmdkit.goodbye" },
        ],
        [
            "a script without the prefix of web resources",
            edit("ribboncommands", COMMAND, "$webresource:cmdkit_/lab.js", "cmdkit_/lab.js"),
            COMMAND,
            { kind: "missing", what: "file", id: "cmdkit_/lab.js" },
        ],
        [
            "an element the schema does not know",
            edit("ribbonrules", RULE, "<CustomRule", '<NewRule Is="1" /><CustomRule'),
            RULE,
            { kind: "unknownElement", element: "NewRule", parent: "EnableRule" },
        ],
        [
            "a value the schema does not allow",
            edit("ribbondiffs", ACTION, /Sequence="50"/, 'Sequence="first"'),
            ACTION,
            { kind: "badValue", element: "CustomAction", attribute: "Sequence", value: "first" },
        ],
        [
            "a required attribute that is not there",
            edit("ribbondiffs", ACTION, ' Id="cmdkit.lab.R1.Button"', ""),
            ACTION,
            { kind: "missingAttribute", element: "Button", attribute: "Id" },
        ],
        [
            "text between the elements",
            edit("ribboncommands", COMMAND, "<EnableRules>", "stray<EnableRules>"),
            COMMAND,
            { kind: "strayText", element: "CommandDefinition" },
        ],
        ["a label nobody defines", remove("ribbondiffs", "cmdkit.lab.R1.Label"), ACTION, { kind: "missing", what: "label", id: "cmdkit.lab.R1.Label" }],
        [
            "an icon that does not exist",
            edit("ribbondiffs", "cmdkit.lab.R3.CustomAction", "cmdkit_/star.svg", "cmdkit_/gone.svg"),
            "cmdkit.lab.R3.CustomAction",
            { kind: "missing", what: "webResource", id: "cmdkit_/gone.svg" },
        ],
    ])("finds %s, and it blocks", async (_what, change, id, problem) => {
        const kind = id === RULE ? "EnableRule" : id === COMMAND ? "CommandDefinition" : "CustomAction";
        expect(await findingsAfter(change)).toEqual(ready({ part: { kind, id }, blocks: true, problem }));
    });

    it("finds a missing template of an own group", async () => {
        const findings = await findingsAfter((world) => addParts(world, group("Nobody.Template")));
        expect(findings).toEqual(
            ready({ part: { kind: "CustomAction", id: "own.group" }, blocks: true, problem: { kind: "missing", what: "template", id: "Nobody.Template" } }),
        );
    });

    it.each([
        ["Command", edit("ribbondiffs", ACTION, `Command="${COMMAND}"`, 'Command=""'), { kind: "CustomAction", id: ACTION }, "Button"],
        ["Library", edit("ribboncommands", COMMAND, "$webresource:cmdkit_/lab.js", ""), { kind: "CommandDefinition", id: COMMAND }, "JavaScriptFunction"],
    ])("finds an empty %s", async (attribute, change, part, element) => {
        expect(await findingsAfter(change)).toEqual(ready({ part, blocks: true, problem: { kind: "badValue", element, attribute, value: "" } }));
    });

    it("finds a button that exists twice, at both places", async () => {
        const problem = { kind: "duplicate", id: "cmdkit.lab.R2.Button" };
        const findings = await findingsAfter(edit("ribbondiffs", ACTION, 'Button Id="cmdkit.lab.R1.Button"', 'Button Id="cmdkit.lab.R2.Button"'));
        expect(findings).toEqual(
            ready(
                { part: { kind: "CustomAction", id: ACTION }, blocks: true, problem },
                { part: { kind: "CustomAction", id: "cmdkit.lab.R2.CustomAction" }, blocks: true, problem },
            ),
        );
    });

    // Microsoft does this itself: the app finds "open record" by its fixed id, in the view as well as in the subgrid.
    it("lets a view and a subgrid have a button with the same id", async () => {
        const button = `<Button Id="Mscrm.OpenRecordItem" Command="${COMMAND}" LabelText="Open" />`;
        const inBar = (bar: string) => action(`own.${bar}`, `Mscrm.${bar}.cmdkit_lab.MainTab.Management.Controls._children`, button);
        expect(await findingsAfter((world) => addParts(world, inBar("HomepageGrid"), inBar("SubGrid")))).toEqual(ready());
    });

    it("finds two actions with the same id, wherever they are", async () => {
        const inBar = (bar: string) =>
            action(
                "own.same",
                `Mscrm.${bar}.cmdkit_lab.MainTab.Management.Controls._children`,
                `<Button Id="own.${bar}" Command="${COMMAND}" LabelText="X" />`,
            );
        const finding = { part: { kind: "CustomAction", id: "own.same" }, blocks: true, problem: { kind: "duplicate", id: "own.same" } };
        expect(await findingsAfter((world) => addParts(world, inBar("HomepageGrid"), inBar("SubGrid")))).toEqual(ready(finding, finding));
    });

    it("finds a doubled button also when nothing tells the bar of one of them", async () => {
        const findings = await findingsAfter((world) => {
            world.tables.ribbontabtocommandmaps!.push({ ismanaged: true, controlid: "vendor.Group.Controls", entity: "cmdkit_lab" });
            addParts(
                world,
                action("own.unknown", "vendor.Group.Controls._children", `<Button Id="cmdkit.lab.R1.Button" Command="${COMMAND}" LabelText="R1" />`),
            );
        });
        const problem = { kind: "duplicate", id: "cmdkit.lab.R1.Button" };
        expect(findings).toEqual(ready(...[ACTION, "own.unknown"].map((id) => ({ part: { kind: "CustomAction", id }, blocks: true, problem }))));
    });

    it("lets an action and its button have the same id, as some of Microsoft's do", async () => {
        expect(await findingsAfter(edit("ribbondiffs", ACTION, 'Button Id="cmdkit.lab.R1.Button"', `Button Id="${ACTION}"`))).toEqual(ready());
    });

    it("only warns when a hidden button is not there, because that breaks nothing", async () => {
        const findings = await findingsAfter(
            edit("ribbondiffs", "cmdkit.lab.HideFlow", "Mscrm.Form.cmdkit_lab.SaveAndClose", "Mscrm.Form.cmdkit_lab.LongGone"),
        );
        expect(findings).toEqual(
            ready({
                part: { kind: "HideCustomAction", id: "cmdkit.lab.HideFlow" },
                blocks: false,
                problem: { kind: "missing", what: "place", id: "Mscrm.Form.cmdkit_lab.LongGone" },
            }),
        );
    });

    it("does not take an enable rule for a display rule of the same name", async () => {
        const findings = await findingsAfter(
            edit("ribboncommands", COMMAND, /<DisplayRules>.*<\/DisplayRules>|<DisplayRules \/>/, `<DisplayRules><DisplayRule Id="${RULE}" /></DisplayRules>`),
        );
        expect(findings).toEqual(
            ready({ part: { kind: "CommandDefinition", id: COMMAND }, blocks: true, problem: { kind: "missing", what: "displayRule", id: RULE } }),
        );
    });

    it("accepts an own group with everything Microsoft offers for it: template, text, command of its tab and the page", async () => {
        const findings = await findingsAfter((world) => {
            addParts(
                world,
                group("Mscrm.Templates.Flexible2"),
                `<GroupTemplate Id="own.template"><Layout Title="Large"><OverflowSection Type="OneRow" TemplateAlias="o1" DisplayMode="Large" /></Layout></GroupTemplate>`,
                action(
                    "own.tab",
                    "Mscrm.Tabs._children",
                    '<Tab Id="own.Tab" Command="Mscrm.Form.cmdkit_lab.MainTab" Title="T"><Scaling Id="own.Scaling" /><Groups Id="own.Groups" /></Tab>',
                ),
                `<TabDisplayRule TabCommand="Mscrm.Form.cmdkit_lab.MainTab"><EntityRule AppliesTo="PrimaryEntity" Context="Form" /></TabDisplayRule>`,
            );
        });
        expect(findings).toEqual(ready());
    });

    it.each([
        ["a file of the old client only warns, because copies of Microsoft's commands still name some", "/_static/_common/scripts/RibbonActions.js", false],
        ["the same for its other folder", "/_common/global.ashx", false],
        ["any other path blocks", "/cmdkit_/lab.js", true],
    ])("finds a script that is no web resource, which the app refuses to run: %s", async (_what, file, blocks) => {
        const findings = await findingsAfter(edit("ribboncommands", COMMAND, "$webresource:cmdkit_/lab.js", file));
        expect(findings).toEqual(ready({ part: { kind: "CommandDefinition", id: COMMAND }, blocks, problem: { kind: "missing", what: "file", id: file } }));
    });

    it("accepts a function every browser has, which loads a script without doing anything", async () => {
        expect(await findingsAfter(edit("ribboncommands", COMMAND, "cmdkit.hello", "isNaN"))).toEqual(ready());
    });

    it("accepts a function from another script of the ribbon, because that one may be loaded already", async () => {
        const findings = await findingsAfter((world) => {
            world.tables.webresourceset!.push({ name: "cmdkit_/more.js", webresourcetype: 3, content: btoa("var more = {};") });
            edit("ribboncommands", COMMAND, "cmdkit_/lab.js", "cmdkit_/more.js")(world);
        });
        expect(findings).toEqual(ready());
    });

    it("accepts a function from a script its own script depends on, because the app loads that one too", async () => {
        const findings = await findingsAfter((world) => {
            const dependencyxml = `<Dependencies><Dependency componentType="WebResource"><Library name="cmdkit_/base.js" /></Dependency></Dependencies>`;
            world.tables.webresourceset!.push(
                { name: "cmdkit_/base.js", webresourcetype: 3, content: btoa("base.start = 1;"), dependencyxml: null },
                { name: "cmdkit_/more.js", webresourcetype: 3, content: btoa("var more = {};"), dependencyxml },
            );
            edit("ribboncommands", COMMAND, "cmdkit_/lab.js", "cmdkit_/more.js")(world);
            edit("ribboncommands", COMMAND, "cmdkit.hello", "base.start")(world);
        });
        expect(findings).toEqual(ready());
    });

    it("finds functions whatever the case of the names of their scripts, as the app does", async () => {
        const findings = await findingsAfter((world) => {
            const dependencyxml = `<Dependencies><Dependency componentType="WebResource"><Library name="cmdkit_/base.js" /></Dependency></Dependencies>`;
            world.tables.webresourceset!.push(
                { name: "cmdkit_/Base.js", webresourcetype: 3, content: btoa("base.start = 1;"), dependencyxml: null },
                { name: "cmdkit_/More.js", webresourcetype: 3, content: btoa("var more = {};"), dependencyxml },
            );
            world.tables.webresourceset!.find((row) => row.name === "cmdkit_/lab.js")!.name = "cmdkit_/Lab.js";
            edit("ribboncommands", COMMAND, "cmdkit_/lab.js", "cmdkit_/more.js")(world);
            edit("ribboncommands", COMMAND, "cmdkit.hello", "base.start")(world);
        });
        expect(findings).toEqual(ready());
    });

    it("does not take a function whose name only stands in a picture", async () => {
        const findings = await findingsAfter((world) => {
            world.tables.webresourceset!.find((row) => row.name === "cmdkit_/star.svg")!.content = btoa("<svg><!-- cmdkit.goodbye --></svg>");
            edit("ribboncommands", COMMAND, "cmdkit.hello", "cmdkit.goodbye")(world);
        });
        expect(findings).toMatchObject(ready({ problem: { kind: "missing", what: "function" } }));
    });

    it("finds a missing text, however the reference to it is spelled", async () => {
        const findings = await findingsAfter(edit("ribbondiffs", ACTION, "$LocLabels:cmdkit.lab.R1.Label", "$locLabels:gone"));
        expect(findings).toMatchObject(ready({ problem: { kind: "missing", what: "label", id: "gone" } }));
    });

    // Tried in the real app: a command and a file are found whatever their case. A rule is not, and then the app ignores it.
    it("compares names the way the app does", async () => {
        const commandAndFile = await findingsAfter((world) => {
            edit("ribbondiffs", ACTION, COMMAND, COMMAND.toUpperCase())(world);
            edit("ribbondiffs", "cmdkit.lab.R3.CustomAction", "cmdkit_/star.svg", "CMDKIT_/Star.svg")(world);
        });
        expect(commandAndFile).toEqual(ready());
        const rule = await findingsAfter(edit("ribboncommands", COMMAND, RULE, RULE.toUpperCase()));
        expect(rule).toMatchObject(ready({ problem: { kind: "missing", what: "enableRule" } }));
    });

    it("accepts what an installed solution defines, and places in own groups", async () => {
        const findings = await findingsAfter((world) => {
            world.tables.ribboncommands!.push({ ismanaged: true, command: "vendor.Approve", commanddefinition: "", entity: "cmdkit_lab" });
            world.tables.ribbontabtocommandmaps!.push({ ismanaged: true, controlid: "vendor.Group.Controls", entity: "cmdkit_lab" });
            edit("ribbondiffs", ACTION, `Command="${COMMAND}"`, 'Command="vendor.Approve"')(world);
            edit("ribbondiffs", ACTION, /Location="[^"]*"/, 'Location="vendor.Group.Controls._children"')(world);
            edit("ribbondiffs", "cmdkit.lab.R2.CustomAction", /Location="[^"]*"/, 'Location="cmdkit.lab.R1.Button"')(world);
        });
        expect(findings).toEqual(ready());
    });

    // Tried on a real environment: Dataverse works off the actions by their sequence and drops one whose place is not there yet.
    it.each([
        ["smaller", 20, false],
        ["the same", 110, true],
        ["greater", 200, true],
    ])("lets a button into an own group with a sequence that is %s only when the group is there by then", async (_what, sequence, isFine) => {
        const inGroup = action("own.late", "own.Group.Controls._children", `<Button Id="own.late.Button" Command="${COMMAND}" LabelText="Late" />`);
        const findings = await findingsAfter((world) =>
            addParts(
                world,
                inGroup.replace('Sequence="5"', `Sequence="${sequence}"`),
                group("Mscrm.Templates.Flexible2").replace('Sequence="5"', 'Sequence="110"'),
            ),
        );
        const problem = { kind: "tooEarly", place: "own.Group.Controls", sequence: 110 };
        expect(findings).toEqual(isFine ? ready() : ready({ part: { kind: "CustomAction", id: "own.late" }, blocks: true, problem }));
    });

    it("asks for the sequence of a button in an own group", async () => {
        const inGroup = action("own.late", "own.Group.Controls._children", `<Button Id="own.late.Button" Command="${COMMAND}" LabelText="Late" />`);
        const findings = await findingsAfter((world) => addParts(world, inGroup.replace('Sequence="5"', ""), group("Mscrm.Templates.Flexible2")));
        const problem = { kind: "missingAttribute", element: "CustomAction", attribute: "Sequence" };
        expect(findings).toEqual(ready({ part: { kind: "CustomAction", id: "own.late" }, blocks: true, problem }));
    });

    it("does not take an action for the one that creates its own place", async () => {
        const findings = await findingsAfter((world) =>
            addParts(world, group("Mscrm.Templates.Flexible2").replace(/Location="[^"]*"/, 'Location="own.Group.Controls._children"')),
        );
        expect(findings).toMatchObject(ready({ problem: { kind: "missing", what: "place", id: "own.Group.Controls" } }));
    });

    it("finds two display rules for the same tab", async () => {
        const rule = `<TabDisplayRule TabCommand="Mscrm.Form.cmdkit_lab.MainTab"><EntityRule AppliesTo="PrimaryEntity" Context="Form" /></TabDisplayRule>`;
        const problem = { kind: "duplicate", id: "Mscrm.Form.cmdkit_lab.MainTab" };
        const finding = { part: { kind: "TabDisplayRule", id: "Mscrm.Form.cmdkit_lab.MainTab" }, blocks: true, problem };
        expect(await findingsAfter((world) => addParts(world, rule, rule))).toEqual(ready(finding, finding));
    });

    it("does not take a place Dataverse still lists for an own action that is gone", async () => {
        const findings = await findingsAfter((world) => {
            world.tables.ribbontabtocommandmaps!.push({ ismanaged: false, controlid: "own.Old.Controls", entity: "cmdkit_lab" });
            edit("ribbondiffs", ACTION, /Location="[^"]*"/, 'Location="own.Old.Controls._children"')(world);
        });
        expect(findings).toMatchObject(ready({ problem: { kind: "missing", what: "place", id: "own.Old.Controls" } }));
    });

    it("does not take what only another table defines", async () => {
        const findings = await findingsAfter((world) => {
            world.tables.ribboncommands!.push({ ismanaged: true, command: "vendor.Approve", commanddefinition: "", entity: "account" });
            edit("ribbondiffs", ACTION, `Command="${COMMAND}"`, 'Command="vendor.Approve"')(world);
        });
        expect(findings).toMatchObject(ready({ problem: { kind: "missing", what: "command", id: "vendor.Approve" } }));
    });

    it("says so when it could not check, and shows the buttons all the same", async () => {
        const findings = await findingsAfter(
            () => {},
            (client) => ({ getJson: (url) => (url.startsWith("ribbontabtocommandmaps") ? Promise.reject(new Error("503")) : client.getJson(url)) }),
        );
        expect(findings).toEqual({ status: "failed", reason: "error", message: "503" });
    });
});
