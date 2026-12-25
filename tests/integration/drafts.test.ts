/** The changes nobody has published yet, kept on the user's computer: what the next window has of them. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createFakeLocalStore } from "../../src/adapters/fake/fakeLocalStore";
import { createDraftKeeper } from "../../src/app/draftKeeper";
import { createRibbonStore, draftOf } from "../../src/app/ribbonStore";
import type { Environment, LocalStore } from "../../src/core/ports";
import { textsOf } from "../../src/core/ribbon/editing";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { buttonOf } from "../support/openLab";
import { LAB } from "../support/publishing";

const CONTOSO: Environment = { name: "Contoso", url: "https://contoso.example", stage: "Dev" };
const LABEL = { attribute: "LabelText", language: "1033" } as const;

/** The user's computer with one environment. Every window is a new one of the tool. */
function computer({ localStore = createFakeLocalStore(), world = demoWorld() }: { localStore?: LocalStore; world?: FakeWorld } = {}) {
    async function openWindow(environment: Environment | null = CONTOSO) {
        /** The pauses the window makes before it writes. */
        const pauses: Array<() => void> = [];
        const drafts = createDraftKeeper({
            localStore,
            loadEnvironment: () => Promise.resolve(environment),
            wait: () => new Promise<void>((resolve) => pauses.push(resolve)),
        });
        const { getState: state } = createRibbonStore({ client: createFakeDataverseClient(world), drafts });
        const open = () => state().openTable(LAB, "form");
        await open();
        const label = (key: string) => textsOf(draftOf(state())!, buttonOf(key), "LabelText").map(({ text }) => text);
        const rename = (key: string, text: string) => state().setText(buttonOf(key), LABEL, text);
        /** Everything is written, and the window is gone. */
        const close = async () => {
            pauses.splice(0).forEach((end) => end());
            await new Promise((resolve) => setTimeout(resolve));
        };
        return { state, open, label, rename, close };
    }
    /** Somebody else publishes another text. */
    const meddle = (key: string, text: string) => {
        const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === `cmdkit.lab.${key}.Label`)!;
        row.rdx = String(row.rdx).replace(/description="[^"]*"/, `description="${text}"`);
    };
    return { openWindow, meddle };
}

describe("a draft", () => {
    it("is there again in the next window, and undo leads back to what is published", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        expect(first.state().restoredFrom).toBeNull();
        first.rename("R3", "Three");
        first.state().deleteButton(buttonOf("F1"));
        await first.close();

        const { state, label } = await openWindow();
        expect(label("R3")).toEqual(["Three"]);
        const { own, edits } = state();
        expect(own.status === "ready" && changesBetween(own.value, edits!.draft).map(({ part }) => part.id)).toEqual(
            expect.arrayContaining(["cmdkit.lab.R3.Label", "cmdkit.lab.F1.CustomAction"]),
        );
        expect(Date.now() - Date.parse(state().restoredFrom!)).toBeLessThan(60_000);
        state().undo();
        expect(state()).toMatchObject({ edits: null, restoredFrom: null });
        expect(label("R3")).toEqual(["Drei"]);
    });

    it("is gone once it is published or taken back", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.close();
        const second = await openWindow();
        second.state().settle(LAB, draftOf(second.state())!);
        await second.close();
        const third = await openWindow();
        expect(third.state().edits).toBeNull();
        third.rename("R3", "Three");
        third.rename("R3", "Drei");
        await third.close();
        expect((await openWindow()).state().edits).toBeNull();
    });

    it("does not come back when the user takes it back and opens the table again at once", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.close();
        const { state, open } = await openWindow();
        state().undo();
        await open();
        expect(state().edits).toBeNull();
    });

    it("goes on top of what others have published since", async () => {
        const { openWindow, meddle } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.close();
        meddle("R1", "One");
        const { state, label } = await openWindow();
        expect([label("R1"), label("R3")]).toEqual([["One"], ["Three"]]);
        state().undo();
        expect([label("R1"), label("R3")]).toEqual([["One"], ["Drei"]]);
    });

    it("stays on its old state when others have changed the same, so that publishing asks what counts", async () => {
        const { openWindow, meddle } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.close();
        meddle("R3", "Trois");
        const { state, label } = await openWindow();
        expect(label("R3")).toEqual(["Three"]);
        state().undo();
        expect(label("R3")).toEqual(["Drei"]);
    });

    it("belongs to one environment", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.close();
        expect((await openWindow({ ...CONTOSO, url: "https://other.example" })).label("R3")).toEqual(["Drei"]);
        expect((await openWindow()).label("R3")).toEqual(["Three"]);
    });

    it("says why it cannot be kept, and the user goes on working", async () => {
        const kept = createFakeLocalStore();
        let isFull = true;
        const localStore: LocalStore = { ...kept, set: (...entry) => (isFull ? Promise.reject(new Error("The disk is full.")) : kept.set(...entry)) };
        const { openWindow } = computer({ localStore });
        const { state, rename, label, close } = await openWindow();
        rename("R3", "Three");
        await close();
        expect(state().keepingFailure).toMatchObject({ status: "failed", message: "The disk is full." });
        expect(label("R3")).toEqual(["Three"]);
        isFull = false;
        rename("R3", "Trois");
        await close();
        expect(state().keepingFailure).toBeNull();
        expect((await openWindow()).label("R3")).toEqual(["Trois"]);
    });

    it.each([
        ["is damaged", { get: () => Promise.resolve({ base: "?" }) }],
        ["cannot be read", { get: () => Promise.reject(new Error("Locked.")) }],
    ])("does not stop the window when it %s", async (_how, broken) => {
        const { openWindow } = computer({ localStore: { ...createFakeLocalStore(), ...broken } });
        const { state, label } = await openWindow();
        expect(label("R3")).toEqual(["Drei"]);
        expect(state().keepingFailure).toMatchObject({ status: "failed" });
    });

    it("cannot be kept without a known environment", async () => {
        const { state, rename, close } = await computer().openWindow(null);
        rename("R3", "Three");
        await close();
        expect(state().keepingFailure).toMatchObject({ status: "failed" });
    });
});
