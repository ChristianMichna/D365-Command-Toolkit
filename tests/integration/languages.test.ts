/** Texts that differ between the languages of the environment. The app shows an id to everybody whose language has none. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl } from "../../src/core/ribbon/appBar";
import { groupChanges } from "../../src/core/ribbon/changeGroups";
import { textsOf } from "../../src/core/ribbon/editing";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { asInApp } from "../support/bars";
import { edited } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";
import { LAB, PROVEN } from "../support/publishing";

const R1 = buttonOf("R1");
const [GERMAN, ENGLISH] = ["1031", "1033"];
const LANGUAGES = [ENGLISH, GERMAN];
const PLAIN = 'LabelText="Approve" ToolTipTitle="Approve"';
/** R1 with texts that are written into the button. */
const plain = (ribbon: OwnRibbon) => edited(ribbon, R1.action, 'LabelText="[^"]*" ToolTipTitle="[^"]*" ToolTipDescription="[^"]*"', PLAIN);

async function openWith(prepare?: (ribbon: OwnRibbon) => OwnRibbon, userLanguage?: number) {
    const lab = await openLab(prepare, "form", (world) => {
        if (userLanguage) world.userLanguage = userLanguage;
    });
    await lab.state().loadLanguages();
    const textOf = (attribute: "LabelText" | "ToolTipTitle") =>
        Object.fromEntries(textsOf(lab.draft(), R1, attribute).map((each) => [String(each.language), each.text]));
    const write = (attribute: "LabelText" | "ToolTipTitle", language: string, text: string) =>
        lab.state().setText(R1, { attribute, language }, text, false, LANGUAGES);
    return { ...lab, write, label: () => textOf("LabelText"), tooltip: () => textOf("ToolTipTitle") };
}

describe("a text in several languages", () => {
    it("has the old one everywhere until somebody translates it", async () => {
        const { write, label, tooltip, draft, own, run, shown, world, state } = await openWith(plain);
        expect(state().languages).toEqual({ status: "ready", value: { installed: LANGUAGES, own: ENGLISH } });
        write("LabelText", GERMAN, "Genehmigen");
        const both = { [ENGLISH]: "Approve", [GERMAN]: "Genehmigen" };
        expect([label(), tooltip()]).toEqual([both, both]);
        expect(groupChanges(own(), draft()).map(({ facts }) => facts)).toMatchObject([
            [{ kind: "text", attributes: ["LabelText", "ToolTipTitle"], language: GERMAN, before: "Approve", after: "Genehmigen" }],
        ]);
        const preview = shown();
        expect(everyControl(preview).find(({ id }) => id === R1.id)!.label).toBe("Approve");
        expect(await run(own(), draft())).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(world), LAB, "form"))).toEqual(asInApp(preview));
    });

    it.each([
        ["differs from the others for the first time", plain, "Approve"],
        // The app has no text for the user then.
        ["was missing", undefined, "$LocLabels:cmdkit.lab.R1.Label"],
    ])("shows in the preview the way the user will read it when it %s", async (_, prepare, before) => {
        const { write, shown, own, run, draft, world } = await openWith(prepare, 1031);
        const label = () => everyControl(shown()).find(({ id }) => id === R1.id)!.label;
        expect(label()).toBe(before);
        write("LabelText", GERMAN, "Genehmigen");
        expect(label()).toBe("Genehmigen");
        const preview = shown();
        expect((await run(own(), draft())).kind).toBe("written");
        expect(asInApp(await loadBar(createFakeDataverseClient(world), LAB, "form"))).toEqual(asInApp(preview));
    });

    it.each([
        ["the languages are not known", plain, []],
        [
            "it only points to a text of Microsoft",
            (ribbon: OwnRibbon) => edited(plain(ribbon), R1.action, 'LabelText="[^"]*"', 'LabelText="$$Resources:Save"'),
            LANGUAGES,
        ],
    ])("changes for everybody when %s", async (_, prepare, languages) => {
        const { state, label, xmlOf } = await openWith(prepare);
        state().setText(R1, { attribute: "LabelText", language: GERMAN }, "Genehmigen", false, languages);
        expect(label()).toEqual({ null: "Genehmigen" });
        expect(xmlOf(R1.action)).toContain('LabelText="Genehmigen"');
    });

    it("shows in the base language to a user who has never chosen one", async () => {
        const { shown } = await openWith(undefined, 0);
        expect(shown().language).toBe(ENGLISH);
    });

    it("stays the same for all while it says the same", async () => {
        const { write, xmlOf, changes, label, tooltip } = await openWith(plain);
        write("LabelText", GERMAN, "Approve");
        expect(changes()).toEqual([]);
        write("ToolTipTitle", GERMAN, "");
        expect(xmlOf(R1.action)).not.toContain("ToolTipTitle");
        // The first tooltip has to be there for everybody.
        write("ToolTipTitle", GERMAN, "Gibt frei");
        expect(tooltip()).toEqual({ null: "Gibt frei" });
        write("ToolTipTitle", ENGLISH, "Approves");
        expect(tooltip()).toEqual({ [ENGLISH]: "Approves", [GERMAN]: "Gibt frei" });
        expect(label()).toEqual({ null: "Approve" });
    });

    it("gets the one that is missing, also in a tooltip that is the same text", async () => {
        const shared = 'ToolTipTitle="$$LocLabels:cmdkit.lab.R1.Label"';
        const { write, label, tooltip } = await openWith((ribbon) => edited(ribbon, R1.action, 'ToolTipTitle="[^"]*"', shared));
        write("LabelText", GERMAN, "Eins");
        const both = { [ENGLISH]: "Eins & <Zwei>", [GERMAN]: "Eins" };
        expect([label(), tooltip()]).toEqual([both, both]);
    });

    it("takes a tooltip that says the same along in its own language only", async () => {
        // The label has one language here, and the tooltip is written into the button.
        const { write, label, tooltip, own, run, draft } = await openWith();
        write("LabelText", ENGLISH, "One");
        expect(label()).toEqual({ [ENGLISH]: "One" });
        expect(tooltip()).toEqual({ [ENGLISH]: "One", [GERMAN]: "Eins & <Zwei>" });
        expect(groupChanges(own(), draft()).map(({ facts }) => facts)).toMatchObject([
            [{ kind: "text", attributes: ["LabelText", "ToolTipTitle", "ToolTipDescription"], language: ENGLISH, after: "One" }],
        ]);
        expect(await run(own(), draft())).toEqual(PROVEN);
        // Emptying a text that is not there takes nothing away from the others.
        const before = draft();
        write("ToolTipTitle", "1036", "");
        expect(draft()).toBe(before);
    });

    it("goes away as a whole when a tooltip becomes empty, but a label never does", async () => {
        const { write, label, tooltip, changes } = await openWith(plain);
        write("LabelText", GERMAN, "Genehmigen");
        write("ToolTipTitle", GERMAN, " ");
        expect(tooltip()).toEqual({ null: "" });
        write("LabelText", GERMAN, " ");
        expect(label()).toEqual({ [ENGLISH]: "Approve", [GERMAN]: "Genehmigen" });
        expect(changes().filter(({ kind }) => kind === "LocLabel")).toHaveLength(1);
    });
});
