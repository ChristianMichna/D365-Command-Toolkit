/**
 * What an environment must do when the tool publishes, whether it is the in-memory fake or a live one. It changes the lab
 * table `cmdkit_lab` and puts it back.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { DataverseActions, DataverseClient } from "../../src/core/ports";
import { proveInApp } from "../../src/core/ribbon/appProof";
import { createHistory, ribbonOf } from "../../src/core/ribbon/history";
import { loadOwnRibbon, loadSharedParts, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { publishRibbon } from "../../src/core/ribbon/publish";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { loadSolutions } from "../../src/core/solutions";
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
