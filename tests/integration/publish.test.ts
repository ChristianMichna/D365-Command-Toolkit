import { describe, expect, it } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { DataverseActions } from "../../src/core/ports";
import { everyControl, loadAppBar } from "../../src/core/ribbon/appBar";
import { loadOwnRibbon, partOf, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { isProven, publishRibbon, type PublishStep } from "../../src/core/ribbon/publish";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { readFile, ribbonFile } from "../../src/core/ribbon/solutionFile";
import { parseXml, writeXml } from "../../src/core/xml/xml";
import { button, edited, withParts, without } from "../support/drafts";

const LAB = { name: "cmdkit_lab", displayName: "Command Lab", traits: [] };

/** Publishes a changed copy of the lab ribbon. `meddle` changes the world after the ribbon was loaded. */
async function publish(change: (ribbon: OwnRibbon) => OwnRibbon, meddle: (world: FakeWorld) => void = () => {}, wrap = (actions: DataverseActions) => actions) {
    const world = demoWorld();
    const client = createFakeDataverseClient(world);
    const sent: string[] = [];
    const fake = createFakeDataverseActions(world);
    const actions = wrap({
        execute: (name, parameters) => {
            sent.push(name);
            return fake.execute(name, parameters);
        },
    });
    const steps: PublishStep[] = [];
    const waits: number[] = [];
    const wait = (ms: number) => Promise.resolve(void waits.push(ms));
    const solutionId = String(world.tables.solutions!.find((solution) => solution.uniquename === "cmdkit_lab")!.solutionid);
    const run = (base: OwnRibbon, draft: OwnRibbon) =>
        publishRibbon({ client, actions, wait, onStep: (step) => steps.push(step) }, { solutionId, table: LAB, base, draft });
    const base = await loadOwnRibbon(client, LAB.name);
    meddle(world);
    const draft = change(base);
    const result = await run(base, draft);
    const inApp = async () => new Map(everyControl(await loadAppBar(client, LAB, "form")).map((control) => [control.id, control]));
    return { result, base, draft, sent, steps, waits, run, inApp, stored: () => loadOwnRibbon(client, LAB.name) };
}
const DONE = { environment: [], solution: true, app: { missing: [], unseen: [] } };

describe("publishing a ribbon", () => {
    it("proves a new, a changed and a deleted button in the environment, the solution and the app", async () => {
        const { result, draft, steps, stored, inApp } = await publish((ribbon) =>
            withParts(
                without(edited(ribbon, "cmdkit.lab.R1.Label", 'description="[^"]*"', 'description="Größer &amp; „besser“ 😀"'), "cmdkit.lab.R2."),
                ...button("own.New", "Neu"),
            ),
        );
        expect(result).toEqual({ kind: "written", proof: DONE });
        expect(result.kind === "written" && isProven(result.proof)).toBe(true);
        expect(steps).toEqual(["check", "import", "publish", "refresh", "prove"]);
        expect(changesBetween(draft, await stored())).toEqual([]);
        const controls = await inApp();
        expect(controls.get("cmdkit.lab.R1.Button")?.label).toBe("Größer & „besser“ 😀");
        expect(controls.get("own.New.Button")?.label).toBe("Neu");
        expect(controls.has("cmdkit.lab.R2.Button")).toBe(false);
    });

    it("brings an old state back to the letter", async () => {
        const { base, stored, run } = await publish((ribbon) => withParts(without(ribbon, "cmdkit.lab.R"), ...button("own.New", "Neu")));
        expect(await run(await stored(), base)).toEqual({ kind: "written", proof: DONE });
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
        const { result, sent } = await publish(
            (ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "Uno"),
            (world) => (world.tables.ribbondiffs = world.tables.ribbondiffs!.filter((row) => row.diffid !== "cmdkit.lab.HideFlow")),
        );
        if (result.kind !== "conflict") throw new Error(result.kind);
        expect(result.current.parts.some((part) => part.id === "cmdkit.lab.HideFlow")).toBe(false);
        expect(sent).toEqual([]);
    });

    it("does not mind that Dataverse drops comments", async () => {
        const { result } = await publish(
            (ribbon) => edited(ribbon, "cmdkit.lab.R1.Command", "<Actions>", "<!-- note --><Actions>"),
            undefined,
            (actions) => ({
                execute: (name, parameters) => {
                    const { CustomizationFile: file } = parameters;
                    const kept = typeof file === "string" ? readFile(file).ribbon : null;
                    const dropped = kept && { ...kept, parts: kept.parts.map(({ xml }) => partOf(parseXml(writeXml(xml).replace(/<!--.*?-->/g, "")))) };
                    return actions.execute(name, dropped ? { ...parameters, CustomizationFile: ribbonFile(dropped) } : parameters);
                },
            }),
        );
        expect(result).toMatchObject({ kind: "written", proof: { environment: [], app: { missing: [] } } });
    });

    it("goes on when the environment already holds the draft, as after a publish that broke off", async () => {
        const first = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "Uno"));
        expect(await first.run(first.base, first.draft)).toEqual({ kind: "written", proof: DONE });
    });

    it("says which step failed, and changes nothing when the import is refused", async () => {
        const refusing = () => ({ execute: () => Promise.reject(new Error("The import was refused.")) });
        const { result, base, stored } = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "Uno"), undefined, refusing);
        expect(result).toEqual({ kind: "failed", step: "import", message: "The import was refused." });
        expect(changesBetween(base, await stored())).toEqual([]);
    });
});

describe("a proof that is missing is no success", () => {
    const uno = (ribbon: OwnRibbon) => edited(ribbon, "cmdkit.lab.R1.Label", "Eins", "Uno");
    const LABEL = { kind: "LocLabel", id: "cmdkit.lab.R1.Label" };
    /** An app that keeps drawing from its old data, as after an import and a publish alone. */
    const stuck = (world: FakeWorld) => (world.appRefreshes = false);
    const proofOf = ({ result }: Awaited<ReturnType<typeof publish>>) => {
        if (result.kind !== "written") throw new Error(result.kind);
        return { ...result.proof, proven: isProven(result.proof) };
    };

    it.each([
        ["a text", uno, [LABEL]],
        ["a new button", (ribbon: OwnRibbon) => withParts(ribbon, ...button("own.New", "Neu")), [{ kind: "CustomAction", id: "own.New.CustomAction" }]],
        [
            "a deleted button",
            (ribbon: OwnRibbon) => without(ribbon, "cmdkit.lab.R2.CustomAction"),
            [{ kind: "CustomAction", id: "cmdkit.lab.R2.CustomAction" }],
        ],
        [
            "another icon",
            (ribbon: OwnRibbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", 'ModernImage="Save"', 'ModernImage="Edit"'),
            [{ kind: "CustomAction", id: "cmdkit.lab.R1.CustomAction" }],
        ],
        [
            "another function",
            (ribbon: OwnRibbon) => edited(ribbon, "cmdkit.lab.R1.Command", "cmdkit.hello", "cmdkit.canRun"),
            [{ kind: "CommandDefinition", id: "cmdkit.lab.R1.Command" }],
        ],
        [
            "another parameter",
            (ribbon: OwnRibbon) => edited(ribbon, "cmdkit.lab.R1.Command", 'Value="PrimaryControl"', 'Value="SelectedControl"'),
            [{ kind: "CommandDefinition", id: "cmdkit.lab.R1.Command" }],
        ],
        [
            "another rule",
            (ribbon: OwnRibbon) => edited(ribbon, "cmdkit.lab.F4.Enable", "Vorschau 1", "Vorschau 9"),
            [{ kind: "EnableRule", id: "cmdkit.lab.F4.Enable" }],
        ],
        [
            "a hidden button that shall come back",
            (ribbon: OwnRibbon) => without(ribbon, "cmdkit.lab.HideFlow"),
            [{ kind: "HideCustomAction", id: "cmdkit.lab.HideFlow" }],
        ],
    ])("notices that the app does not know %s yet, after waiting for it", async (_what, change, missing) => {
        const published = await publish(change, stuck);
        expect(proofOf(published)).toEqual({ ...DONE, app: { missing, unseen: [] }, proven: false });
        const waited = published.waits.reduce((sum, ms) => sum + ms, 0);
        expect(waited).toBeGreaterThanOrEqual(20_000);
        expect(waited).toBeLessThanOrEqual(60_000);
    });

    it("names a change the data of the app does not show", async () => {
        const published = await publish((ribbon) => edited(ribbon, "cmdkit.lab.R1.CustomAction", 'TemplateAlias="o1"', 'TemplateAlias="o2"'));
        expect(proofOf(published)).toMatchObject({ app: { missing: [], unseen: [{ kind: "CustomAction", id: "cmdkit.lab.R1.CustomAction" }] } });
    });

    it("notices that the table is not in the solution", async () => {
        const published = await publish(uno, (world) => (world.tables.solutioncomponents = []));
        expect(proofOf(published)).toMatchObject({ environment: [], solution: false, proven: false });
    });

    it("notices that the environment holds something else", async () => {
        const forgetful = (actions: DataverseActions): DataverseActions => ({
            // Takes the import without a word and does nothing, like Dataverse did with some broken ribbons.
            execute: (name, parameters) => (name === "ImportSolution" ? Promise.resolve({}) : actions.execute(name, parameters)),
        });
        expect(proofOf(await publish(uno, undefined, forgetful))).toMatchObject({ environment: [LABEL], solution: true, proven: false });
    });
});
