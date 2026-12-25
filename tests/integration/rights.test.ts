/** What the rights of a user say about the rules of a bar. */
import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { createRightsStore } from "../../src/app/rightsStore";
import { loadColumns } from "../../src/core/columns";
import { findRecords, loadRecord, valuesIn } from "../../src/core/records";
import { privilegesIn } from "../../src/core/rights";
import { parseXml } from "../../src/core/xml/xml";
import { checksOfXml } from "../../src/core/ribbon/conditions";
import { answerTo, situationWith } from "../../src/core/ribbon/preview";
import { createGatedClient } from "../support/gatedClient";

const LAB = { name: "cmdkit_lab", displayName: "Command Lab", traits: [] };
const SOMEBODY_ELSES = "Vorschau 1";
const AMYS = "Vorschau 2";

function start() {
    const { client, hold, requests } = createGatedClient(createFakeDataverseClient());
    const { getState } = createRightsStore({ client });
    const recordOf = async (name: string) => (await findRecords(client, LAB, name))[0]!.id;
    const userOf = async (name: string) => {
        await getState().find(name);
        const { found } = getState();
        return found.status === "ready" ? found.value[0]! : null;
    };
    return { client, getState, hold, requests, recordOf, userOf };
}

const checksIn = (rules: string) => checksOfXml(parseXml(`<Rule>${rules}</Rule>`));

/** What the tool says about one rule, the way the window asks for it. */
async function answerFor(user: string | null, record: string, rule: string) {
    const { client, getState, recordOf, userOf } = start();
    const checks = checksIn(rule);
    const id = await recordOf(record);
    await getState().load({ user: user === null ? null : (await userOf(user))!.id, table: LAB.name, record: id, asked: privilegesIn(checks, LAB.name) });
    const { rights } = getState();
    if (rights.status !== "ready") throw new Error(`the rights are ${rights.status}`);
    const values = valuesIn(await loadRecord(client, LAB, id), await loadColumns(client, LAB.name));
    return answerTo({ type: "display", id: "x", checks }, LAB, { ...situationWith("form", values), rights: rights.value }, new Set());
}

const may = (privilege: string, more = "") => `<EntityPrivilegeRule PrivilegeType="${privilege}" PrivilegeDepth="Basic" EntityName="cmdkit_lab" ${more}/>`;
const onRecord = (privilege: string) => `<RecordPrivilegeRule PrivilegeType="${privilege}" AppliesTo="PrimaryEntity" />`;
const misc = (name: string) => `<MiscellaneousPrivilegeRule PrivilegeName="${name}" />`;

describe("a rule about a privilege", () => {
    it.each([
        ["for the user who is signed in", null, SOMEBODY_ELSES, may("Write"), "yes"],
        ["for a user without any role", "Dan Jump", SOMEBODY_ELSES, may("Read"), "no"],
        ["for a privilege the user does not have", "Amy Alberts", AMYS, may("Delete"), "no"],
        ["the opposite of it", "Amy Alberts", AMYS, may("Delete", 'InvertResult="true" '), "yes"],
        ["for a record of their own", "Amy Alberts", AMYS, may("Write"), "yes"],
        ["for the record of somebody else, which a rule about the table does not mind", "Amy Alberts", SOMEBODY_ELSES, may("Write"), "yes"],
        ["for the record of somebody else, which a rule about the record does mind", "Amy Alberts", SOMEBODY_ELSES, onRecord("Write"), "no"],
        ["for a record of their own, by a rule about the record", "Amy Alberts", AMYS, onRecord("Write"), "yes"],
        [
            "for the record of somebody else, by a rule that names no table",
            "Amy Alberts",
            SOMEBODY_ELSES,
            may("Write").replace('EntityName="cmdkit_lab"', ""),
            "yes",
        ],
        ["for a new record, which is nobody's yet", "Amy Alberts", SOMEBODY_ELSES, may("Create"), "yes"],
        ["without a table, which means the one of the bar", "Dan Jump", AMYS, may("Write").replace('EntityName="cmdkit_lab"', ""), "no"],
        ["for everything, by an administrator", null, AMYS, may("Write").replace("Basic", "Global"), "yes"],
        // Dataverse says "Basic" for whatever comes from a team, so the user may still have it.
        ["for more records than the answer of Dataverse names", "Amy Alberts", AMYS, may("Write").replace("Basic", "Global"), "assumed"],
        ["for another table", "Dan Jump", AMYS, may("Read").replace("cmdkit_lab", "contact"), "no"],
        ["for a table that does not exist", "Dan Jump", AMYS, may("Read").replace("cmdkit_lab", "nothing"), "assumed"],
        ["for a privilege without a table", "Amy Alberts", AMYS, misc("ExportToExcel"), "yes"],
        ["for a privilege without a table that the user does not have", "Amy Alberts", AMYS, misc("Flow"), "no"],
        [
            "for a privilege without a table that has to go further",
            "Amy Alberts",
            AMYS,
            misc("BulkEdit").replace(" />", ' PrivilegeDepth="Global" />'),
            "assumed",
        ],
        ["for another table without a depth", "Amy Alberts", AMYS, may("Read").replace("cmdkit_lab", "contact").replace("Basic", "None"), "no"],
        ["for a privilege nobody knows", "Amy Alberts", AMYS, misc("Nothing"), "assumed"],
        ["for one of two", "Amy Alberts", AMYS, `<OrRule><Or>${misc("Flow")}</Or><Or>${may("Write")}</Or></OrRule>`, "yes"],
    ])("is answered %s", async (_, user, record, rule, expected) => {
        expect(await answerFor(user, record, rule)).toBe(expected);
    });
});

describe("loading the rights", () => {
    const asked = privilegesIn([], LAB.name);

    it("finds only users who can open the app", async () => {
        const { getState } = start();
        await getState().find("");
        expect(getState().found).toMatchObject({ value: [{ name: "Amy Alberts" }, { name: "Dan Jump" }, { name: "System Administrator" }] });
        await getState().find("ALB");
        expect(getState().found).toMatchObject({ value: [{ name: "Amy Alberts" }] });
    });

    it("does not ask again for what it has just asked, unless the user wants it", async () => {
        const { getState, requests, recordOf } = start();
        const question = { user: null, table: LAB.name, record: await recordOf(AMYS), asked };
        await getState().load(question);
        const before = requests.length;
        // A rule that names the table of the bar asks for nothing new.
        await getState().load({ ...question, asked: privilegesIn(checksIn(may("Write") + onRecord("Write")), LAB.name) });
        expect(requests).toHaveLength(before);
        await getState().load({ ...question, record: "00000000-0000-4000-8000-000000000000" });
        expect(getState().rights.status).toBe("failed");
        const failed = requests.length;
        await getState().load({ ...question, record: "00000000-0000-4000-8000-000000000000" });
        expect(requests).toHaveLength(failed);
        await getState().retry();
        expect(requests.length).toBeGreaterThan(failed);
    });

    it("asks again for the same record once the user has gone on without it", async () => {
        const { getState, recordOf } = start();
        const question = { user: null, table: LAB.name, record: await recordOf(AMYS), asked };
        await getState().load(question);
        getState().leave();
        expect(getState().rights.status).toBe("idle");
        await getState().load(question);
        expect(getState().rights.status).toBe("ready");
    });

    it("goes by the last user, however late the answer for another one comes", async () => {
        const { getState, hold, recordOf, userOf } = start();
        const question = { table: LAB.name, record: await recordOf(AMYS), asked };
        const dan = (await userOf("Dan Jump"))!.id;
        const amy = (await userOf("Amy Alberts"))!.id;
        const answer = hold(`systemusers(${dan})`);
        const late = getState().load({ ...question, user: dan });
        await vi.waitFor(() => expect(getState().rights.status).toBe("loading"));
        await getState().load({ ...question, user: amy });
        answer();
        await late;
        expect(getState().rights).toMatchObject({ status: "ready", value: { onRecord: new Set(["Read", "Create", "Write", "Append"]) } });
    });
});
