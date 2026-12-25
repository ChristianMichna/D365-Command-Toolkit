import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl, loadAppBar, type AppMetadata } from "../../src/core/ribbon/appBar";
import { textsOf } from "../../src/core/ribbon/editing";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { edited, menu, overrides, ownGroup, withParts } from "../support/drafts";
import { withoutHidden } from "../support/bars";
import { buttonOf, openLab } from "../support/openLab";
import { action, LAB, PROVEN } from "../support/publishing";

const R1 = buttonOf("R1");
const LABEL = { attribute: "LabelText", language: "1033" } as const;
const LABEL_PART = { kind: "LocLabel", id: "cmdkit.lab.R1.Label" };

describe("the texts of a button", () => {
    it("change nothing else, and the preview shows it", async () => {
        const { state, changes, xmlOf, shown } = await openLab();
        state().setText(R1, LABEL, "Genehmigen <jetzt>");
        expect(changes()).toEqual([action("cmdkit.lab.R1"), LABEL_PART]);
        expect(xmlOf("cmdkit.lab.R1.Label")).toContain('description="Genehmigen &lt;jetzt&gt;" languagecode="1033"');
        expect(shown().groups[0]!.list.controls.find(({ id }) => id === R1.id)!.label).toBe("Genehmigen <jetzt>");
    });

    it("change in one language only", async () => {
        const { state, draft } = await openLab((ribbon) =>
            edited(ribbon, "cmdkit.lab.R1.Label", "</Titles>", '<Title description="Eins" languagecode="1031" /></Titles>'),
        );
        state().setText(R1, { attribute: "LabelText", language: "1031" }, "Uno");
        expect(textsOf(draft(), R1, "LabelText")).toEqual([
            { language: "1033", text: "Eins & <Zwei>" },
            { language: "1031", text: "Uno" },
        ]);
    });

    it("stay as they are at another button that uses the same one", async () => {
        const { state, draft, changes } = await openLab((ribbon) =>
            edited(ribbon, "cmdkit.lab.R2.CustomAction", 'LabelText="[^"]*"', 'LabelText="$$LocLabels:cmdkit.lab.R1.Label"'),
        );
        state().setText(R1, LABEL, "Uno");
        expect(textsOf(draft(), buttonOf("R2"), "LabelText")).toEqual([{ language: "1033", text: "Eins & <Zwei>" }]);
        expect(textsOf(draft(), R1, "LabelText")).toEqual([{ language: "1033", text: "Uno" }]);
        expect(changes()).toEqual([action("cmdkit.lab.R1"), { kind: "LocLabel", id: "cmdkit.lab.R1.Button.LabelText" }]);
    });

    it("can be written into the button itself, and an empty tooltip is none", async () => {
        const { state, xmlOf, draft } = await openLab();
        const tooltip = { attribute: "ToolTipTitle", language: null } as const;
        state().setText(R1, tooltip, "Gibt frei");
        expect(xmlOf(R1.action)).toContain('ToolTipTitle="Gibt frei"');
        state().setText(R1, tooltip, "");
        expect(xmlOf(R1.action)).not.toContain("ToolTipTitle");
        expect(textsOf(draft(), R1, "ToolTipTitle")).toEqual([{ language: null, text: "" }]);
    });

    it("take a tooltip along that says the same, until it says something else", async () => {
        const { state, draft } = await openLab();
        const says = () => (["LabelText", "ToolTipTitle", "ToolTipDescription"] as const).map((each) => textsOf(draft(), R1, each)[0]!.text);
        state().setText(R1, LABEL, "Uno");
        expect(says()).toEqual(["Uno", "Uno", "Uno"]);
        state().setText(R1, { attribute: "ToolTipTitle", language: null }, "Gibt frei");
        state().setText(R1, LABEL, "Due");
        expect(says()).toEqual(["Due", "Gibt frei", "Due"]);
    });

    it("give nobody a tooltip in the wrong language", async () => {
        const second = (text: string) => (ribbon: OwnRibbon) =>
            edited(ribbon, "cmdkit.lab.R1.Label", "</Titles>", `<Title description="${text}" languagecode="1031" /></Titles>`);
        const same = await openLab(second("Eins &amp; &lt;Zwei&gt;"));
        same.state().setText(R1, { attribute: "LabelText", language: "1031" }, "Uno", false, ["1033", "1031"]);
        expect(textsOf(same.draft(), R1, "ToolTipTitle")[0]!.text).toBe("Eins & <Zwei>");

        const none = await openLab((ribbon) => edited(second("")(ribbon), R1.action, 'ToolTipTitle="[^"]*" ToolTipDescription="[^"]*"', ""));
        none.state().setText(R1, { attribute: "LabelText", language: "1031" }, "Uno");
        expect(none.xmlOf(R1.action)).not.toContain("ToolTip");
    });

    it("stay one text when the label and its tooltip are one", async () => {
        const { state, draft, changes } = await openLab((ribbon) =>
            edited(ribbon, R1.action, 'ToolTipTitle="[^"]*" ToolTipDescription="[^"]*"', 'ToolTipTitle="$$LocLabels:cmdkit.lab.R1.Label"'),
        );
        state().setText(R1, LABEL, "Uno");
        expect(changes()).toEqual([LABEL_PART]);
        expect(textsOf(draft(), R1, "ToolTipTitle")).toEqual([{ language: "1033", text: "Uno" }]);
    });

    it("stay one text also when another button uses it, and that one keeps it", async () => {
        const shared = "$$LocLabels:cmdkit.lab.R1.Label";
        const { state, draft, xmlOf } = await openLab((ribbon) =>
            edited(
                edited(ribbon, R1.action, 'ToolTipTitle="[^"]*"', `ToolTipTitle="${shared}"`),
                "cmdkit.lab.R2.CustomAction",
                'LabelText="[^"]*"',
                `LabelText="${shared}"`,
            ),
        );
        state().setText(R1, LABEL, "Uno");
        const own = "$LocLabels:cmdkit.lab.R1.Button.LabelText";
        expect(xmlOf(R1.action)).toContain(`LabelText="${own}" ToolTipTitle="${own}"`);
        expect(textsOf(draft(), buttonOf("R2"), "LabelText")[0]!.text).toBe("Eins & <Zwei>");
    });

    it("leave a tooltip in another language alone", async () => {
        const { state, draft } = await openLab((ribbon) =>
            edited(
                edited(ribbon, R1.action, 'ToolTipTitle="[^"]*"', 'ToolTipTitle="$$LocLabels:cmdkit.lab.R1.Label"'),
                "cmdkit.lab.R1.Label",
                "</Titles>",
                '<Title description="Eins &amp; &lt;Zwei&gt;" languagecode="1031" /></Titles>',
            ),
        );
        state().setText(R1, LABEL, "Uno");
        const now = [
            { language: "1033", text: "Uno" },
            { language: "1031", text: "Eins & <Zwei>" },
        ];
        expect(textsOf(draft(), R1, "LabelText")).toEqual(now);
        expect(textsOf(draft(), R1, "ToolTipTitle")).toEqual(now);
    });

    it("leave no unused text behind", async () => {
        const label = '<LocLabel Id="own.Tip"><Titles><Title description="Tip" languagecode="1033" /></Titles></LocLabel>';
        const { state, changes } = await openLab((ribbon) =>
            withParts(edited(ribbon, R1.action, 'ToolTipTitle="[^"]*"', 'ToolTipTitle="$$LocLabels:own.Tip"'), label),
        );
        state().setText(R1, { attribute: "ToolTipTitle", language: "1033" }, "");
        expect(changes()).toEqual([{ kind: "LocLabel", id: "own.Tip" }, action("cmdkit.lab.R1")]);
    });

    it("can be changed although another language is empty", async () => {
        const { state, draft } = await openLab((ribbon) =>
            edited(ribbon, "cmdkit.lab.R1.Label", "</Titles>", '<Title description="" languagecode="1031" /></Titles>'),
        );
        state().setText(R1, LABEL, "Uno");
        expect(textsOf(draft(), R1, "LabelText")[0]).toEqual({ language: "1033", text: "Uno" });
    });

    it("get no id another text has", async () => {
        const taken = "cmdkit.lab.R1.Button.LabelText";
        const label = `<LocLabel Id="${taken}"><Titles><Title description="Taken" languagecode="1033" /></Titles></LocLabel>`;
        const { state, xmlOf } = await openLab((ribbon) =>
            withParts(edited(ribbon, "cmdkit.lab.R2.CustomAction", 'LabelText="[^"]*"', 'LabelText="$$LocLabels:cmdkit.lab.R1.Label"'), label),
        );
        state().setText(R1, LABEL, "Uno");
        expect(xmlOf(taken)).toBe(label);
        expect(xmlOf(`${taken}.2`)).toContain("Uno");
    });

    it("lose characters no ribbon can hold", async () => {
        const { state, draft } = await openLab();
        state().setText(R1, LABEL, "U\u000bn\ud800o 😀");
        expect(textsOf(draft(), R1, "LabelText")).toEqual([{ language: "1033", text: "Uno 😀" }]);
    });

    it("cannot be taken away from the button", async () => {
        const { state, changes } = await openLab();
        state().setText(R1, LABEL, " ");
        expect(changes()).toEqual([]);
    });
});

describe("the place of a button", () => {
    const SAVE = ["Save", "SaveAsComplete", "NewRecord", "NewRecordForBPFEntity", "Activate", "R1", "Deactivate", "R2", "Delete", "R3", "OpenActiveStage"];
    const CLOSE = "Mscrm.Form.cmdkit_lab.Close";

    it("is beside the button the user names, and only that button changes", async () => {
        const { state, changes, orderIn } = await openLab();
        state().moveButton(R1, { beside: "Mscrm.Form.cmdkit_lab.Save", side: "after" });
        expect(orderIn("Save").slice(0, 6)).toEqual(["Save", "R1", "SaveAsComplete", "NewRecord", "NewRecordForBPFEntity", "Activate"]);
        expect(changes()).toEqual([action("cmdkit.lab.R1")]);
    });

    it("gets room between own buttons whose numbers follow each other", async () => {
        const { state, orderIn } = await openLab();
        state().moveButton(buttonOf("F2"), { beside: buttonOf("F1").id, side: "before" });
        expect(orderIn("Save")).toEqual([...SAVE, ..."F2 F1 F3 F4 F5 F6 F7 F8 F9 FA FB FC FD FE FF".split(" ")]);
        state().moveButton(R1, { beside: buttonOf("F1").id, side: "after" });
        expect(orderIn("Save").slice(10, 14)).toEqual(["F2", "F1", "R1", "F3"]);
    });

    it("is the next one there is when two buttons of Microsoft leave no room", async () => {
        const { state, orderIn } = await openLab();
        state().moveButton(R1, { beside: "Mscrm.Form.cmdkit_lab.NewRecord", side: "after" });
        expect(orderIn("Save").slice(2, 5)).toEqual(["NewRecord", "NewRecordForBPFEntity", "R1"]);
        state().moveButton(R1, { beside: "Mscrm.Form.cmdkit_lab.NewRecordForBPFEntity", side: "before" });
        expect(orderIn("Save").slice(1, 4)).toEqual(["SaveAsComplete", "R1", "NewRecord"]);
    });

    it("can be in another group", async () => {
        const { state, orderIn, xmlOf } = await openLab();
        state().moveButton(R1, { beside: CLOSE, side: "before" });
        expect(orderIn("Actions").slice(0, 2)).toEqual(["R1", "Close"]);
        expect(orderIn("Save")).not.toContain("R1");
        expect(xmlOf(R1.action)).toContain('Location="Mscrm.Form.cmdkit_lab.MainTab.Actions.Controls._children"');
    });

    it("can be in an own group, whose action may come later", async () => {
        const group = "Mscrm.Form.cmdkit_lab.MainTab.Own";
        const entry = `<CustomAction Id="own.Entry.CustomAction" Location="own.Flyout.Controls._children" Sequence="95"><CommandUIDefinition><Button Id="own.Entry" Command="cmdkit.lab.R1.Command" LabelText="Entry" Sequence="5" /></CommandUIDefinition></CustomAction>`;
        const { state, orderIn, own, draft, run } = await openLab((ribbon) => withParts(ribbon, ...ownGroup(group), menu("own.Flyout", "A"), entry));
        for (const button of [R1, { id: "own.Flyout.Menu", action: "own.Flyout.CustomAction" }])
            state().moveButton(button, { beside: `${group}.A`, side: "after" });
        expect(orderIn("Own")).toEqual(["MainTab.Own.A", "own.Flyout.Menu", "R1", "MainTab.Own.B"]);
        expect(state().findings).toEqual({ status: "ready", value: [] });
        // The entry of the menu has another number now, which the app does not know.
        expect(await run(own(), draft())).toMatchObject({ proof: { environment: [], app: { missing: [], unseen: [action("own.Entry")] } } });
    });

    it("does not change for a button that takes the place of another", async () => {
        const { state, changes } = await openLab((ribbon) => edited(ribbon, R1.action, "MainTab.Save.Controls._children", "Close"));
        state().moveButton(R1, { beside: "Mscrm.Form.cmdkit_lab.Save", side: "after" });
        expect(changes()).toEqual([]);
    });
});

describe("deleting a button", () => {
    it("takes along what nothing else uses", async () => {
        const { state, changes, orderIn } = await openLab();
        state().deleteButton(buttonOf("F4"));
        expect(changes().sort((a, b) => a.kind.localeCompare(b.kind))).toEqual([
            { kind: "CommandDefinition", id: "cmdkit.lab.F4.Command" },
            action("cmdkit.lab.F4"),
            { kind: "EnableRule", id: "cmdkit.lab.F4.Enable" },
        ]);
        expect(orderIn("Save")).not.toContain("F4");
        expect(state().findings).toEqual({ status: "ready", value: [] });
    });

    it("keeps what another button needs", async () => {
        const { state, changes } = await openLab((ribbon) =>
            edited(ribbon, "cmdkit.lab.R2.CustomAction", 'Command="[^"]*"', 'Command="CMDKIT.LAB.R1.COMMAND"'),
        );
        state().deleteButton(R1);
        expect(changes()).toEqual([action("cmdkit.lab.R1"), LABEL_PART]);
    });

    it("keeps an own version of a command of Microsoft, which its buttons run", async () => {
        const { state, changes } = await openLab((ribbon) =>
            withParts(edited(ribbon, "cmdkit.lab.R2.CustomAction", 'Command="[^"]*"', 'Command="Mscrm.SavePrimary"'), ...overrides),
        );
        state().deleteButton(buttonOf("R2"));
        expect(changes()).not.toContainEqual({ kind: "CommandDefinition", id: "Mscrm.SavePrimary" });
    });

    it("keeps everything while it is not known what others need", async () => {
        const { state, changes, hold } = await openLab();
        hold("ribboncommands?$select=command,entity");
        void state().openTable(LAB, "form");
        await expect.poll(() => state().own.status).toBe("ready");
        state().deleteButton(buttonOf("F4"));
        expect(changes()).toEqual([action("cmdkit.lab.F4")]);
    });

    it("goes by what is around the open table, although the answer for another one comes in later", async () => {
        const { state, hold, changes } = await openLab();
        const release = hold("entity eq null or entity eq 'account'");
        const other = state().openTable({ name: "account", displayName: "Account", traits: [] }, "form");
        await expect.poll(() => state().findings.status).toBe("loading");
        await state().openTable(LAB, "form");
        release();
        await other;
        state().setText(R1, LABEL, "Uno");
        expect(state().findings).toEqual({ status: "ready", value: [] });
        expect(changes()).toContainEqual(LABEL_PART);
    });

    it("leaves the group it stands in, and what others have put there", async () => {
        const { state, orderIn } = await openLab((ribbon) => withParts(ribbon, ...ownGroup("Mscrm.Form.cmdkit_lab.MainTab.Own")));
        const group = "Mscrm.Form.cmdkit_lab.MainTab.Own";
        expect(orderIn("Own")).toEqual(["MainTab.Own.A", "MainTab.Own.B"]);
        state().deleteButton({ id: `${group}.A`, action: `${group}.CustomAction` });
        expect(orderIn("Own")).toEqual(["MainTab.Own.B"]);
        expect(state().findings).toEqual({ status: "ready", value: [] });
    });
});

describe("the draft", () => {
    it("can be undone step by step", async () => {
        const { state, draft, own } = await openLab();
        state().setText(R1, LABEL, "Uno");
        const first = draft();
        state().setText(R1, LABEL, "Uno");
        state().moveButton(R1, { beside: "Mscrm.Form.cmdkit_lab.Save", side: "after" });
        state().undo();
        expect(draft()).toEqual(first);
        state().undo();
        expect(state().edits).toBeNull();
        state().undo();
        expect(draft()).toEqual(own());
    });

    it("takes a word that is being typed for one step, and the next word for another", async () => {
        const { state, draft, own } = await openLab();
        const typeIn = (word: string) => {
            for (let end = 1; end < word.length; end++) state().setText(R1, LABEL, word.slice(0, end), true);
            state().setText(R1, LABEL, word);
            return draft();
        };
        const first = typeIn("Uno");
        typeIn("Due");
        state().undo();
        expect(draft()).toEqual(first);
        state().undo();
        expect(state().edits).toBeNull();
        expect(draft()).toEqual(own());
    });

    it("does not lose what happens while a word is being typed", async () => {
        const { state, draft } = await openLab();
        state().setText(R1, LABEL, "Un", true);
        state().setText(buttonOf("R2"), LABEL, "Due", true);
        state().setText(R1, LABEL, "Uno", true);
        const says = () => [R1, buttonOf("R2")].map((button) => textsOf(draft(), button, "LabelText")[0]!.text);
        expect(says()).toEqual(["Uno", "Due"]);
        state().undo();
        expect(says()).toEqual(["Un", "Due"]);
    });

    it("links a tooltip to the label only by what they said before the typing", async () => {
        const { state, draft } = await openLab((ribbon) => edited(ribbon, R1.action, 'ToolTipTitle="[^"]*"', 'ToolTipTitle="Uno"'));
        for (const typed of ["Un", "Uno", "Unos", "Unos dos"]) state().setText(R1, LABEL, typed, true);
        expect(textsOf(draft(), R1, "ToolTipTitle")[0]!.text).toBe("Uno");
    });

    it("is still there when the user comes back to the table, on the state it was made from", async () => {
        const { state, draft, own, world } = await openLab();
        const before = own();
        state().setText(R1, LABEL, "Uno");
        const mine = draft();
        await state().openTable({ name: "account", displayName: "Account", traits: [] }, "form");
        expect(state().edits).toBeNull();
        world.tables.ribbondiffs = world.tables.ribbondiffs!.filter(({ diffid }) => diffid !== "cmdkit.lab.R2.CustomAction");
        await state().openTable(LAB, "view");
        expect(draft()).toEqual(mine);
        expect(own()).toEqual(before);
        state().undo();
        await state().openTable(LAB, "form");
        expect(changesBetween(before, own())).toHaveLength(1);
    });

    it("is checked although the user has changed it before the check was ready", async () => {
        const { state, hold } = await openLab((ribbon) => withParts(ribbon, menu("own.Flyout", "A")));
        const release = hold("ribboncommands?$select=command,entity");
        const opened = state().openTable(LAB, "form");
        await expect.poll(() => state().own.status).toBe("ready");
        state().setText({ id: "own.Flyout.Menu", action: "own.Flyout.CustomAction" }, { attribute: "LabelText", language: null }, "$LocLabels:own.None");
        release();
        await opened;
        expect(state().findings).toMatchObject({ value: [{ problem: { kind: "missing", what: "label" } }] });
    });
});

describe("the preview of a draft", () => {
    it.each([
        ["form", "R3", "F6", "F1", "1033"],
        ["view", "V2", "V7", "V1", null],
    ] as const)("shows the %s the way the app has it once it is published", async (location, renamed, moved, deleted, language) => {
        const { state, world, own, draft, shown, run } = await openLab(undefined, location);
        state().setText(buttonOf(renamed), { attribute: "LabelText", language }, "Neu");
        state().moveButton(buttonOf(moved), { beside: buttonOf(renamed).id, side: "before" });
        state().deleteButton(buttonOf(deleted));
        const preview = shown();
        expect(await run(own(), draft())).toEqual(PROVEN);
        expect(await loadAppBar(createFakeDataverseClient(world), LAB, location)).toEqual(withoutHidden(preview));
    });

    it("shows the text in the language of the user", async () => {
        const { state, shown, world } = await openLab((ribbon) =>
            edited(ribbon, "cmdkit.lab.R1.Label", "</Titles>", '<Title description="Eins" languagecode="1031" /></Titles>'),
        );
        (world.bars.Form as AppMetadata).Labels!.find(({ LabelColumnName }) => LabelColumnName === "cmdkit.lab.R1.Label")!.Value = "Eins";
        await state().selectLocation("form");
        const label = () => everyControl(shown()).find(({ id }) => id === R1.id)?.label;
        expect(label()).toBe("Eins");
        state().setText(R1, LABEL, "Approve");
        expect(label()).toBe("Eins");
        state().setText(R1, { attribute: "LabelText", language: "1031" }, "Genehmigen");
        expect(label()).toBe("Genehmigen");
    });

    it("shows the text in the language of the user, although another one says the same", async () => {
        const german = (text: string) => `<Title description="${text}" languagecode="1031" /></Titles>`;
        const { state, shown, world } = await openLab((ribbon) =>
            edited(edited(ribbon, "cmdkit.lab.R1.Label", "</Titles>", german("Eins &amp; &lt;Zwei&gt;")), "cmdkit.lab.R2.Label", "</Titles>", german("Deux")),
        );
        (world.bars.Form as AppMetadata).Labels!.find(({ LabelColumnName }) => LabelColumnName === "cmdkit.lab.R2.Label")!.Value = "Deux";
        await state().selectLocation("form");
        state().setText(R1, LABEL, "Approve");
        expect(everyControl(shown()).find(({ id }) => id === R1.id)?.label).toBe("Eins & <Zwei>");
    });

    it("does not take the text from a button with the same id in another bar", async () => {
        const { state, shown } = await openLab((ribbon) =>
            withParts(
                ribbon,
                `<CustomAction Id="own.InView" Location="Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management.Controls._children" Sequence="5"><CommandUIDefinition><Button Id="${R1.id}" Command="cmdkit.lab.R2.Command" LabelText="In the view" Sequence="5" /></CommandUIDefinition></CustomAction>`,
            ),
        );
        state().setText({ id: R1.id, action: "own.InView" }, { attribute: "LabelText", language: null }, "Other");
        state().moveButton(R1, { beside: "Mscrm.Form.cmdkit_lab.Close", side: "before" });
        expect(everyControl(shown()).find(({ id }) => id === R1.id)?.label).toBe("Eins & <Zwei>");
    });

    it("keeps a button whose id another bar has too", async () => {
        const { state, shown } = await openLab((ribbon) =>
            withParts(
                edited(ribbon, "cmdkit.lab.R2.CustomAction", "MainTab.Save.Controls._children", "Close"),
                `<CustomAction Id="own.InView" Location="Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management.Controls._children" Sequence="5"><CommandUIDefinition><Button Id="cmdkit.lab.R2.Button" Command="cmdkit.lab.R2.Command" LabelText="Two" Sequence="5" /></CommandUIDefinition></CustomAction>`,
            ),
        );
        state().setText(R1, LABEL, "Uno");
        expect(everyControl(shown()).map(({ id }) => id)).toContain("cmdkit.lab.R2.Button");
    });

    it("does not show a button the app does not have, unless the change may bring it there", async () => {
        const rule = '<DisplayRule Id="Mscrm.OutlookRenderTypeWeb" />';
        const { state, world, shown } = await openLab((ribbon) => edited(ribbon, "cmdkit.lab.R1.Command", "<DisplayRules>", `<DisplayRules>${rule}`));
        const [{ Groups } = {}] = (world.bars.Form as AppMetadata).Ribbons![0]!.Layout!.Tabs!.Tab!;
        for (const { Controls } of Groups!.Group!) Controls!.Items = Controls!.Items!.filter(({ Id }) => !Id.endsWith(R1.id));
        await state().selectLocation("form");
        state().setText(R1, LABEL, "Uno");
        const find = () => everyControl(shown()).find(({ id }) => id === R1.id);
        const isShown = () => find() !== undefined;
        expect(isShown()).toBe(false);
        state().moveButton(R1, { beside: "Mscrm.Form.cmdkit_lab.Close", side: "before" });
        expect(isShown()).toBe(true);
        // What Microsoft's rules ask for is known from the bar.
        const checks = find()!.conditions.flatMap((condition) => condition.checks);
        expect(checks.length).toBeGreaterThan(1);
        expect(checks.map(({ kind }) => kind)).not.toContain("unexplained");
    });
});
