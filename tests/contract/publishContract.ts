/**
 * What an environment must do when the tool publishes, whether it is the in-memory fake or a live one. It changes the lab
 * table `cmdkit_lab` and puts it back.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { DataverseActions, DataverseClient } from "../../src/core/ports";
import { loadAppBar } from "../../src/core/ribbon/appBar";
import { proveInApp } from "../../src/core/ribbon/appProof";
import { addButton, addCondition, removeCondition, setFunction } from "../../src/core/ribbon/commandEditing";
import { draftBar } from "../../src/core/ribbon/draftBar";
import { deleteButton, moveButton, setText } from "../../src/core/ribbon/editing";
import { createHistory, ribbonOf } from "../../src/core/ribbon/history";
import { loadOwnRibbon, loadSharedParts, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { publishRibbon } from "../../src/core/ribbon/publish";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { loadSurroundings } from "../../src/core/ribbon/surroundings";
import { loadSolutions } from "../../src/core/solutions";
import { withoutAddedRule } from "../support/bars";
import { button, edited, hiddenGroup, menu, moved, overrides, ownGroup, withParts, without } from "../support/drafts";
import { memoryStore } from "../support/publishing";

const table = "cmdkit_lab";

export function describePublishContract(name: string, client: DataverseClient, actions: DataverseActions): void {
    describe(`Publish contract: ${name}`, () => {
        let solutionId: string;
        let original: OwnRibbon;
        const history = createHistory(memoryStore(), name);

        beforeAll(async () => {
            solutionId = (await loadSolutions(client)).find((solution) => solution.name === "cmdkit_lab")!.id;
            original = await loadOwnRibbon(client, table);
        });
        /** Publishes on top of what the environment holds, and expects every change to be found, but for those the app cannot show. */
        const publish = async (change: (current: OwnRibbon) => OwnRibbon, unseen: string[] = []) => {
            const base = await loadOwnRibbon(client, table);
            const draft = change(base);
            const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
            const result = await publishRibbon({ client, actions, history, wait, onStep: () => {} }, { solutionId, base, draft });
            expect(result).toMatchObject({ kind: "written", proof: { environment: [], app: { missing: [] } } });
            expect(result.kind === "written" && result.proof.app?.unseen.map((part) => part.id).sort()).toEqual(unseen);
        };

        it("brings new, changed, deleted, hidden and no longer hidden buttons and changes to Microsoft's parts into the app", async () => {
            const label = '$&<Title description="Größer &amp; „besser“ 😀" languagecode="1031" />';
            await publish((current) => {
                const changed = edited(without(without(current, "cmdkit.lab.R2."), "cmdkit.lab.HideFlow"), "cmdkit.lab.R1.Label", "<Title [^>]*>", label);
                const renamed = edited(changed, "cmdkit.lab.R1.Label", 'description="[^"]*"', 'description="Größer &amp; „besser“ 😀"');
                return withParts(
                    renamed,
                    ...button("cmdkit.lab.New", "Neu &lt;1&gt;"),
                    menu("cmdkit.lab.Flyout", "A", "B"),
                    ...moved("Mscrm.Form.cmdkit_lab.Assign"),
                    hiddenGroup("Workflow"),
                    ...ownGroup("cmdkit.lab.Group"),
                    ...overrides,
                );
            });
        }, 180_000);

        it("moves a button, takes an entry out of a menu, brings back what Microsoft had and keeps a button of the old client from the app", async () => {
            const oldRule = '<DisplayRules><DisplayRule Id="Mscrm.HideOnModern" /></DisplayRules>';
            const [action, command, rule] = button("cmdkit.lab.Old", "Old").map((part) =>
                part.replace("<DisplayRules />", oldRule).replace("$LocLabels:cmdkit.lab.Old.Label", "Old"),
            );
            const old = [action!, command!, rule!];
            await publish(
                (current) => {
                    const elsewhere = edited(current, "cmdkit.lab.New.CustomAction", "MainTab.Save.Controls", "MainTab.Actions.Controls");
                    const shorter = withParts(without(elsewhere, "cmdkit.lab.Flyout."), menu("cmdkit.lab.Flyout", "A"));
                    return withParts(without(without(shorter, "cmdkit.lab.Hide"), "Mscrm."), ...old);
                },
                ["cmdkit.lab.Old.Command", "cmdkit.lab.Old.CustomAction", "cmdkit.lab.Old.Enable"],
            );
        }, 180_000);

        it("shows edited and new buttons the way the preview of the draft did", async () => {
            const lab = { name: table, displayName: "Command Lab", traits: [] };
            const buttonOf = (key: string) => ({ id: `cmdkit.lab.${key}.Button`, action: `cmdkit.lab.${key}.CustomAction` });
            const base = await loadOwnRibbon(client, table);
            const [form, view] = await Promise.all([loadAppBar(client, lab, "form"), loadAppBar(client, lab, "view")]);
            const surroundings = await loadSurroundings(client, base);
            let draft = setText(base, buttonOf("R1"), { attribute: "LabelText", language: "1033" }, "Uno", surroundings);
            draft = setText(draft, buttonOf("R1"), { attribute: "ToolTipDescription", language: null }, "Says <hello>", surroundings);
            // Behind one of Microsoft, between two own ones whose numbers follow each other, and into another group.
            for (const [key, beside] of [
                ["R3", "Mscrm.Form.cmdkit_lab.Save"],
                ["FA", buttonOf("F1").id],
                ["FB", "Mscrm.Form.cmdkit_lab.Close"],
            ] as const)
                draft = moveButton(draft, draftBar(form, base, draft), buttonOf(key), { beside, side: "after" });
            for (const [key, beside] of [
                ["V1", "Mscrm.HomepageGrid.cmdkit_lab.Edit"],
                ["V2", "Mscrm.HomepageGrid.cmdkit_lab.DeleteMenu"],
            ] as const)
                draft = moveButton(draft, draftBar(view, base, draft), buttonOf(key), { beside, side: "after" });
            draft = deleteButton(draft, buttonOf("F4"), surroundings);
            for (const [bar, passes, rule, beside] of [
                [form, "PrimaryControl", "Mscrm.CanWritePrimary", buttonOf("R1").id],
                [view, "SelectedControlSelectedItemIds", "Mscrm.SelectionCountExactlyOne", buttonOf("V3").id],
            ] as const) {
                const { location } = bar;
                const { ribbon, button: added } = addButton(draft, base, { location, prefix: "cmdkit", label: `Neu & <${location}>` }, surroundings);
                draft = moveButton(ribbon, draftBar(bar, base, ribbon), added, { beside, side: "after" });
                draft = setFunction(draft, added, { library: "cmdkit_/lab.js", functionName: "cmdkit.hello", passes }, surroundings);
                draft = addCondition(draft, added, { type: "enable", id: "cmdkit.lab.R1.Enable" }, surroundings);
                draft = addCondition(draft, added, { type: "enable", id: rule }, surroundings);
            }
            // Buttons the app has already lose and get conditions too.
            draft = addCondition(draft, buttonOf("F1"), { type: "enable", id: "Mscrm.CanWritePrimary" }, surroundings);
            draft = removeCondition(draft, buttonOf("R1"), { type: "enable", id: "cmdkit.lab.R1.Enable" }, surroundings);
            await publish(() => draft);
            // The servers of Dataverse take the new state up one after the other, within about two seconds.
            for (const bar of [form, view])
                await expect
                    .poll(async () => withoutAddedRule(await loadAppBar(client, lab, bar.location)), { timeout: 10_000, interval: 1000 })
                    .toEqual(withoutAddedRule(draftBar(bar, base, draft)));
        }, 180_000);

        it("brings the original of the history back to the letter", async () => {
            const [first] = await history.load(table);
            await publish(() => ribbonOf(first!));
            expect(changesBetween(original, await loadOwnRibbon(client, table))).toEqual([]);
            // Without a change everything is looked up, and the app must hold nothing own beyond that.
            expect((await proveInApp(client, original, { mayShow: [original], oldBars: null, sharedParts: await loadSharedParts(client) })).missing).toEqual(
                [],
            );
        }, 180_000);
    });
}
