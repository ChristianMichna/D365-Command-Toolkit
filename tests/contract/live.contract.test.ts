/**
 * Runs the contract against a real environment. Opt-in, nothing runs in CI:
 * `DATAVERSE_URL=https://org.crm.dynamics.com npm run test:contract:live`
 * It only reads, unless `DATAVERSE_PUBLISH=1` asks for the part that publishes the lab table three times and leaves
 * it as it was. That part also uploads a picture and makes a solution, deletes both again, and removes both solutions of the tool and installs the helper page (`cmdkit_open`) again, which stays. The environment must hold the lab table
 * `cmdkit_lab` in the solution `cmdkit_lab`.
 */
import { describe, expect, it } from "vitest";
import { loadOwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { collectionUrl, getRows } from "../../src/core/webApi";
import { parseXml, writeXml } from "../../src/core/xml/xml";
import { createLiveDataverseClient } from "../support/liveDataverseClient";
import { describePublishContract } from "./publishContract";
import { describeRibbonContract } from "./ribbonContract";

const url = process.env.DATAVERSE_URL;

if (url) {
    // One sign-in for the whole file, before the first test asks for it.
    const client = await createLiveDataverseClient(url);
    describeRibbonContract("live", client);
    if (process.env.DATAVERSE_PUBLISH) describePublishContract("live", client, client, client);

    describe("every ribbon of the environment, Microsoft's included", () => {
        it("survives reading and writing", async () => {
            const read = async (set: string, column: string) =>
                (await getRows<Record<string, string>>(client, collectionUrl(set, { select: [column] }))).map((row) => row[column]!);
            const parts = [
                ...(await read("ribbondiffs", "rdx")),
                ...(await read("ribboncommands", "commanddefinition")),
                ...(await read("ribbonrules", "ruledefinition")),
            ];
            expect(parts.length).toBeGreaterThan(1000);
            // Dataverse stores an empty element in both spellings, <A></A> and <A />, and every XML reader turns a
            // Windows line break into a plain one. Everything else must come back to the letter.
            const oneSpelling = (text: string) => text.replaceAll("\r\n", "\n").replace(/<(\w+)([^<>]*?)\s*><\/\1>/g, "<$1$2 />");
            const changed = parts.filter((part) => writeXml(parseXml(part)) !== oneSpelling(part));
            expect(changed.slice(0, 3)).toEqual([]);
        });

        it("comes completely when Dataverse cuts the answer into pages", async () => {
            const rows = await getRows<{ webresourceid: string }>(client, collectionUrl("webresourceset", { select: ["webresourceid"] }));
            expect(rows.length).toBeGreaterThan(5000);
            expect(new Set(rows.map((row) => row.webresourceid)).size).toBe(rows.length);
        });

        it("can be read as own ribbon for every table somebody customized", async () => {
            const rows = (await client.getJson("ribboncustomizations?$select=entity&$filter=ismanaged eq false and entity ne null")) as {
                value: Array<{ entity: string }>;
            };
            for (const { entity } of rows.value) expect((await loadOwnRibbon(client, entity)).table).toBe(entity);
        });
    });
} else {
    describe("Ribbon contract: live", () => {
        it.skip("set DATAVERSE_URL to run the contract against a real environment", () => {});
    });
}
