/** The changes nobody has published yet, kept on the user's computer: what the next window has of them. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createFakeLocalStore } from "../../src/adapters/fake/fakeLocalStore";
import { createDraftStore } from "../../src/app/draftStore";
import { createRibbonStore, draftOf, type RibbonState } from "../../src/app/ribbonStore";
import type { Environment, LocalStore } from "../../src/core/ports";
import { textsOf } from "../../src/core/ribbon/editing";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import type { Table } from "../../src/core/solutions";
import { buttonOf } from "../support/openLab";
import { LAB } from "../support/publishing";

const CONTOSO: Environment = { name: "Contoso", url: "https://contoso.example", stage: "Dev" };
const LABEL = { attribute: "LabelText", language: "1033" } as const;

const OTHER: Environment = { ...CONTOSO, url: "https://other.example" };
const ACCOUNT = { name: "account", displayName: "Account", traits: [] };

const published = ({ own }: RibbonState) => {
    if (own.status !== "ready") throw new Error("The ribbon is not there.");
    return own.value;
};

/** The user's computer with one environment. Every window is a new one of the tool. */
function computer({ world = demoWorld() }: { world?: FakeWorld } = {}) {
    const settings = createFakeLocalStore();
    /** What goes wrong at the moment. */
    const broken: Partial<LocalStore> = {};
    const localStore: LocalStore = { get: (...of) => (broken.get ?? settings.get)(...of), set: (...of) => (broken.set ?? settings.set)(...of) };
    async function openWindow(environment: Environment | null = CONTOSO, look = (open: (table?: Table) => Promise<void>) => open()) {
        /** The pauses the window makes before it writes. */
        const pauses: Array<() => void> = [];
        const connection = { world, environment };
        const drafts = createDraftStore({
            localStore,
            loadEnvironment: () => Promise.resolve(connection.environment),
            timeLimitMs: 50,
            wait: () => new Promise<void>((resolve) => pauses.push(resolve)),
        }).getState;
        const client = { getJson: (url: string) => createFakeDataverseClient(connection.world).getJson(url) };
        const { getState: state } = createRibbonStore({ client, drafts: drafts() });
        const open = (table: Table = LAB) => state().openTable(table, "form");
        await look(open);
        const label = (key: string) => textsOf(draftOf(state())!, buttonOf(key), "LabelText").map(({ text }) => text);
        const rename = (key: string, text: string) => state().setText(buttonOf(key), LABEL, text);
        /** Everything is written that can be. The window may close now. */
        const written = async () => {
            pauses.splice(0).forEach((end) => end());
            await new Promise((resolve) => setTimeout(resolve));
        };
        const failure = () => drafts().failures.get(LAB.name);
        return { state, drafts, connection, open, label, rename, written, failure };
    }
    /** Somebody else publishes another text. */
    const meddle = (key: string, text: string) => {
        const row = world.tables.ribbondiffs!.find(({ diffid }) => diffid === `cmdkit.lab.${key}.Label`)!;
        row.rdx = String(row.rdx).replace(/description="[^"]*"/, `description="${text}"`);
    };
    return { openWindow, meddle, broken };
}

describe("a draft", () => {
    it("is there again in the next window, and undo leads back to what is published", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        expect(first.state().restored).toBeNull();
        first.rename("R3", "Three");
        first.state().deleteButton(buttonOf("F1"));
        await first.written();

        const { state, label } = await openWindow();
        expect(label("R3")).toEqual(["Three"]);
        const { own, edits } = state();
        expect(own.status === "ready" && changesBetween(own.value, edits!.draft).map(({ part }) => part.id)).toEqual(
            expect.arrayContaining(["cmdkit.lab.R3.Label", "cmdkit.lab.F1.CustomAction"]),
        );
        expect(Date.now() - Date.parse(state().restored!.savedAt)).toBeLessThan(60_000);
        state().undo();
        expect(state()).toMatchObject({ edits: null, restored: null });
        expect(label("R3")).toEqual(["Drei"]);
    });

    it("is gone once it is published or taken back", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.written();
        const second = await openWindow();
        second.state().settle(LAB, draftOf(second.state())!);
        expect(second.state().restored).toBeNull();
        await second.written();
        const third = await openWindow();
        expect(third.state().edits).toBeNull();
        third.rename("R3", "Three");
        third.rename("R3", "Drei");
        await third.written();
        expect((await openWindow()).state().edits).toBeNull();
    });

    it("does not come back when the user takes it back and opens the table again at once", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.written();
        const { state, open } = await openWindow();
        state().undo();
        await open();
        expect(state().edits).toBeNull();
    });

    it("goes on top of what others have published since", async () => {
        const { openWindow, meddle } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.written();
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
        await first.written();
        meddle("R3", "Trois");
        const { state, label, rename } = await openWindow();
        expect(label("R3")).toEqual(["Three"]);
        expect(state().restored).toMatchObject({ isBehind: true });
        const base = published(state());
        state().undo();
        // Nothing holds on to the old state any more.
        expect(label("R3")).toEqual(["Trois"]);
        expect(state()).toMatchObject({ edits: null, restored: null });
        rename("R3", "Four");
        state().undo();
        expect(label("R3")).toEqual(["Trois"]);

        const last = await openWindow();
        last.state().startFrom(LAB, { base, current: base }, "drop");
        expect(last.state()).toMatchObject({ edits: null, restored: null });
    });

    it("gives way to the new state of others also when it is changed back by hand", async () => {
        const { openWindow, meddle } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.written();
        meddle("R3", "Trois");
        const { state, label, rename, written } = await openWindow();
        rename("R3", "Four");
        rename("R3", "Drei");
        expect(label("R3")).toEqual(["Trois"]);
        expect(state().edits).toBeNull();
        await written();
        expect((await openWindow()).state()).toMatchObject({ edits: null, restored: null });
    });

    it("stays on its old state while somebody types through the text of that state", async () => {
        const { openWindow, meddle } = computer();
        const first = await openWindow();
        first.rename("R3", "Drei neu");
        await first.written();
        meddle("R3", "Trois");
        const { state, label, open } = await openWindow();
        const type = (text: string, isTyping = true) => state().setText(buttonOf("R3"), LABEL, text, isTyping);
        const before = published(state());
        type("Drei n");
        type("Drei");
        type("Drei alt");
        type("Drei alt", false);
        expect(published(state())).toBe(before);
        expect(label("R3")).toEqual(["Drei alt"]);
        // Escape brings back the text from before the first letter.
        type("Drei");
        type("Drei alt", false);
        state().undo();
        expect(label("R3")).toEqual(["Drei neu"]);
        // Another table in between changes nothing about it. Whoever discards everything sees what the others have published.
        await open(ACCOUNT);
        await open();
        expect(label("R3")).toEqual(["Drei neu"]);
        state().replaceDraft(published(state()));
        expect(label("R3")).toEqual(["Trois"]);
    });

    it("belongs to one environment", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.written();
        expect((await openWindow(OTHER)).label("R3")).toEqual(["Drei"]);
        expect((await openWindow()).label("R3")).toEqual(["Three"]);
    });

    it("says why it cannot be kept, and writes it as soon as that works again", async () => {
        const { openWindow, broken } = computer();
        const { drafts, rename, label, written, failure, open } = await openWindow();
        broken.set = () => Promise.reject(new Error("The disk is full."));
        rename("R3", "Three");
        await written();
        expect(failure()).toBe("The disk is full.");
        expect(label("R3")).toEqual(["Three"]);
        // Another table changes nothing about it.
        await open(ACCOUNT);
        await open();
        expect(failure()).toBe("The disk is full.");
        delete broken.set;
        drafts().retry();
        await written();
        expect(failure()).toBeUndefined();
        expect((await openWindow()).label("R3")).toEqual(["Three"]);
    });

    it("stays taken back also when that could only be written later", async () => {
        const { openWindow, broken } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.written();
        const { state, drafts, written, failure } = await openWindow();
        broken.set = () => Promise.reject(new Error("The disk is full."));
        state().undo();
        await written();
        expect(failure()).toBe("The disk is full.");
        delete broken.set;
        drafts().retry();
        await written();
        expect((await openWindow()).state().edits).toBeNull();
    });

    it.each([
        ["is damaged", () => Promise.resolve({ base: "?" })],
        ["cannot be read", () => Promise.reject(new Error("Locked."))],
    ])("is not overwritten when it %s, unless the user gives it up", async (_how, get) => {
        const { openWindow, broken } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.written();
        broken.get = get;
        const { state, open, label, rename, written } = await openWindow();
        expect(state().own).toMatchObject({ status: "failed", reason: "draftUnread" });
        rename("R1", "One");
        await written();
        delete broken.get;
        await open();
        expect(label("R3")).toEqual(["Three"]);

        broken.get = get;
        const last = await openWindow();
        await last.state().openWithoutDraft();
        expect(last.label("R3")).toEqual(["Drei"]);
        last.rename("R1", "One");
        await last.written();
        delete broken.get;
        const { label: labelNow } = await openWindow();
        expect([labelNow("R1"), labelNow("R3")]).toEqual([["One"], ["Drei"]]);
    });

    it("never gets onto the ribbon of another environment", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        first.rename("R3", "Three");
        await first.written();
        // PPTB is connected with another environment while the window is open.
        const { state, connection, open, rename, written, failure } = await openWindow();
        rename("R1", "One");
        await written();
        const later = await openWindow();
        Object.assign(later.connection, { environment: OTHER, world: demoWorld() });
        const away = { state: later.state, open: later.open };
        await away.open(ACCOUNT);
        expect(away.state().own).toMatchObject({ status: "failed", reason: "otherEnvironment" });
        connection.environment = OTHER;
        rename("R1", "Uno");
        await written();
        expect(failure()).toMatch(/^Connected with https:\/\/other\.example/);
        connection.environment = CONTOSO;
        await open();
        expect(state().own.status).toBe("ready");
        expect((await openWindow()).label("R1")).toEqual(["One"]);
        expect((await openWindow(OTHER)).label("R3")).toEqual(["Drei"]);
    });

    it("stays with its environment also where the window knows the table already", async () => {
        const { openWindow } = computer();
        const first = await openWindow();
        first.connection.environment = OTHER;
        await first.open();
        expect(first.state().own).toMatchObject({ status: "failed", reason: "otherEnvironment" });
        first.rename("R3", "Edited there");
        first.connection.environment = CONTOSO;
        await first.written();
        await first.open();
        expect(first.label("R3")).toEqual(["Drei"]);
        first.rename("R3", "Three");
        await first.written();

        // The first look is overtaken by one at another table.
        const second = await openWindow(CONTOSO, async (open) => {
            await Promise.all([open(LAB), open(ACCOUNT)]);
        });
        second.connection.environment = OTHER;
        await second.open();
        expect(second.state()).toMatchObject({ own: { status: "failed", reason: "otherEnvironment" }, edits: null, restored: null });
        second.connection.environment = CONTOSO;
        await second.open();
        expect(second.label("R3")).toEqual(["Three"]);
    });

    it("can be given up when the computer does not answer", async () => {
        const { openWindow, broken } = computer();
        broken.get = () => new Promise(() => {});
        const { state } = await openWindow();
        expect(state().own).toMatchObject({ status: "failed", reason: "draftUnread" });
        await state().openWithoutDraft();
        expect(state().own.status).toBe("ready");
    });

    it("cannot be kept without a known environment", async () => {
        const { state, drafts, rename, written, failure } = await computer().openWindow(null);
        expect(state().own.status).toBe("ready");
        rename("R3", "Three");
        await written();
        expect([failure(), drafts().canRetry]).toEqual(["It is not known which environment the tool is connected with.", false]);
    });
});
