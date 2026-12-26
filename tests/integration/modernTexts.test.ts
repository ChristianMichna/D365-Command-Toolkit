/** Modern commands in an environment with several languages. Dataverse keeps their texts apart by language. */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createFakeDataverseActions } from "../../src/adapters/fake/fakeDataverseActions";
import { createFakeDataverseClient, demoWorld, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import type { DataverseClient } from "../../src/core/ports";
import { addButton } from "../../src/core/ribbon/commandEditing";
import { setText, textIn, textsOf, type TextAttribute, type TextField } from "../../src/core/ribbon/editing";
import { ribbonOf } from "../../src/core/ribbon/history";
import { loadTitles, titlesRequest } from "../../src/core/ribbon/modernTexts";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { loadOwnRibbon, type OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { deleteButton } from "../../src/core/ribbon/placing";
import { proofOf, publish, type Actions, type Change } from "../support/publishing";

const NONE = new Set<string>();
const LANGUAGES = ["1033", "1031", "1036"];
const ATTRIBUTES: TextAttribute[] = ["LabelText", "ToolTipTitle", "ToolTipDescription"];
const modern = (key: string) => ({ id: `cmdkit_mod.${key}!cmdkit_lab!0`, action: `cmdkit_mod.${key}!cmdkit_lab!0` });
const M1 = modern("M1");
/** Its label in the recorded environment. */
const ENGLISH = "Modern M1 drei";

const inThree = (world: FakeWorld) => void (world.languages = LANGUAGES.map(Number));
const write = (ribbon: OwnRibbon, field: TextField, text: string, button = M1) => setText(ribbon, button, field, text, NONE, LANGUAGES);
const inGerman: Change = (ribbon) => write(ribbon, { attribute: "LabelText", language: "1031" }, "Genehmigen");
/** What everybody reads, by language. */
const labels = (ribbon: OwnRibbon, button = M1, attribute: TextAttribute = "LabelText") =>
    LANGUAGES.map((language) => textIn(textsOf(ribbon, button, attribute), language));

describe("the texts of a modern command", () => {
    it("change in one language, and stay in the others", async () => {
        const done = await publish(inGerman, { setUp: inThree });
        // The app only tells what its user reads.
        expect(proofOf(done)).toMatchObject({ verdict: "notVisible", environment: [], app: { unseen: [{ kind: "Translation", id: M1.id }] } });
        expect(done.sent).toEqual(["transaction"]);
        expect(labels(await done.stored())).toEqual([ENGLISH, "Genehmigen", ENGLISH]);
        expect((await done.inApp()).get(M1.id)!.label).toBe(ENGLISH);
    });

    it("show in the app of somebody with another language", async () => {
        const setUp = (world: FakeWorld) => {
            inThree(world);
            world.userLanguage = 1031;
        };
        const done = await publish(inGerman, { setUp });
        expect(proofOf(done).verdict).toBe("proven");
        expect((await done.inApp()).get(M1.id)!.label).toBe("Genehmigen");
        expect(labels(await done.stored())).toEqual([ENGLISH, "Genehmigen", ENGLISH]);
    });

    it("that only change for others are not called seen in the app", async () => {
        const setUp = (world: FakeWorld) => {
            inThree(world);
            world.userLanguage = 1031;
        };
        const { stored, run } = await publish(inGerman, { setUp });
        const inBase = write(await stored(), { attribute: "LabelText", language: "1033" }, "Genehmigen");
        // The user reads the same before and after.
        expect(proofOf({ result: await run(await stored(), inBase) })).toMatchObject({ verdict: "notVisible", environment: [] });
        expect(labels(await stored())).toEqual(["Genehmigen", "Genehmigen", ENGLISH]);
    });

    it("are one for everybody again once they say the same", async () => {
        const { draft, base } = await publish((ribbon) => write(inGerman(ribbon), { attribute: "LabelText", language: "1031" }, ENGLISH), { setUp: inThree });
        expect(changesBetween(base, draft)).toEqual([]);
    });

    it("change for everybody when they are the same for everybody", async () => {
        const done = await publish((ribbon) => setText(ribbon, M1, { attribute: "LabelText", language: null }, "Uno", NONE), { setUp: inThree });
        expect(proofOf(done).verdict).toBe("proven");
        const again = await done.run(await done.stored(), inGerman(await done.stored()));
        expect(proofOf({ result: again }).environment).toEqual([]);
        expect(labels(await done.stored())).toEqual(["Uno", "Genehmigen", "Uno"]);
    });

    it("become the same again without looking like a change of somebody else", async () => {
        const { run, stored, history } = await publish(inGerman, { setUp: inThree });
        const inGermanAgain = async (text: string) => run(await stored(), write(await stored(), { attribute: "LabelText", language: "1031" }, text));
        await inGermanAgain(ENGLISH);
        expect(labels(await stored())).toEqual([ENGLISH, ENGLISH, ENGLISH]);
        await inGermanAgain("Freigeben");
        expect((await history.load("cmdkit_lab")).map(({ state }) => state)).not.toContain("found");
    });

    it("come with a new button, and come back with a deleted one", async () => {
        const add: Change = (ribbon) => {
            const { ribbon: draft, button } = addButton(
                ribbon,
                ribbon,
                { kind: "button", location: "form", prefix: "cmdkit", label: "Approve", isModern: true },
                NONE,
            );
            return write(draft, { attribute: "LabelText", language: "1031" }, "Genehmigen", button);
        };
        const { draft, result, stored, run, history } = await publish(add, { setUp: inThree });
        expect(proofOf({ result }).verdict).toBe("notVisible");
        const id = draft.parts.find((part) => part.id.includes("Button1"))!.id;
        const button = { id, action: id };
        expect(labels(await stored(), button)).toEqual(["Approve", "Genehmigen", "Approve"]);

        const published = await stored();
        expect(proofOf({ result: await run(published, deleteButton(published, button, NONE)) }).verdict).toBe("proven");
        const before = (await history.load("cmdkit_lab")).map(ribbonOf).find(({ parts }) => parts.some((part) => part.id === id))!;
        expect(proofOf({ result: await run(await stored(), before) }).environment).toEqual([]);
        expect(labels(await stored(), button)).toEqual(["Approve", "Genehmigen", "Approve"]);
    });

    it("come back with a deleted menu, also the heading of a group in it", async () => {
        const GERMAN = "Deutscher Titel";
        const group = ({ tables }: FakeWorld) => tables.appactions!.find(({ uniquename }) => uniquename === modern("G1").id)!;
        const translate = (world: FakeWorld) => {
            inThree(world);
            return createFakeDataverseActions(world).transact!([titlesRequest(String(group(world).appactionid), "grouptitle", [["1031", GERMAN]])]);
        };
        const done = await publish((ribbon) => deleteButton(ribbon, modern("D1"), NONE), { setUp: (world) => void translate(world) });
        expect(proofOf(done).verdict).toBe("proven");
        expect(group(done.world)).toBeUndefined();
        const [original] = await done.history.load("cmdkit_lab");
        const back = await done.run(await done.stored(), ribbonOf(original!));
        expect(proofOf({ result: back }).environment).toEqual([]);
        const titles = await loadTitles(createFakeDataverseClient(done.world), String(group(done.world).appactionid), "grouptitle");
        expect(titles.get("1031")).toBe(GERMAN);
    });

    it("are never left out when the languages of the environment cannot be read", async () => {
        const world = demoWorld();
        Reflect.deleteProperty(world, "languages");
        await expect(loadOwnRibbon(createFakeDataverseClient(world), "cmdkit_lab")).rejects.toThrow("incomplete");
    });

    it("are missing in the proof when one language did not arrive", async () => {
        const forgetful = (actions: Actions): Actions => ({
            ...actions,
            transact: (requests) => actions.transact!(requests.filter(({ url }) => url !== "SetLocLabels")),
        });
        const done = await publish(inGerman, { setUp: inThree, wrapActions: forgetful });
        expect(proofOf(done)).toMatchObject({ verdict: "missing", environment: [{ kind: "CommandDefinition", id: M1.id }] });
    });

    it("cost no question in an environment with one language", async () => {
        const asked: string[] = [];
        const listening = (client: DataverseClient): DataverseClient => ({
            getJson: (url) => {
                asked.push(url);
                return client.getJson(url);
            },
        });
        const setUp = (world: FakeWorld) => void (world.languages = [1033]);
        const done = await publish((ribbon) => setText(ribbon, M1, { attribute: "LabelText", language: null }, "Uno", NONE), { setUp, wrapClient: listening });
        expect(proofOf(done).verdict).toBe("proven");
        expect(asked.filter((url) => url.startsWith("RetrieveLocLabels"))).toEqual([]);
        expect(done.rows.map(({ url }) => url)).not.toContain("SetLocLabels");
    });

    it("arrive in every language, whatever the user does to them", async () => {
        const edits = fc.array(
            fc.record({
                button: fc.constantFrom(M1, modern("M2")),
                field: fc.record({ attribute: fc.constantFrom(...ATTRIBUTES), language: fc.constantFrom(...LANGUAGES) }),
                text: fc.constantFrom("Eins", "Zwei", ""),
            }),
            { minLength: 1, maxLength: 5 },
        );
        const change = (ribbon: OwnRibbon, all: typeof edits extends fc.Arbitrary<infer Edits> ? Edits : never) =>
            all.reduce((draft, { button, field, text }) => write(draft, field, text, button), ribbon);
        await fc.assert(
            fc.asyncProperty(edits, edits, async (first, second) => {
                const { draft, run, stored } = await publish((ribbon) => change(ribbon, first), { setUp: inThree });
                const next = change(draft, second);
                expect(proofOf({ result: await run(await stored(), next) }).environment).toEqual([]);
                const there = await stored();
                for (const button of [M1, modern("M2")])
                    for (const attribute of ATTRIBUTES) expect(labels(there, button, attribute)).toEqual(labels(next, button, attribute));
            }),
            { numRuns: 8 },
        );
    });
});
