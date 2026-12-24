/**
 * What an environment must do when the tool publishes, whether it is the in-memory fake or a live one. It changes the lab
 * table `cmdkit_lab` and puts it back.
 */
import { beforeAll, describe, expect, it } from "vitest";
import type { DataverseActions, DataverseClient } from "../../src/core/ports";
import { loadOwnRibbon, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { publishRibbon } from "../../src/core/ribbon/publish";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { loadSolutions, loadTables, type Table } from "../../src/core/solutions";
import { button, edited, withParts, without } from "../support/drafts";

const PROVEN = { kind: "written", proof: { environment: [], solution: true, app: { missing: [], unseen: [] } } };

export function describePublishContract(name: string, client: DataverseClient, actions: DataverseActions): void {
    describe(`Publish contract: ${name}`, () => {
        let solutionId: string;
        let table: Table;
        let original: OwnRibbon;

        beforeAll(async () => {
            solutionId = (await loadSolutions(client)).find((solution) => solution.name === "cmdkit_lab")!.id;
            table = (await loadTables(client, solutionId))[0]!;
            original = await loadOwnRibbon(client, table.name);
        });
        const publish = (base: OwnRibbon, draft: OwnRibbon) =>
            publishRibbon(
                { client, actions, wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), onStep: () => {} },
                { solutionId, table, base, draft },
            );

        it("brings a new, a changed, a deleted and a no longer hidden button into the environment, the solution and the app", async () => {
            const label = 'description="Größer &amp; „besser“ 😀"';
            const changed = edited(without(without(original, "cmdkit.lab.R2."), "cmdkit.lab.HideFlow"), "cmdkit.lab.R1.Label", 'description="[^"]*"', label);
            const draft = withParts(changed, ...button("cmdkit.lab.New", "Neu &lt;1&gt;"));
            expect(await publish(original, draft)).toEqual(PROVEN);
        }, 180_000);

        it("brings the state from before back to the letter", async () => {
            expect(await publish(await loadOwnRibbon(client, table.name), original)).toEqual(PROVEN);
            expect(changesBetween(original, await loadOwnRibbon(client, table.name))).toEqual([]);
        }, 180_000);
    });
}
