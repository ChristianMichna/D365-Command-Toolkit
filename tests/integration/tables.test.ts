/** Bringing a table into the solution the user works in. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient, demoWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createRibbonStore } from "../../src/app/ribbonStore";
import { createTableStore, type TableHost } from "../../src/app/tableStore";
import type { Table } from "../../src/core/solutions";
import { createGatedClient } from "../support/gatedClient";
import { LAB } from "../support/publishing";

const CONTOSO = { name: "Contoso", url: "https://contoso.example", stage: "Dev" };
const openedFor = () => Promise.resolve(CONTOSO);

async function setup(change: Partial<TableHost> = {}) {
    const world = demoWorld();
    const gated = createGatedClient(createFakeDataverseClient(world));
    const ribbons = createRibbonStore({ client: gated.client }).getState;
    await ribbons().loadSolutions();
    const { solutions } = ribbons();
    if (solutions.status !== "ready") throw new Error("The solutions did not load.");
    const [lab, everything] = solutions.value;
    await ribbons().selectSolution(lab!);
    const host: TableHost = { client: gated.client, actions: createFakeDataverseActions(world), loadEnvironment: () => Promise.resolve(CONTOSO), ...change };
    const tables = createTableStore(host, { getState: ribbons }).getState;
    const missing = () => {
        const state = tables().missing?.tables;
        if (state?.status !== "ready") throw new Error("The missing tables did not load.");
        return state.value;
    };
    return { ...gated, world, host, ribbons, tables, missing, lab: lab!, everything: everything! };
}
const namesOf = (tables: Table[]) => tables.map(({ name }) => name);

describe("a table the solution does not have", () => {
    it("is offered, added, and can be opened then", async () => {
        const { ribbons, tables, missing, lab } = await setup();
        await tables().loadMissing(lab);
        expect(namesOf(missing())).toEqual(["account", "contact"]);
        expect(await tables().addTable(lab, missing()[0]!, openedFor)).toBe(true);
        expect(ribbons().tables).toMatchObject({ status: "ready", value: [{ name: "account" }, LAB] });
        expect(tables().adding).toBeNull();
        await tables().loadMissing(lab);
        expect(namesOf(missing())).toEqual(["contact"]);
    });

    it("never goes into another environment than the one of the window", async () => {
        const { ribbons, tables, missing, lab } = await setup({ loadEnvironment: () => Promise.resolve({ ...CONTOSO, url: "https://fabrikam.example" }) });
        await tables().loadMissing(lab);
        expect(await tables().addTable(lab, missing()[0]!, openedFor)).toBe(false);
        expect(tables().adding).toMatchObject({ table: { name: "account" }, state: { status: "failed", reason: "otherEnvironment" } });
        expect(ribbons().tables).toMatchObject({ value: [LAB] });
    });

    it("counts as added only when the solution has it", async () => {
        const { tables, missing, lab } = await setup({ actions: { execute: () => Promise.resolve({}) } });
        await tables().loadMissing(lab);
        expect(await tables().addTable(lab, missing()[0]!, openedFor)).toBe(false);
        expect(tables().adding).toMatchObject({ state: { status: "failed", message: "cmdkit_lab still lacks account." } });
    });

    it("is there when it has arrived, whatever the answer said", async () => {
        const { tables, missing, lab, world, host } = await setup();
        await tables().loadMissing(lab);
        host.actions = {
            execute: async (name, parameters) => {
                await createFakeDataverseActions(world).execute(name, parameters);
                throw new Error("504");
            },
        };
        expect(await tables().addTable(lab, missing()[0]!, openedFor)).toBe(true);
    });

    it("is not offered any more to a user who has come back to the list before it arrived", async () => {
        const { tables, missing, lab, hold } = await setup();
        await tables().loadMissing(lab);
        const release = hold("LogicalName eq 'account'");
        const added = tables().addTable(lab, missing()[0]!, openedFor);
        await tables().loadMissing(lab);
        release();
        await added;
        expect(namesOf(missing())).toEqual(["contact"]);
    });

    it("names both when adding fails and nobody can tell whether it is there", async () => {
        const { tables, missing, lab, host, world } = await setup();
        await tables().loadMissing(lab);
        const [account] = missing();
        const online = createFakeDataverseClient(world);
        let isOffline = false;
        host.client = { getJson: (url) => (isOffline ? Promise.reject(new Error("Offline.")) : online.getJson(url)) };
        host.actions = {
            execute: () => {
                isOffline = true;
                return Promise.reject(new Error("No rights."));
            },
        };
        expect(await tables().addTable(lab, account!, openedFor)).toBe(false);
        expect(tables().adding).toMatchObject({ state: { status: "failed", message: "No rights. Offline." } });
    });

    it("does not show up in another solution that the user has picked meanwhile", async () => {
        const { ribbons, tables, missing, lab, everything, hold } = await setup();
        await tables().loadMissing(lab);
        const release = hold("LogicalName eq 'account'");
        const added = tables().addTable(lab, missing()[0]!, openedFor);
        await ribbons().selectSolution(everything);
        release();
        expect(await added).toBe(true);
        expect(ribbons().tables).toEqual({ status: "ready", value: [] });
    });
});
