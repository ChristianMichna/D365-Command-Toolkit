import { describe, expect, it, vi } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createRibbonStore } from "../../src/app/ribbonStore";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { createGatedClient } from "../support/gatedClient";

const LAB = { name: "cmdkit_lab", displayName: "Command Lab" };
const ACCOUNT = { name: "account", displayName: "Account" };

function setup(change: (world: FakeWorld) => void = () => {}, timeLimitMs?: number) {
    const world = demoWorld();
    change(world);
    const gated = createGatedClient(createFakeDataverseClient(world));
    const store = createRibbonStore({ client: gated.client, timeLimitMs });
    return { ...gated, world, store, state: store.getState };
}

const ready = { status: "ready" };

describe("opening a table", () => {
    it("goes from the solution to its tables", async () => {
        const { state } = setup();
        await state().loadSolutions();
        const { solutions } = state();
        if (solutions.status !== "ready") throw new Error("solutions did not load");
        expect(solutions.value.map((solution) => solution.displayName)).toEqual(["cmdkit_lab", "Default Solution"]);
        await state().selectSolution(solutions.value[0]!);
        expect(state().tables).toEqual({ status: "ready", value: [LAB] });
    });

    it("closes the open table when the user picks another solution, also while it still loads", async () => {
        const { state, hold } = setup();
        await state().loadSolutions();
        const { solutions } = state();
        if (solutions.status !== "ready") throw new Error("solutions did not load");
        const release = hold("GetClientMetadata");
        const opened = state().openTable(LAB);
        await state().selectSolution(solutions.value[1]!);
        release();
        await opened;
        expect(state()).toMatchObject({ table: null, own: { status: "idle" }, bar: { status: "idle" } });
    });

    it("shows the own buttons while the bar of the app is still on its way", async () => {
        const { state, hold } = setup();
        const release = hold("GetClientMetadata");
        const opened = state().openTable(LAB);
        await vi.waitFor(() => expect(state().own).toMatchObject(ready));
        const { own } = state();
        if (own.status !== "ready") throw new Error("own ribbon did not load");
        expect(ownButtons(own.value).map((button) => button.label)).toEqual(["Eins & <Zwei>", "Zwei", "Drei"]);
        expect(state().bar).toEqual({ status: "loading" });
        release();
        await opened;
        expect(state().bar).toMatchObject(ready);
    });

    it("loads only the bar the user looks at", async () => {
        const { state, barRequests } = setup();
        await state().openTable(LAB);
        expect(barRequests()).toHaveLength(1);
        expect(decodeURIComponent(barRequests()[0]!)).toContain('"MetadataNames":["Form"]');
        await state().selectLocation("view");
        expect(barRequests()).toHaveLength(2);
        expect(decodeURIComponent(barRequests()[1]!)).toContain('"MetadataNames":["HomePageGrid"]');
    });

    it("takes a bar it already has from memory, until somebody publishes the ribbon", async () => {
        const { state, world, barRequests } = setup();
        await state().openTable(LAB);
        await state().openTable(ACCOUNT);
        await state().openTable(LAB);
        expect(barRequests()).toHaveLength(2);
        world.customizations[0]!.versionnumber += 1;
        await state().openTable(LAB);
        expect(barRequests()).toHaveLength(3);
    });

    it("reads everything again on refresh", async () => {
        const { state, barRequests } = setup();
        await state().openTable(LAB);
        await state().refresh();
        expect(barRequests()).toHaveLength(2);
        expect(state().bar).toMatchObject(ready);
    });
});

describe("when Dataverse is slow or fails", () => {
    it("gives up on the bar after the time limit and keeps the own buttons", async () => {
        const { state, hold } = setup(undefined, 20);
        hold("GetClientMetadata");
        await state().openTable(LAB);
        expect(state().bar).toEqual({ status: "failed", reason: "timeLimit", message: expect.any(String) as string });
        expect(state().own).toMatchObject(ready);
    });

    it("ignores the late answers of a table the user has left", async () => {
        const { state, hold } = setup();
        const releaseOwn = hold("entity eq 'cmdkit_lab'");
        const releaseBar = hold('"EntityLogicalName":"cmdkit_lab"');
        const first = state().openTable(LAB);
        await state().openTable(ACCOUNT);
        releaseOwn();
        releaseBar();
        await first;
        expect(state().table).toEqual(ACCOUNT);
        expect(state().own).toMatchObject({ status: "ready", value: { table: "account", parts: [] } });
        expect(state().bar).toMatchObject({ status: "ready", value: { table: "account" } });
    });

    it("ignores the late bar of a location the user has left", async () => {
        const { state, hold } = setup();
        const release = hold('"MetadataNames":["Form"]');
        const first = state().openTable(LAB);
        await vi.waitFor(() => expect(state().own).toMatchObject(ready));
        await state().selectLocation("view");
        release();
        await first;
        expect(state().bar).toMatchObject({ status: "ready", value: { location: "view" } });
    });

    it("does not offer the bar of an earlier table while the next one loads", async () => {
        const { state, hold } = setup();
        await state().openTable(LAB);
        const release = hold("account");
        const next = state().openTable(ACCOUNT);
        expect(state()).toMatchObject({ own: { status: "loading" }, bar: { status: "loading" } });
        release();
        await next;
    });

    it.each([
        ["broken XML", '<CustomAction Id="x">', /ribbon part "bad\.part".*cmdkit_lab/],
        ["a kind of part this tool does not know", '<SurpriseAction Id="x"/>', /SurpriseAction/],
        ["a part without an id", "<CustomAction/>", /bad\.part.*Id/],
    ])("refuses a ribbon with %s instead of dropping the part", async (_what, rdx, message) => {
        const { state } = setup((world) => world.diffs.push({ diffid: "bad.part", rdx, entity: "cmdkit_lab" }));
        await state().openTable(LAB);
        expect(state().own).toEqual({ status: "failed", reason: "error", message: expect.stringMatching(message) as string });
        expect(state().bar).toMatchObject(ready);
    });

    it("keeps the rarer kinds of parts too", async () => {
        const { state } = setup((world) => {
            world.diffs.push({ diffid: "a.template", rdx: '<GroupTemplate Id="a.template"><Layout Title="L" /></GroupTemplate>', entity: "cmdkit_lab" });
            world.rules.push({
                ruleid: "a.tab",
                ruledefinition: '<TabDisplayRule TabCommand="a.tab"><PageRule Address="/x" /></TabDisplayRule>',
                entity: "cmdkit_lab",
            });
        });
        await state().openTable(LAB);
        const { own } = state();
        if (own.status !== "ready") throw new Error("own ribbon did not load");
        expect(own.value.parts.map((part) => part.id)).toEqual(expect.arrayContaining(["a.template", "a.tab"]));
    });

    it("refuses an answer Dataverse has cut into pages, because parts would be missing", async () => {
        const { state } = setup((world) => (world.pageSize = 2));
        await state().openTable(LAB);
        expect(state().own).toMatchObject({ status: "failed", message: expect.stringContaining("incomplete") as string });
    });

    it("reports a bar the app data does not hold", async () => {
        const { state } = setup((world) => (world.bars.Form = {}));
        await state().openTable(LAB);
        expect(state().bar).toMatchObject({ status: "failed", reason: "error" });
    });
});

describe("texts of a bar", () => {
    it("uses the logical name of a table without a display name", async () => {
        const { state } = setup((world) => world.components.push({ solution: "cmdkit_lab", table: "adx_invitation_invitecontacts" }));
        await state().loadSolutions();
        const { solutions } = state();
        if (solutions.status !== "ready") throw new Error("solutions did not load");
        await state().selectSolution(solutions.value[0]!);
        expect(state().tables).toMatchObject({
            value: [{ name: "adx_invitation_invitecontacts", displayName: "adx_invitation_invitecontacts" }, LAB],
        });
    });
});
