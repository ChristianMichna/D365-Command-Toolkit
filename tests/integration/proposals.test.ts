/** A plan on its way from an AI, over the user who decides, into the draft, and what the AI learns about it. */
import { afterEach, describe, expect, it, vi } from "vitest";
import type { FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createDraftStore } from "../../src/app/draftStore";
import { createProposalStore } from "../../src/app/proposalStore";
import { createRibbonStore, draftOf } from "../../src/app/ribbonStore";
import { textsOf } from "../../src/core/ribbon/editing";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { call, connect, disconnect, hangSettings, read, resultOf, windowHost, withoutBar } from "../support/agent";
import { buttonOf } from "../support/openLab";
import { LAB } from "../support/publishing";

const R1 = "cmdkit.lab.R1.Button";
const R3 = "cmdkit.lab.R3.Button";
const LABEL = { attribute: "LabelText", language: "1033" } as const;
const TABLE = { solution: "cmdkit_lab", table: "cmdkit_lab" };

/** A new button beside another one, a text, and a button that goes. */
const CHANGES = [
    { do: "addButton", name: "new", label: "Fresh", place: { after: R1 } },
    { do: "setAction", button: "new", action: { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.hello" } },
    { do: "setText", button: R3, text: "label", value: "Three" },
    { do: "deleteButton", button: "cmdkit.lab.R2.Button" },
];

async function propose(changes: unknown[] = CHANGES, summary = "A button beside Eins") {
    const { version } = await read({ table: LAB.name });
    return resultOf({ action: "propose", ...TABLE, version, changes, summary });
}

function openWindow(world: FakeWorld, client = windowHost(world).client) {
    const host = { ...windowHost(world), client, wait: () => Promise.resolve() };
    const drafts = createDraftStore(host).getState();
    const ribbons = createRibbonStore({ client: host.client, drafts });
    const proposals = createProposalStore(host, drafts, ribbons).getState;
    const labels = () => {
        const draft = draftOf(ribbons.getState());
        return draft && ownButtons(draft).flatMap(({ location, label }) => (location === "form" ? [label] : []));
    };
    /** The user looks at the one that waits. */
    const look = async () => {
        await proposals().refresh();
        await proposals().look(proposals().waiting[0]!);
        await expect.poll(() => ribbons.getState().own.status).not.toBe("loading");
    };
    /** The pauses before something is written are over. */
    const written = () => new Promise((resolve) => setTimeout(resolve, 5));
    return { ribbons: ribbons.getState, proposals, labels, look, written };
}

const wasProposal = async () => (await read({ table: LAB.name })).proposal;

afterEach(disconnect);

describe("a plan an AI proposes", () => {
    it("waits for the user, and changes nothing until then", async () => {
        const world = connect();
        const before = await read({ table: LAB.name });
        expect(await propose()).toMatchObject({ valid: true, after: { problems: [] }, proposal: { status: "open" } });
        const { version, proposal } = await read({ table: LAB.name });
        expect(version).toBe(before.version);
        expect(proposal).toMatchObject({ status: "open", summary: "A button beside Eins" });
        const { ribbons, proposals } = openWindow(world);
        await proposals().refresh();
        expect(proposals().waiting).toMatchObject([{ summary: "A button beside Eins", table: LAB.name, location: "form" }]);
        await ribbons().openTable(LAB, "form");
        expect(ribbons().edits).toBeNull();
    });

    it("goes into the draft when the user accepts it, as one step", async () => {
        const world = connect();
        await propose();
        const { ribbons, proposals, labels, look, written } = openWindow(world);
        await look();
        expect(ribbons()).toMatchObject({ solution: { name: "cmdkit_lab" }, table: { name: LAB.name }, edits: null });
        expect(await proposals().accept()).toBe(true);
        expect(labels()).toEqual(expect.arrayContaining(["Fresh", "Three"]));
        expect(labels()).not.toContain("Zwei");
        expect(proposals()).toMatchObject({ waiting: [], review: null });
        await written();
        expect(await read({ table: LAB.name })).toMatchObject({
            draft: { changes: expect.any(Array) as unknown },
            proposal: { status: "accepted", accepted: [0, 1, 2, 3] },
        });
        ribbons().undo();
        expect(ribbons().edits).toBeNull();
    });

    it("goes on from the draft the user has, and undoing it leaves that draft", async () => {
        const world = connect();
        const { ribbons, proposals, labels, look, written } = openWindow(world);
        await ribbons().openTable(LAB, "view");
        ribbons().setText(buttonOf("R1"), LABEL, "One");
        await written();
        await propose();
        await look();
        await proposals().accept();
        expect(ribbons().location).toBe("form");
        expect(labels()).toEqual(expect.arrayContaining(["One", "Fresh", "Three"]));
        ribbons().undo();
        expect(labels()).toEqual(expect.arrayContaining(["One", "Drei"]));
        expect(labels()).not.toContain("Fresh");
    });

    it("goes without the changes the user does not want, and those that need them", async () => {
        const world = connect();
        await propose();
        const { proposals, labels, look } = openWindow(world);
        await look();
        proposals().toggle(0);
        proposals().toggle(3);
        await proposals().accept();
        expect(labels()).toEqual(expect.arrayContaining(["Zwei", "Three"]));
        expect(labels()).not.toContain("Fresh");
        expect(await wasProposal()).toMatchObject({ status: "accepted", accepted: [2] });
    });

    it("is gone when the user discards it, and the AI learns that", async () => {
        const world = connect();
        await propose();
        const { ribbons, proposals, look, written } = openWindow(world);
        await look();
        proposals().discard();
        await written();
        await proposals().refresh();
        expect(proposals()).toMatchObject({ waiting: [], review: null });
        expect(ribbons().edits).toBeNull();
        expect(await wasProposal()).toMatchObject({ status: "discarded" });
    });

    it("cannot be accepted any more once the ribbon or the draft is another one", async () => {
        const world = connect();
        await propose();
        const { ribbons, proposals, labels, look, written } = openWindow(world);
        await look();
        const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === "cmdkit.lab.R3.Label")!;
        const old = row.rdx;
        row.rdx = String(old).replace("Drei", "Trois");
        expect(await proposals().accept()).toBe(false);
        expect(proposals().review?.plan).toMatchObject({ status: "failed", reason: "outdatedPlan" });
        expect(await wasProposal()).toMatchObject({ status: "outdated" });
        row.rdx = old;
        ribbons().setText(buttonOf("R1"), LABEL, "One");
        await written();
        await look();
        expect(proposals().review?.plan).toMatchObject({ status: "failed", reason: "outdatedPlan" });
        expect(labels()).toContain("One");
        expect(await wasProposal()).toMatchObject({ status: "outdated" });
    });

    it("never brings along what the user has not seen: a change that does nothing beside the others", async () => {
        const world = connect();
        await propose([
            { do: "setText", button: R3, text: "label", value: "Three" },
            // The tooltip says the same as the label, so it has changed already.
            { do: "setText", button: R3, text: "tooltipTitle", value: "Three" },
            { do: "deleteButton", button: "cmdkit.lab.R2.Button" },
        ]);
        const { ribbons, proposals, look, written } = openWindow(world);
        await look();
        proposals().toggle(0);
        await proposals().accept();
        expect(textsOf(draftOf(ribbons())!, buttonOf("R3"), "ToolTipTitle")).toMatchObject([{ text: "Drei" }]);
        await written();
        expect(await wasProposal()).toMatchObject({ accepted: [2] });
    });

    it("does not count a change that does nothing without the one the user leaves out", async () => {
        const world = connect();
        await propose([
            { do: "setText", button: R3, text: "label", value: "Three" },
            // The tooltip follows the label, and this holds it back.
            { do: "setText", button: R3, text: "tooltipTitle", value: "Drei" },
            { do: "deleteButton", button: "cmdkit.lab.R2.Button" },
        ]);
        const { proposals, look, written } = openWindow(world);
        await look();
        proposals().toggle(0);
        await proposals().accept();
        await written();
        expect(await wasProposal()).toMatchObject({ accepted: [2] });
    });

    it("brings along just what the user has seen, also when the app does not tell its bar any more", async () => {
        const world = connect();
        await propose();
        let isGone = true;
        const { client } = windowHost(world);
        const getJson = (url: string) => client.getJson(url);
        const { labels, proposals, look, written } = openWindow(world, { getJson: (url) => (isGone ? withoutBar(getJson) : getJson)(url) });
        // The place of the new button is not known, so there is nothing to decide on.
        await look();
        expect(proposals().review?.plan).toMatchObject({
            status: "failed",
            reason: "failingPlan",
            message: expect.stringMatching(/did not tell its bar/) as string,
        });
        expect(await proposals().accept()).toBe(false);
        isGone = false;
        await look();
        isGone = true;
        expect(await proposals().accept()).toBe(true);
        expect(labels()).toContain("Fresh");
        await written();
        expect(await wasProposal()).toMatchObject({ accepted: [0, 1, 2, 3] });
    });

    it.each([
        ["stays out when the user leaves while it is on its way", true],
        ["is refused when the user goes on with the table while it is on its way", false],
    ])("%s", async (_name, leaves) => {
        const world = connect();
        await propose();
        const { ribbons, proposals, labels, look } = openWindow(world);
        await look();
        const accepting = proposals().accept();
        if (leaves) proposals().close();
        ribbons().setText(buttonOf("R1"), LABEL, "One");
        expect(await accepting).toBe(false);
        expect(labels()).toContain("One");
        expect(labels()).not.toContain("Fresh");
        if (!leaves) expect(proposals().review?.plan).toMatchObject({ status: "failed", reason: "outdatedPlan" });
        expect(proposals().waiting).toHaveLength(1);
    });

    it("stays with what the user picked last when an earlier try is still on its way", async () => {
        const world = connect();
        await propose();
        const { client } = windowHost(world);
        let release = () => {};
        let isHeld = false;
        const held = new Promise<void>((resolve) => (release = resolve));
        const getJson = async (url: string) => {
            if (isHeld && url.startsWith("GetClientMetadata")) await held;
            return client.getJson(url);
        };
        const { proposals, labels, look, written } = openWindow(world, { getJson });
        await look();
        isHeld = true;
        const first = proposals().accept();
        await written();
        isHeld = false;
        proposals().close();
        await look();
        proposals().toggle(3);
        const second = proposals().accept();
        release();
        expect(await first).toBe(false);
        expect(await second).toBe(true);
        expect(labels()).toEqual(expect.arrayContaining(["Zwei", "Fresh"]));
        await written();
        expect(await wasProposal()).toMatchObject({ accepted: [0, 1, 2] });
    });

    it("keeps the choice of the user when accepting fails and they try again", async () => {
        const world = connect();
        await propose();
        const { client } = windowHost(world);
        let isOffline = false;
        const getJson = (url: string) => (isOffline ? Promise.reject(new Error("Offline.")) : client.getJson(url));
        const { proposals, labels, look } = openWindow(world, { getJson });
        await look();
        proposals().toggle(3);
        isOffline = true;
        expect(await proposals().accept()).toBe(false);
        expect(proposals().review?.plan).toMatchObject({ status: "failed", message: "Offline." });
        isOffline = false;
        await proposals().look(proposals().review!.proposal);
        expect(await proposals().accept()).toBe(true);
        expect(labels()).toEqual(expect.arrayContaining(["Zwei", "Fresh"]));
    });

    it("does not wait for a computer that does not answer", async () => {
        const world = connect();
        await propose();
        const { labels, proposals, look } = openWindow(world);
        await look();
        hangSettings();
        expect(await proposals().accept()).toBe(true);
        expect(labels()).toContain("Fresh");
        vi.useFakeTimers();
        const reading = read({ table: LAB.name });
        await vi.advanceTimersByTimeAsync(60_000);
        expect(await reading).toMatchObject({ proposal: { problem: expect.stringMatching(/did not answer within 30 seconds/) as string } });
        vi.useRealTimers();
    });

    it("takes the place of the last one for the table", async () => {
        const world = connect();
        await propose();
        const { proposals, look } = openWindow(world);
        await look();
        await propose([CHANGES[2]], "Only a text");
        // The user decides on the one they see, and the new one still waits.
        proposals().discard();
        await proposals().refresh();
        expect(proposals().waiting).toMatchObject([{ summary: "Only a text" }]);
        expect(await wasProposal()).toMatchObject({ status: "open", summary: "Only a text" });
    });

    it("does not reach the user with a mistake in it", async () => {
        const world = connect();
        const { version } = await read({ table: LAB.name });
        const plan = { action: "propose", ...TABLE, version, changes: CHANGES };
        expect(await call(plan)).toMatchObject({ status: "error", error: "summary must be a text." });
        expect(await call({ ...plan, version: "1", summary: "Old" })).toMatchObject({ status: "error", error: expect.stringMatching(/read again/) as string });
        expect(await propose([{ do: "deleteButton", button: "nothing" }])).toMatchObject({ valid: false, problems: [{ change: 0 }] });
        const { proposals } = openWindow(world);
        await proposals().refresh();
        expect(proposals().waiting).toEqual([]);
        expect(await wasProposal()).toBeUndefined();
    });

    it("stays with its environment", async () => {
        const world = connect();
        await propose();
        const host = { ...windowHost(world), loadEnvironment: () => Promise.resolve({ name: "Other", url: "https://other.example", stage: "Dev" }) };
        const drafts = createDraftStore(host).getState();
        const proposals = createProposalStore(host, drafts, createRibbonStore({ client: host.client, drafts })).getState;
        await proposals().refresh();
        expect(proposals().waiting).toEqual([]);
    });
});
