import { describe, expect, it } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { DataverseActions, DataverseClient } from "../../src/core/ports";
import { everyControl, loadAppBar, type AppMetadata } from "../../src/core/ribbon/appBar";
import { checkRibbon } from "../../src/core/ribbon/check";
import { loadOwnRibbon, partOf, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { publishRibbon, verdictOf, type PublishStep } from "../../src/core/ribbon/publish";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { readFile, ribbonFile } from "../../src/core/ribbon/solutionFile";
import { loadSurroundings } from "../../src/core/ribbon/surroundings";
import { parseXml, writeXml } from "../../src/core/xml/xml";
import { button, edited, hiddenGroup, menu, moved, overrides, ownGroup, withParts, without } from "../support/drafts";

const LAB = { name: "cmdkit_lab", displayName: "Command Lab", traits: [] };
/** A place only the old client has. */
const OLD_PLACE = { ismanaged: true, entity: null, controlid: "Mscrm.BasicHomeTab.Tools.Controls" };
/** A button of Microsoft on the form, in another group than the own ones. */
const CLOSE = { ismanaged: true, entity: null, controlid: "Mscrm.Form.cmdkit_lab.Close" };
/** A menu of Microsoft in the view. */
const EXPORT_MENU = { ismanaged: true, entity: null, controlid: "Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel.Controls" };
const inExportMenu = button("own.Export", "Export")[0]!
    .replace("Mscrm.Form.cmdkit_lab.MainTab.Save.Controls", EXPORT_MENU.controlid)
    .replace("own.Export.Command", "cmdkit.lab.V1.Command")
    .replace("$LocLabels:own.Export.Label", "Export");
const DELETE_MENU = { ismanaged: true, entity: null, controlid: "Mscrm.HomepageGrid.cmdkit_lab.DeleteMenu" };
const ownDeleteMenu = menu("own.Delete", "A", "B")
    .replace(/Location="[^"]*"/, `Location="${DELETE_MENU.controlid}"`)
    .replace("own.Delete.Menu", DELETE_MENU.controlid)
    .replaceAll("cmdkit.lab.R1.Command", "cmdkit.lab.V1.Command");
const inOwnDeleteMenu = inExportMenu
    .replaceAll("own.Export", "own.Entry")
    .replace(EXPORT_MENU.controlid, "own.Delete.Controls")
    .replace(/^(.*?)Sequence="\d+"/, '$1Sequence="95"');
const hiddenExportMenu = '<HideCustomAction HideActionId="own.HideMenu" Location="Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel" />';
/** Microsoft's menu, added again in another group with the same ids. */
const ownExportMenu = (list: string) =>
    menu("own.Moved", "A")
        .replace(/Location="[^"]*"/, 'Location="Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management.Controls._children"')
        .replace("own.Moved.Menu", list.replace(".Controls", ""))
        .replace("own.Moved.Controls", list)
        .replaceAll("cmdkit.lab.R1.Command", "cmdkit.lab.V1.Command");
const SAME_RULE = '<DisplayRule Id="Mscrm.OutlookRenderTypeWeb"><OutlookRenderTypeRule Type="Web" /></DisplayRule>';
/** An own text in the place of one of Microsoft. */
const ownPdfText = '<LocLabel Id="AppCommon.PDF"><Titles><Title description="Mine" languagecode="1033" /></Titles></LocLabel>';
/** An own button in the place of one of Microsoft, with the same id. */
const ownClose = `<CustomAction Id="own.Close" Location="${CLOSE.controlid}" Sequence="5"><CommandUIDefinition><Button Id="${CLOSE.controlid}" Command="cmdkit.lab.R1.Command" LabelText="Close" Sequence="5" /></CommandUIDefinition></CustomAction>`;
/** A command whose buttons Dataverse keeps from the app. */
const oldCommand = (id: string) =>
    button(id, "Old")[1]!
        .replace(`${id}.Command`, id)
        .replace(/<EnableRules>.*<DisplayRules \/>/, '<EnableRules /><DisplayRules><DisplayRule Id="Mscrm.HideOnModern" /></DisplayRules>');
const action = (id: string) => ({ kind: "CustomAction", id: `${id}.CustomAction` });
type Change = (ribbon: OwnRibbon) => OwnRibbon;

interface Circumstances {
    /** What was published before, when the app still made new copies. */
    earlier?: Change;
    /** What happens after the draft was made. */
    meddle?: (world: FakeWorld) => void;
    wrapActions?: (actions: DataverseActions) => DataverseActions;
    wrapClient?: (client: DataverseClient) => DataverseClient;
}

/** Publishes a changed copy of the lab ribbon. */
async function publish(change: Change, { earlier, meddle, wrapActions = (each) => each, wrapClient = (each) => each }: Circumstances = {}) {
    const world = demoWorld();
    world.tables.ribbontabtocommandmaps!.push(
        OLD_PLACE,
        CLOSE,
        EXPORT_MENU,
        { ...EXPORT_MENU, controlid: EXPORT_MENU.controlid.replace(".Controls", "") },
        DELETE_MENU,
    );
    const client = createFakeDataverseClient(world);
    const fake = createFakeDataverseActions(world);
    const sent: string[] = [];
    const steps: PublishStep[] = [];
    let waited = 0;
    const solutionId = String(world.tables.solutions!.find((solution) => solution.uniquename === "cmdkit_lab")!.solutionid);
    const run = (base: OwnRibbon, draft: OwnRibbon) => {
        const recorded = {
            execute: (name: string, parameters: Record<string, unknown>) => {
                sent.push(name);
                return fake.execute(name, parameters);
            },
        };
        const wait = (ms: number) => Promise.resolve((waited += ms));
        const tools = { client: wrapClient(client), actions: wrapActions(recorded), wait, onStep: (step: PublishStep) => void steps.push(step) };
        return publishRibbon(tools, { solutionId, base, draft });
    };
    const stored = () => loadOwnRibbon(client, LAB.name);
    if (earlier) {
        const start = await stored();
        const { kind } = await publishRibbon(
            { client, actions: fake, wait: () => Promise.reject(new Error("The app did not follow.")), onStep: () => {} },
            { solutionId, base: start, draft: earlier(start) },
        );
        if (kind !== "written") throw new Error(kind);
    }
    const base = await stored();
    const draft = change(base);
    meddle?.(world);
    const result = await run(base, draft);
    const inApp = async () => new Map(everyControl(await loadAppBar(client, LAB, "form")).map((control) => [control.id, control]));
    return { result, base, draft, sent, steps, waited: () => waited, run, inApp, stored };
}
const PROVEN = { kind: "written", proof: { environment: [], app: { missing: [], unseen: [], isRepeat: false }, errors: [] } };

describe("publishing a ribbon", () => {
    it("proves a new, a changed and a deleted button in the environment, the solution and the app", async () => {
        const { result, draft, steps, stored, inApp } = await publish((ribbon) =>
            withParts(
                without(edited(ribbon, "cmdkit.lab.R1.Label", 'description="[^"]*"', 'description="Größer &amp; „besser“ 😀"'), "cmdkit.lab.R2."),
                ...button("own.New", "Neu"),
            ),
        );
        expect(result).toEqual(PROVEN);
        expect(result.kind === "written" && verdictOf(result.proof)).toBe("proven");
        expect(steps).toEqual(["check", "import", "publish", "refresh", "prove"]);
        expect(changesBetween(draft, await stored())).toEqual([]);
        const controls = await inApp();
        expect(controls.get("cmdkit.lab.R1.Button")?.label).toBe("Größer & „besser“ 😀");
        expect(controls.get("own.New.Button")?.label).toBe("Neu");
        expect(controls.has("cmdkit.lab.R2.Button")).toBe(false);
    });

    it("brings an old state back to the letter", async () => {
        const { base, stored, run } = await publish((ribbon) => withParts(without(ribbon, "cmdkit.lab.R"), ...button("own.New", "Neu")));
        expect(await run(await stored(), base)).toEqual(PROVEN);
        expect(changesBetween(base, await stored())).toEqual([]);
    });

    it("can delete everything", async () => {
        const { result, stored } = await publish((ribbon) => ({ ...ribbon, parts: [] }));
        expect(result).toMatchObject({ kind: "written", proof: { environment: [], app: { missing: [] } } });
        expect((await stored()).parts).toEqual([]);
    });

    it("sends nothing when the draft is broken, and says why", async () => {
        const { result, sent } = await publish((ribbon) => without(ribbon, "cmdkit.lab.R1.Command"));
        expect(result).toMatchObject({ kind: "blocked", findings: [{ problem: { kind: "missing", what: "command", id: "cmdkit.lab.R1.Command" } }] });
        expect(sent).toEqual([]);
    });

    it("sends nothing when somebody else has published since, and shows their state", async () => {
        const { result, sent } = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "Uno"), {
            meddle: (world) => (world.tables.ribbondiffs = world.tables.ribbondiffs!.filter((row) => row.diffid !== "cmdkit.lab.HideFlow")),
        });
        if (result.kind !== "conflict") throw new Error(result.kind);
        expect(result.current.parts.some((part) => part.id === "cmdkit.lab.HideFlow")).toBe(false);
        expect(sent).toEqual([]);
    });

    it("does not mind that Dataverse drops comments", async () => {
        const { result } = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.Command", "<Actions>", "<!-- note --><Actions>"), {
            wrapActions: (actions) => ({
                execute: (name, parameters) => {
                    const { CustomizationFile: file } = parameters;
                    const kept = typeof file === "string" ? readFile(file).ribbon : null;
                    const dropped = kept && { ...kept, parts: kept.parts.map(({ xml }) => partOf(parseXml(writeXml(xml).replace(/<!--.*?-->/g, "")))) };
                    return actions.execute(name, dropped ? { ...parameters, CustomizationFile: ribbonFile(dropped) } : parameters);
                },
            }),
        });
        expect(result).toMatchObject({ kind: "written", proof: { environment: [], app: { missing: [] } } });
    });

    it("goes on when the environment already holds the draft, as after a publish that broke off", async () => {
        const first = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "Uno"));
        expect(await first.run(first.base, first.draft)).toEqual(PROVEN);
    });

    it("takes a language out of a text, over a ribbon that is as sound as the draft", async () => {
        const german = '<Title description="Eins" languagecode="1031" />';
        const imported: OwnRibbon[] = [];
        const listening = (actions: DataverseActions): DataverseActions => ({
            execute: (name, parameters) => {
                const { ribbon } = name === "ImportSolution" ? readFile(String(parameters.CustomizationFile)) : { ribbon: null };
                if (ribbon) imported.push(ribbon);
                return actions.execute(name, parameters);
            },
        });
        const { result, sent, stored, draft } = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", german, ""), {
            earlier: (ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "</Titles>", `${german}</Titles>`),
            wrapActions: listening,
        });
        // The app only shows the language of the user, so it cannot tell that another one is gone.
        const unseen = [{ kind: "LocLabel", id: "cmdkit.lab.R1.Label" }];
        expect(result).toEqual({ kind: "written", proof: { environment: [], app: { missing: [], unseen, isRepeat: false }, errors: [] } });
        expect(changesBetween(draft, await stored())).toEqual([]);
        expect(sent).toEqual(["ImportSolution", "PublishXml", "ImportSolution", "PublishXml", "ImportSolution"]);
        const world = demoWorld();
        for (const ribbon of imported) {
            const surroundings = await loadSurroundings(createFakeDataverseClient(world), ribbon);
            expect(checkRibbon(ribbon, surroundings).filter((finding) => finding.blocks)).toEqual([]);
        }
        const button = writeXml(imported[0]!.parts.find((part) => part.id === "cmdkit.lab.R1.CustomAction")!.xml);
        expect(button).toContain('LabelText="Eins &amp; &lt;Zwei&gt;"');
    });

    it("sends nothing when the table is not part of the solution", async () => {
        const { result, sent } = await publish((ribbon) => ribbon, { meddle: (world) => (world.tables.solutioncomponents = []) });
        expect(result).toEqual({ kind: "notInSolution" });
        expect(sent).toEqual([]);
    });

    it("says which step failed, and changes nothing when the import is refused", async () => {
        const refusing = () => ({ execute: () => Promise.reject(new Error("The import was refused.")) });
        const { result, base, stored } = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "Uno"), { wrapActions: refusing });
        expect(result).toEqual({ kind: "failed", step: "import", message: "The import was refused." });
        expect(changesBetween(base, await stored())).toEqual([]);
    });
});

describe("what the app does not know is never taken for published", () => {
    const uno: Change = (ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "Uno");
    const part = (kind: string, id: string) => ({ kind, id });
    /** An app that keeps drawing from its old data, as after an import and a publish alone. */
    const stuck = { meddle: (world: FakeWorld) => (world.appRefreshes = false) };
    const proofOf = ({ result }: Awaited<ReturnType<typeof publish>>) => {
        if (result.kind !== "written") throw new Error(JSON.stringify(result));
        return { ...result.proof, verdict: verdictOf(result.proof) };
    };

    it.each<[string, Change, Array<{ kind: string; id: string }>, Change?]>([
        ["a text", uno, [part("LocLabel", "cmdkit.lab.R1.Label")]],
        [
            "a new button",
            (ribbon) => withParts(ribbon, ...button("own.New", "Neu")),
            [action("own.New"), part("CommandDefinition", "own.New.Command"), part("EnableRule", "own.New.Enable")],
        ],
        ["a new button in a menu of Microsoft", (ribbon) => withParts(ribbon, inExportMenu), [action("own.Export")]],
        [
            "a button that shall take the place of another",
            (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", "MainTab.Save.Controls._children", "Close"),
            [action("cmdkit.lab.R1")],
        ],
        [
            "a button that leaves for a place of the old client",
            (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", "Mscrm.Form.cmdkit_lab.MainTab.Save.Controls", OLD_PLACE.controlid),
            [action("cmdkit.lab.R1")],
        ],
        [
            "a button that shall no longer be in the app",
            (ribbon) => withParts(edited(ribbon, "cmdkit.lab.R1.CustomAction", 'Command="cmdkit.lab.R1.Command"', 'Command="own.Old"'), oldCommand("own.Old")),
            [action("cmdkit.lab.R1")],
        ],
        [
            "a button that shall come into the app",
            (ribbon) => withParts(without(ribbon, "own.Old.Command"), button("own.Old", "Old")[1]!),
            [part("CommandDefinition", "own.Old.Command")],
            (ribbon) => withParts(ribbon, ...button("own.Old", "Old").filter((xml) => !xml.startsWith("<Command")), oldCommand("own.Old.Command")),
        ],
        [
            "a new menu with an entry the app will not show",
            (ribbon) =>
                withParts(
                    ribbon,
                    menu("own.Flyout", "A", "B").replace('Command="cmdkit.lab.R1.Command" LabelText="B"', 'Command="own.Old" LabelText="B"'),
                    oldCommand("own.Old"),
                ),
            [action("own.Flyout")],
        ],
        ["an own group", (ribbon) => withParts(ribbon, ...ownGroup("own.Group")), [action("own.Group"), action("own.Group.B")]],
        [
            "a button of Microsoft that was hidden before and is added in another group now",
            (ribbon) => withParts(ribbon, moved(CLOSE.controlid)[1]!),
            [action(CLOSE.controlid)],
            (ribbon) => withParts(ribbon, moved(CLOSE.controlid)[0]!),
        ],
        [
            "a new entry in a menu that has taken the place of one of Microsoft",
            (ribbon) => withParts(ribbon, inOwnDeleteMenu),
            [action("own.Entry")],
            (ribbon) => withParts(ribbon, ownDeleteMenu),
        ],
        [
            "a new entry in a moved menu of Microsoft",
            (ribbon) => withParts(ribbon, inExportMenu),
            [action("own.Export")],
            (ribbon) => withParts(ribbon, hiddenExportMenu, ownExportMenu(EXPORT_MENU.controlid)),
        ],
        [
            "a new entry in a menu with another id that has taken the place of one of Microsoft",
            (ribbon) => withParts(ribbon, inOwnDeleteMenu),
            [action("own.Entry")],
            (ribbon) => withParts(ribbon, ownDeleteMenu.replaceAll(DELETE_MENU.controlid, "own.Delete.Menu").replace("own.Delete.Menu", DELETE_MENU.controlid)),
        ],
        [
            "another version of a rule the tool cannot compare",
            (ribbon) => edited(ribbon, "cmdkit.lab.F4.Enable", "<ValueRule[^>]*>", '<SkuRule Sku="Online" />'),
            [part("EnableRule", "cmdkit.lab.F4.Enable")],
        ],
        ["a menu of Microsoft with other entries", (ribbon) => withParts(ribbon, ownDeleteMenu), [action("own.Delete")]],
        ["a copy of a rule of Microsoft that asks for the same", (ribbon) => withParts(ribbon, SAME_RULE), [part("DisplayRule", "Mscrm.OutlookRenderTypeWeb")]],
        [
            "a hidden button that is another one now",
            (ribbon) => edited(ribbon, "cmdkit.lab.HideFlow", 'Location="[^"]*"', `Location="${OLD_PLACE.controlid}"`),
            [part("HideCustomAction", "cmdkit.lab.HideFlow")],
        ],
        ["a hidden group", (ribbon) => withParts(ribbon, hiddenGroup("Actions")), [part("HideCustomAction", "cmdkit.lab.HideActions")]],
        ["a deleted button", (ribbon) => without(ribbon, "cmdkit.lab.R2.CustomAction"), [action("cmdkit.lab.R2")]],
        ["a button in another group", (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", "MainTab.Save", "MainTab.Actions"), [action("cmdkit.lab.R1")]],
        [
            "a menu with an entry less",
            (ribbon) => withParts(without(ribbon, "own.Flyout"), menu("own.Flyout", "A")),
            [action("own.Flyout")],
            (ribbon) => withParts(ribbon, menu("own.Flyout", "A", "B")),
        ],
        ["another icon", (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", 'ModernImage="Save"', 'ModernImage="Edit"'), [action("cmdkit.lab.R1")]],
        [
            "another function",
            (ribbon) => edited(ribbon, "cmdkit.lab.R1.Command", "cmdkit.hello", "cmdkit.canRun"),
            [part("CommandDefinition", "cmdkit.lab.R1.Command")],
        ],
        [
            "another parameter",
            (ribbon) => edited(ribbon, "cmdkit.lab.R1.Command", 'Value="PrimaryControl"', 'Value="SelectedControl"'),
            [part("CommandDefinition", "cmdkit.lab.R1.Command")],
        ],
        ["another rule", (ribbon) => edited(ribbon, "cmdkit.lab.F4.Enable", "Vorschau 1", "Vorschau 9"), [part("EnableRule", "cmdkit.lab.F4.Enable")]],
        ["a hidden button that shall come back", (ribbon) => without(ribbon, "cmdkit.lab.HideFlow"), [part("HideCustomAction", "cmdkit.lab.HideFlow")]],
        [
            "changes to parts of Microsoft",
            (ribbon) => withParts(ribbon, ...overrides),
            [part("HideCustomAction", "cmdkit.lab.HideDelete"), part("CommandDefinition", "Mscrm.SavePrimary"), part("EnableRule", "Mscrm.CanWritePrimary")],
        ],
        [
            "parts of Microsoft that shall come back",
            (ribbon) => without(without(ribbon, "Mscrm."), "cmdkit.lab.HideDelete"),
            [part("HideCustomAction", "cmdkit.lab.HideDelete"), part("CommandDefinition", "Mscrm.SavePrimary"), part("EnableRule", "Mscrm.CanWritePrimary")],
            (ribbon) => withParts(ribbon, ...overrides),
        ],
    ])("notices %s, after waiting for it", async (_what, change, missing, earlier) => {
        const published = await publish(change, { ...stuck, ...(earlier && { earlier }) });
        const { app, ...rest } = proofOf(published);
        expect(rest).toEqual({ environment: [], errors: [], verdict: "missing" });
        expect(app?.missing).toHaveLength(missing.length);
        expect(app?.missing).toEqual(expect.arrayContaining(missing));
        expect(app?.unseen).toEqual([]);
        expect(published.waited()).toBeGreaterThanOrEqual(20_000);
        expect(published.waited()).toBeLessThanOrEqual(60_000);
    });

    it("looks up everything when a publish that broke off is repeated", async () => {
        const unchanged = await publish((ribbon) => ribbon, {
            meddle: (world) => {
                stuck.meddle(world);
                (world.bars.Form as { Labels: Array<{ Value: string }> }).Labels[0]!.Value = "Old";
            },
        });
        expect(proofOf(unchanged)).toMatchObject({ verdict: "missing", app: { missing: [{ kind: "LocLabel" }] } });
    });

    it("finds what the app still has of a deleted button when a publish that broke off is repeated", async () => {
        const deleted = await publish((ribbon) => without(ribbon, "cmdkit.lab.R2."), stuck);
        const app = { missing: [part("Button", "cmdkit.lab.R2.Button"), part("CommandDefinition", "cmdkit.lab.R2.Command")] };
        const repeated = await deleted.run(deleted.draft, deleted.draft);
        expect(repeated).toMatchObject({ kind: "written", proof: { environment: [], app: { missing: expect.arrayContaining(app.missing) as unknown } } });
    });

    it.each<[string, Change, Change?]>([
        ["a deleted text that had replaced one of Microsoft", (ribbon) => without(ribbon, "AppCommon.PDF"), (ribbon) => withParts(ribbon, ownPdfText)],
        ["a layout for the old client", (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", 'TemplateAlias="o1"', 'TemplateAlias="o2"')],
    ])("never proves a repeated publish, because nobody knows what had been there: %s", async (_what, change, earlier) => {
        const first = await publish(change, { ...stuck, ...(earlier && { earlier }) });
        const repeated = await first.run(first.draft, first.draft);
        expect(repeated).toMatchObject({ proof: { app: { isRepeat: true } } });
        expect(repeated.kind === "written" && verdictOf(repeated.proof)).toBe("notVisible");
    });

    it("finds a button left over in the subgrid although the view has one with the same id", async () => {
        const inBar = (bar: string) =>
            `<CustomAction Id="own.${bar}" Location="Mscrm.${bar}.cmdkit_lab.MainTab.Management.Controls._children" Sequence="5"><CommandUIDefinition><Button Id="own.Both" Command="cmdkit.lab.V1.Command" LabelText="Both" Sequence="5" /></CommandUIDefinition></CustomAction>`;
        const first = await publish((ribbon) => without(ribbon, "own.SubGrid"), {
            ...stuck,
            earlier: (ribbon) => withParts(ribbon, inBar("HomepageGrid"), inBar("SubGrid")),
        });
        expect(proofOf(first)).toMatchObject({ app: { missing: [part("CustomAction", "own.SubGrid")] } });
        expect(await first.run(first.draft, first.draft)).toMatchObject({ proof: { app: { missing: [part("Button", "own.Both")] } } });
    });

    it("finds a hidden button and a rule left over when a publish that broke off is repeated", async () => {
        const first = await publish((ribbon) => without(without(ribbon, "Mscrm."), "cmdkit.lab.HideDelete"), {
            ...stuck,
            earlier: (ribbon) => withParts(ribbon, ...overrides),
        });
        const left = [part("HideCustomAction", "cmdkit.lab.HideDelete"), part("EnableRule", "Mscrm.CanWritePrimary")];
        const repeated = await first.run(first.draft, first.draft);
        expect(repeated).toMatchObject({ proof: { app: { missing: expect.arrayContaining(left) as unknown } } });
    });

    it("notices that the app has lost a moved button of Microsoft", async () => {
        const published = await publish((ribbon) => withParts(ribbon, ...moved(CLOSE.controlid)), {
            wrapClient: (client) => ({
                getJson: async (url) => {
                    const answer = await client.getJson(url);
                    if (!url.startsWith("GetClientMetadata")) return answer;
                    const lost = JSON.stringify(answer).replaceAll(`\\"Id\\":\\"${CLOSE.controlid}\\"`, '\\"Id\\":\\"other\\"');
                    return JSON.parse(lost) as unknown;
                },
            }),
        });
        expect(proofOf(published)).toMatchObject({ verdict: "missing", app: { missing: [action(CLOSE.controlid)] } });
    });

    describe("an own button that got lost with the menu it stood in", () => {
        // It is still in the subgrid, which must not hide the loss.
        const inSubgrid =
            '<CustomAction Id="own.SubGrid" Location="Mscrm.SubGrid.cmdkit_lab.MainTab.Management.Controls._children" Sequence="5"><CommandUIDefinition><Button Id="own.Export.Button" Command="cmdkit.lab.V1.Command" LabelText="Export" Sequence="5" /></CommandUIDefinition></CustomAction>';
        const earlier: Change = (ribbon) => withParts(ribbon, inExportMenu.replace(/Sequence="\d+"/, 'Sequence="5"'), inSubgrid);
        const moving: Change = (ribbon) => withParts(ribbon, hiddenExportMenu, ownExportMenu(EXPORT_MENU.controlid));
        const replacing: Change = (ribbon) =>
            withParts(ribbon, ownExportMenu("own.List.Controls").replace(/Location="[^"]*"/, 'Location="Mscrm.HomepageGrid.cmdkit_lab.ExportToExcel"'));

        it.each([
            ["moved", moving],
            ["replaced", replacing],
        ])("is noticed: %s", async (_what, change) => {
            expect(proofOf(await publish(change, { earlier }))).toMatchObject({ verdict: "missing", app: { missing: [action("own.Export")] } });
        });

        it.each<[string, Change, object]>([
            ["moved", moving, { missing: [action("own.Export")] }],
            // Nothing tells anymore that the button belonged into the bar.
            ["replaced", replacing, { missing: [], unseen: [action("own.Export")] }],
        ])("is not forgotten when the same publish is repeated: %s", async (_what, change, app) => {
            const first = await publish(change, { earlier });
            expect(await first.run(first.base, first.draft)).toMatchObject({ kind: "written", proof: { app } });
        });

        it("is noticed although the look before the publish failed", async () => {
            let looks = 0;
            const wrapClient = (client: DataverseClient): DataverseClient => ({
                getJson: (url) => (url.startsWith("GetClientMetadata") && looks++ < 3 ? Promise.reject(new Error("503")) : client.getJson(url)),
            });
            expect(proofOf(await publish(moving, { earlier, wrapClient }))).toMatchObject({ app: { missing: [action("own.Export")] } });
        });
    });

    it("does not take an own button for the one of Microsoft it had replaced", async () => {
        const published = await publish(
            (ribbon) => edited(ribbon, "own.Close", 'Location="[^"]*"', 'Location="Mscrm.Form.cmdkit_lab.MainTab.Actions.Controls._children"'),
            { ...stuck, earlier: (ribbon) => withParts(ribbon, ownClose) },
        );
        expect(proofOf(published).verdict).toBe("notVisible");
    });

    it("notices a text that is new in the form but still old in the view", async () => {
        const inView =
            '<CustomAction Id="own.View" Location="Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management.Controls._children" Sequence="5"><CommandUIDefinition><Button Id="own.View.Button" Command="cmdkit.lab.V1.Command" LabelText="$LocLabels:cmdkit.lab.R1.Label" Sequence="5" /></CommandUIDefinition></CustomAction>';
        let oldView = "";
        const published = await publish(uno, {
            earlier: (ribbon) => withParts(ribbon, inView),
            meddle: (world) => void (oldView = JSON.stringify(world.bars.HomePageGrid)),
            wrapClient: (client) => ({
                getJson: (url) =>
                    url.startsWith("GetClientMetadata") && url.includes("HomePageGrid") ? Promise.resolve({ Metadata: oldView }) : client.getJson(url),
            }),
        });
        expect(proofOf(published)).toMatchObject({ verdict: "missing", app: { missing: [part("LocLabel", "cmdkit.lab.R1.Label")] } });
    });

    it.each([
        ["no bars", (world: FakeWorld) => (world.bars = {})],
        [
            "bars without a ribbon",
            (world: FakeWorld) => (world.bars = { Form: { Ribbons: [] }, HomePageGrid: { Ribbons: [] }, SubGridStandard: { Ribbons: [] } }),
        ],
    ])("does not take app data with %s for a proof that a button is gone", async (_what, meddle) => {
        const published = await publish((ribbon) => without(ribbon, "cmdkit.lab.R2.CustomAction"), {
            meddle: (world) => {
                stuck.meddle(world);
                meddle(world);
            },
        });
        expect(proofOf(published)).toMatchObject({ environment: [], app: null, verdict: "missing" });
    });

    it("tries again when a look at the app fails, and keeps what it found elsewhere", async () => {
        const failing = (times: number) => {
            let left = times;
            return (client: DataverseClient): DataverseClient => ({
                getJson: (url) => (url.startsWith("GetClientMetadata") && left-- > 0 ? Promise.reject(new Error("503")) : client.getJson(url)),
            });
        };
        expect((await publish(uno, { wrapClient: failing(6) })).result).toEqual(PROVEN);
        expect(proofOf(await publish(uno, { wrapClient: failing(Infinity) }))).toEqual({ environment: [], app: null, errors: ["503"], verdict: "missing" });
    });

    it.each<[string, Change, { kind: string; id: string }]>([
        [
            "a layout for the old client",
            (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", 'TemplateAlias="o1"', 'TemplateAlias="o2"'),
            action("cmdkit.lab.R1"),
        ],
        [
            "a rule nobody uses",
            (ribbon) => withParts(ribbon, '<EnableRule Id="own.Unused"><FormStateRule State="Create" /></EnableRule>'),
            part("EnableRule", "own.Unused"),
        ],
        ["a template that is gone", (ribbon) => without(ribbon, "own.Template"), part("GroupTemplate", "own.Template")],
    ])("does not claim to have seen %s", async (_what, change, unseen) => {
        const template =
            '<GroupTemplate Id="own.Template"><Layout Title="L"><OverflowSection Type="OneRow" TemplateAlias="o1" DisplayMode="Large" /></Layout></GroupTemplate>';
        const published = await publish(change, { earlier: (ribbon) => withParts(ribbon, template) });
        expect(proofOf(published)).toEqual({ environment: [], app: { missing: [], unseen: [unseen], isRepeat: false }, errors: [], verdict: "notVisible" });
    });

    it.each([
        ["the lab hides the other button", "Mscrm.Form.cmdkit_lab.SaveAndClose"],
        ["the other button is one of the old client", OLD_PLACE.controlid],
    ])("does not take a place that was empty before for one a button has taken: %s", async (_why, place) => {
        const change: Change = (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", 'Location="[^"]*"', `Location="${place}"`);
        expect(proofOf(await publish(change, stuck)).verdict).toBe("notVisible");
    });

    it("does not claim to have seen a new version of a rule the tool cannot compare", async () => {
        const change: Change = (ribbon) => edited(ribbon, "cmdkit.lab.F4.Enable", "<ValueRule[^>]*>", '<SkuRule Sku="Online" />');
        const published = await publish(change, {
            meddle: (world) => {
                stuck.meddle(world);
                world.bars = JSON.parse(JSON.stringify(world.bars).replaceAll('"Vorschau 1"', '"something else"')) as FakeWorld["bars"];
            },
        });
        expect(proofOf(published)).toMatchObject({ verdict: "notVisible", app: { unseen: [part("EnableRule", "cmdkit.lab.F4.Enable")] } });
    });

    it("can delete two menus of which each one stands in the other", async () => {
        let world = demoWorld();
        const { run, stored } = await publish((ribbon) => ribbon, { meddle: (used) => void (world = used) });
        const inside = (id: string, other: string) => menu(id, "A").replace(/Location="[^"]*"/, `Location="${other}.Controls._children"`);
        for (const [id, other] of [["own.One", "own.Two"] as const, ["own.Two", "own.One"] as const])
            world.tables.ribbondiffs!.push({ ismanaged: false, entity: LAB.name, diffid: `${id}.CustomAction`, rdx: inside(id, other) });
        const base = await stored();
        expect(base.parts.filter(({ id }) => id.startsWith("own."))).toHaveLength(2);
        expect(await run(base, without(base, "own."))).toMatchObject({ kind: "written", proof: { environment: [], app: { missing: [] } } });
    });

    it("notices that the environment holds something else", async () => {
        // Takes the import without a word and does nothing, like Dataverse did with some broken ribbons.
        const forgetful = (actions: DataverseActions): DataverseActions => ({
            execute: (name, parameters) => (name === "ImportSolution" ? Promise.resolve({}) : actions.execute(name, parameters)),
        });
        expect(proofOf(await publish(uno, { wrapActions: forgetful }))).toMatchObject({
            environment: [part("LocLabel", "cmdkit.lab.R1.Label")],
            verdict: "missing",
        });
    });
});

describe("a publish that worked is not reported as missing", () => {
    it.each<[string, Change, Change?]>([
        ["a new button in a menu of Microsoft", (ribbon) => withParts(ribbon, inExportMenu)],
        ["an own group", (ribbon) => withParts(ribbon, ...ownGroup("own.Group"))],
        ["other entries in a menu of Microsoft", (ribbon) => withParts(ribbon, ownDeleteMenu)],
        [
            "an own group in the place of one of Microsoft, with the same id",
            (ribbon) => withParts(ribbon, ownGroup("Mscrm.Form.cmdkit_lab.MainTab.Actions")[0]!.replace("MainTab.Groups._children", "MainTab.Actions")),
        ],
        ["hiding a group with own buttons in it", (ribbon) => withParts(ribbon, hiddenGroup("Save"))],
        ["moving a button of Microsoft", (ribbon) => withParts(ribbon, ...moved(CLOSE.controlid))],
        ["putting a button in the place of another", (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", "MainTab.Save.Controls._children", "Close")],
        [
            "putting that button back among the others",
            (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", "Mscrm.Form.cmdkit_lab.Close", "Mscrm.Form.cmdkit_lab.MainTab.Save.Controls._children"),
            (ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", "MainTab.Save.Controls._children", "Close"),
        ],
        ["deleting an own text that had replaced one of Microsoft", (ribbon) => without(ribbon, "AppCommon.PDF"), (ribbon) => withParts(ribbon, ownPdfText)],
        [
            "parts of Microsoft that come back",
            (ribbon) => without(without(ribbon, "Mscrm."), "cmdkit.lab.HideDelete"),
            (ribbon) => withParts(ribbon, ...overrides),
        ],
    ])("%s", async (_what, change, earlier) => {
        const { result } = await publish(change, earlier && { earlier });
        expect(result).toEqual(PROVEN);
    });

    it("repeating a publish when the ribbon for all tables has an own button too", async () => {
        const shared = button("own.Shared", "Shared")[0]!.replaceAll("cmdkit_lab", "{!EntityLogicalName}");
        const inApp = { Id: "own.Shared.Button", Command: "Mscrm.SavePrimary", SolutionUniqueName: "Active" };
        const { result } = await publish((ribbon) => ribbon, {
            meddle: (world) => {
                world.tables.ribbondiffs!.push({ ismanaged: false, entity: null, diffid: "own.Shared.CustomAction", rdx: shared });
                world.appRefreshes = false;
                (world.bars.Form as AppMetadata).Ribbons?.[0]?.Layout?.Tabs?.Tab?.[0]?.Groups?.Group?.[0]?.Controls?.Items?.push(inApp);
            },
        });
        expect(result).toMatchObject({ proof: { app: { missing: [] } } });
    });

    it("repeating a publish when own buttons sit in a hidden group", async () => {
        const { result } = await publish((ribbon) => ribbon, { earlier: (ribbon) => withParts(ribbon, hiddenGroup("Save")) });
        expect(result).toMatchObject({ proof: { app: { missing: [] } } });
    });

    it("a menu without a command and an entry somebody adds to it, which Dataverse keeps from the app", async () => {
        const withoutCommand = menu("own.Flyout", "A").replace(' Command="cmdkit.lab.R1.Command" LabelText="Menu"', ' LabelText="Menu"');
        const entry = button("own.Entry", "Entry")[0]!
            .replace("Mscrm.Form.cmdkit_lab.MainTab.Save.Controls", "own.Flyout.Controls")
            .replace("own.Entry.Command", "cmdkit.lab.R1.Command")
            .replace("$LocLabels:own.Entry.Label", "Entry")
            .replace('Sequence="55"', 'Sequence="95"');
        const { result } = await publish((ribbon) => withParts(ribbon, withoutCommand, entry));
        const unseen = [action("own.Flyout"), action("own.Entry")];
        expect(result).toMatchObject({ proof: { app: { missing: [], unseen } } });
    });

    it("another id for an action, which the app does not know at all", async () => {
        const { result } = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", 'Id="cmdkit.lab.R1.CustomAction"', 'Id="own.Renamed"'));
        const unseen = [
            { kind: "CustomAction", id: "cmdkit.lab.R1.CustomAction" },
            { kind: "CustomAction", id: "own.Renamed" },
        ];
        expect(result).toEqual({ kind: "written", proof: { environment: [], app: { missing: [], unseen, isRepeat: false }, errors: [] } });
    });

    // Tried on a real environment, and none of Microsoft's own buttons with these rules is in the data of the app.
    it.each(["Mscrm.HideOnModern", "Mscrm.HideOnCommandBar"])("a button Dataverse keeps from the app because of the rule %s", async (rule) => {
        const { result } = await publish(
            (ribbon) => {
                const hidden = button("own.Old", "Old").map((part) =>
                    part.replace("<DisplayRules />", `<DisplayRules><DisplayRule Id="${rule}" /></DisplayRules>`),
                );
                return withParts(ribbon, ...hidden);
            },
            { meddle: (world) => world.tables.ribbonrules!.push({ ismanaged: true, entity: null, ruleid: rule, ruletype: 2 }) },
        );
        expect(result.kind === "written" && verdictOf(result.proof)).toBe("notVisible");
    });

    it("a button in a place of the old client, which the app never shows", async () => {
        const { result } = await publish((ribbon) => {
            const [created, ...others] = button("own.Old", "Old");
            return withParts(ribbon, created!.replace("Mscrm.Form.cmdkit_lab.MainTab.Save.Controls", OLD_PLACE.controlid), ...others);
        });
        expect(result).toMatchObject({
            proof: { environment: [], app: { missing: [], unseen: expect.arrayContaining([{ kind: "CustomAction", id: "own.Old.CustomAction" }]) as unknown } },
        });
    });
});
