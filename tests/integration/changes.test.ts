import { describe, expect, it } from "vitest";
import { everyControl } from "../../src/core/ribbon/appBar";
import { groupChanges, type ChangeGroup } from "../../src/core/ribbon/changeGroups";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { ribbonDiff } from "../../src/core/ribbon/ribbonDiff";
import { carryOver, changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { edited, hiddenGroup, menu, moved, overrides, ownGroup, withParts, without } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";

const LABEL = { attribute: "LabelText", language: "1033" } as const;

/** What a group is about, what has happened to which button, and the parts behind it. */
const inShort = ({ button, facts, changes }: ChangeGroup) => ({
    about: button?.label ?? null,
    facts: facts.map((fact) => (fact.button.id === button?.id ? fact.kind : `${fact.button.label}: ${fact.kind}`)),
    parts: changes.map(({ part }) => part.id),
});

describe("the changes of a draft by button", () => {
    it("name what has happened, with every part that belongs to it", async () => {
        const { state, own, draft } = await openLab();
        state().setText(buttonOf("R1"), LABEL, "Eins");
        state().deleteButton(buttonOf("R2"));
        state().moveButton(buttonOf("R3"), { beside: "Mscrm.Form.cmdkit_lab.Save", side: "before" });
        state().addCondition(buttonOf("R3"), { type: "display", id: "Mscrm.HideOnModern" });
        state().setAction(buttonOf("F1"), 0, { kind: "javascript", library: "cmdkit_/lab.js", functionName: "cmdkit.other", parameters: [] });
        const id = state().addButton("Neu", null)!;
        const groups = groupChanges(own(), draft());
        expect(groups.map(inShort)).toEqual(
            expect.arrayContaining([
                { about: "Eins", facts: ["text"], parts: ["cmdkit.lab.R1.CustomAction", "cmdkit.lab.R1.Label"] },
                {
                    about: "Zwei",
                    facts: ["deleted"],
                    parts: own().parts.flatMap(({ id }) => (id.startsWith("cmdkit.lab.R2.") ? [id] : [])),
                },
                { about: "Drei", facts: ["moved", "conditionAdded"], parts: ["cmdkit.lab.R3.CustomAction", "cmdkit.lab.R3.Command"] },
                expect.objectContaining({ about: "Neu", facts: ["added"] }),
            ]),
        );
        expect(groups.find(({ button }) => button?.id === "cmdkit.lab.F1.Button")?.facts.map(({ kind }) => kind)).toEqual(["function"]);
        expect(groups.find(({ button }) => button?.id === id)?.changes.length).toBeGreaterThan(1);
        expect(groups.find(({ button }) => button?.label === "Eins")?.facts).toMatchObject([
            { kind: "text", attributes: ["LabelText", "ToolTipTitle", "ToolTipDescription"], before: "Eins & <Zwei>", after: "Eins" },
        ]);
    });

    it("tell the languages of a text apart", async () => {
        const { state, own, draft } = await openLab((ribbon) =>
            edited(ribbon, "cmdkit.lab.R1.Label", "</Titles>", '<Title description="Eins" languagecode="1031" /></Titles>'),
        );
        state().setText(buttonOf("R1"), { attribute: "LabelText", language: "1031" }, "Uno");
        expect(groupChanges(own(), draft())[0]!.facts).toMatchObject([{ kind: "text", language: "1031", before: "Eins", after: "Uno" }]);
    });

    it("tell another icon for a button of Microsoft from an own version of its command", async () => {
        const { state, own, draft, shown } = await openLab();
        const { id, written } = everyControl(shown()).find((control) => control.id === "Mscrm.Form.cmdkit_lab.Save")!;
        state().setImage({ id, action: null, written }, "Add");
        const both = withParts(draft(), overrides[1]!);
        for (const groups of [groupChanges(own(), both), groupChanges(both, own())])
            expect(groups.map(inShort)).toEqual(
                expect.arrayContaining([
                    { about: null, facts: [], parts: [`cmdkit.${id}.Icon`] },
                    { about: null, facts: [], parts: ["Mscrm.SavePrimary"] },
                ]),
            );
    });

    it("tell a menu and its entries apart", async () => {
        const { state, own, draft } = await openLab((ribbon) => withParts(ribbon, menu("own.First", "A", "B", "C")));
        state().moveButton({ id: "own.First.A", action: "own.First.CustomAction" }, { beside: "own.First.B", side: "after" });
        state().moveButton(buttonOf("R3"), { into: "own.First.Controls" });
        state().moveButton({ id: "own.First.C", action: "own.First.CustomAction" }, { beside: "cmdkit.lab.R1.Button", side: "after" });
        const [first] = groupChanges(own(), draft())
            .map(inShort)
            .filter(({ about }) => about === "Menu");
        expect(first!.facts.sort()).toEqual(["C: moved", "Drei: moved", "entryOrder"]);
        // Its old place is part of the same news.
        expect(first!.parts).toEqual(expect.arrayContaining(["own.First.CustomAction", "cmdkit.lab.R3.CustomAction"]));
    });

    it("keep a moved button of Microsoft together, which is not hidden", async () => {
        const { own } = await openLab();
        const assign = "Mscrm.Form.cmdkit_lab.Assign";
        const after = withParts(own(), ...moved(assign));
        expect(groupChanges(own(), after).map(inShort)).toEqual([
            { about: "Moved", facts: ["moved"], parts: expect.arrayContaining([`${assign}.Hide`, `${assign}.CustomAction`]) as unknown },
        ]);
    });

    it("leave nothing out, also what belongs to no button", async () => {
        const { own } = await openLab();
        const before = own();
        const after = [
            (ribbon: OwnRibbon) => without(ribbon, "cmdkit.lab.V"),
            (ribbon: OwnRibbon) =>
                withParts(
                    ribbon,
                    hiddenGroup("Workflow"),
                    ...ownGroup("own.Group"),
                    '<EnableRule Id="own.Unused"><FormStateRule State="Create" /></EnableRule>',
                ),
            (ribbon: OwnRibbon) => edited(ribbon, "cmdkit.lab.R1.Enable", 'Default="false"', 'Default="true"'),
        ].reduce((ribbon, change) => change(ribbon), before);
        for (const [from, to] of [
            [before, after],
            [after, before],
        ] as const) {
            const grouped = groupChanges(from, to).flatMap(({ changes }) => changes.map(({ part }) => `${part.kind}|${part.id}`));
            expect(grouped.sort()).toEqual(
                changesBetween(from, to)
                    .map(({ part }) => `${part.kind}|${part.id}`)
                    .sort(),
            );
        }
        expect(
            groupChanges(before, after)
                .filter(({ button }) => !button)
                .map(({ changes }) => changes[0]!.part.id),
        ).toEqual(["cmdkit.lab.HideWorkflow", "own.Unused"]);
    });
});

describe("the diff", () => {
    it("shows a changed line beside the old one, with its place in the whole ribbon", async () => {
        const { state, own, draft } = await openLab();
        state().setText(buttonOf("R1"), LABEL, "Eins");
        const change = changesBetween(own(), draft()).find(({ part }) => part.kind === "LocLabel");
        const rows = ribbonDiff(own(), draft())(change!);
        expect(rows.map(({ isChanged }) => isChanged)).toEqual([false, false, true, false, false]);
        expect(rows[2]!.before!.text).toBe('    <Title description="Eins &amp; &lt;Zwei&gt;" languagecode="1033" />');
        expect(rows[2]!.after!.text).toBe('    <Title description="Eins" languagecode="1033" />');
        expect(rows.map(({ before }) => before!.number - rows[0]!.before!.number)).toEqual([0, 1, 2, 3, 4]);
        expect(rows[0]!.before!.number).toBeGreaterThan(100);
    });

    it("moves only what stands behind a new line", async () => {
        const { own } = await openLab();
        const after = withParts(
            edited(own(), "cmdkit.lab.R1.Command", "<EnableRules>", '<EnableRules><EnableRule Id="Mscrm.Enabled" />'),
            hiddenGroup("Workflow"),
        );
        const rowsOf = ribbonDiff(own(), after);
        const [command, hidden] = ["cmdkit.lab.R1.Command", "cmdkit.lab.HideWorkflow"].map((id) =>
            rowsOf(changesBetween(own(), after).find(({ part }) => part.id === id)!),
        );
        expect(hidden).toMatchObject([{ before: null, isChanged: true }]);
        const added = command!.filter(({ isChanged }) => isChanged);
        expect(added).toMatchObject([{ before: null, after: { text: '    <EnableRule Id="Mscrm.Enabled" />' } }]);
        // One line more from the hidden group above it, and another one from the new rule.
        expect(command![0]!.after!.number - command![0]!.before!.number).toBe(1);
        expect(command!.at(-1)!.after!.number - command!.at(-1)!.before!.number).toBe(2);
    });
});

describe("somebody else has published in the meantime", () => {
    it("and the own changes go on top when both have changed different parts", async () => {
        const { own } = await openLab();
        const base = own();
        const draft = withParts(edited(without(base, "cmdkit.lab.R2."), "cmdkit.lab.R1.Label", "Eins", "Uno"), hiddenGroup("Workflow"));
        const current = edited(without(base, "cmdkit.lab.F1."), "cmdkit.lab.R3.Label", "Drei", "Tre");
        const both = carryOver(base, draft, current)!;
        expect(changesBetween(current, both)).toEqual(changesBetween(base, draft));
        expect(changesBetween(draft, both)).toEqual(changesBetween(base, current));
    });

    it("but not when both have changed the same part", async () => {
        const { own } = await openLab();
        const base = own();
        const other = edited(base, "cmdkit.lab.R1.Label", "Eins", "Uno");
        expect(carryOver(base, edited(base, "cmdkit.lab.R1.Label", "Eins", "One"), other)).toBeNull();
        expect(carryOver(base, without(base, "cmdkit.lab.R1."), other)).toBeNull();
    });
});
