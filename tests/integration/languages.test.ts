/** Texts that differ between the languages of the environment. The app shows an id to everybody whose language has none. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl, loadAppBar, type AppMetadata } from "../../src/core/ribbon/appBar";
import { groupChanges } from "../../src/core/ribbon/changeGroups";
import { textsOf } from "../../src/core/ribbon/editing";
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

async function openWith(prepare?: (ribbon: OwnRibbon) => OwnRibbon) {
    const lab = await openLab(prepare);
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
        expect(state().languages).toEqual({ status: "ready", value: LANGUAGES });
        write("LabelText", GERMAN, "Genehmigen");
        const both = { [ENGLISH]: "Approve", [GERMAN]: "Genehmigen" };
        expect([label(), tooltip()]).toEqual([both, both]);
        expect(groupChanges(own(), draft()).map(({ facts }) => facts)).toMatchObject([
            [{ kind: "text", attributes: ["LabelText", "ToolTipTitle"], language: GERMAN, before: "Approve", after: "Genehmigen" }],
        ]);
        const preview = shown();
        expect(everyControl(preview).find(({ id }) => id === R1.id)!.label).toBe("Approve");
        expect(await run(own(), draft())).toEqual(PROVEN);
        expect(asInApp(await loadAppBar(createFakeDataverseClient(world), LAB, "form"))).toEqual(asInApp(preview));
    });

    it("shows in the preview the way the user will read it", async () => {
        const german = '<Title description="Deux" languagecode="1031" /></Titles>';
        const { write, shown, world, state } = await openWith((ribbon) => edited(plain(ribbon), "cmdkit.lab.R2.Label", "</Titles>", german));
        // The user reads the app in German.
        (world.bars.Form as AppMetadata).Labels!.find(({ LabelColumnName }) => LabelColumnName === "cmdkit.lab.R2.Label")!.Value = "Deux";
        await state().selectLocation("form");
        write("LabelText", GERMAN, "Genehmigen");
        expect(everyControl(shown()).find(({ id }) => id === R1.id)!.label).toBe("Genehmigen");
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
