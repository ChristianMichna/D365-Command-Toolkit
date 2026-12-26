/** Conditions the user makes with the tool: which rule comes of them, and what a change does to the other buttons. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { changeCondition, demandIn, FORM_STATE_DEMANDS, type Demand, type SingleDemand } from "../../src/core/ribbon/conditionEditing";
import { groupChanges } from "../../src/core/ribbon/changeGroups";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { ownChains } from "../../src/core/ribbon/ownChains";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { writeXml } from "../../src/core/xml/xml";
import { asInApp } from "../support/bars";
import { filledIn } from "../../src/core/ribbon/parameters";
import { edited, EVERY_KIND, ownGroup, withParts } from "../support/drafts";
import { buttonOf, openLab } from "../support/openLab";
import { LAB, PROVEN } from "../support/publishing";

type Lab = Awaited<ReturnType<typeof openLab>>;
const [R1, R2, R3, V1, V2] = [buttonOf("R1"), buttonOf("R2"), buttonOf("R3"), buttonOf("V1"), buttonOf("V2")];
const CLEAN = { status: "ready", value: [] };
const { new: NEW, saved: SAVED, editable: EDITABLE } = FORM_STATE_DEMANDS;
const ONE = { kind: "selection", minimum: 1, maximum: 1, inverted: false } satisfies Demand;
const BIG = { kind: "value", column: "cmdkit_kind", value: "2", orUnknown: false, inverted: false } satisfies Demand;
const CAN_RUN = {
    kind: "javascript",
    library: "cmdkit_/lab.js",
    functionName: "cmdkit.canRun",
    parameters: [filledIn("PrimaryControl")],
    orUnknown: false,
    inverted: false,
} satisfies Demand;
const MAY_WRITE = { kind: "privilege", privilege: "Write", table: LAB.name, inverted: false } satisfies Demand;

const not = <T extends SingleDemand>(demand: T): T => ({ ...demand, inverted: true });
const either = (...of: SingleDemand[]): Demand => ({ kind: "anyOf", of });

const conditionsOf = ({ draft }: Lab, { id }: { id: string }) => ownChains(draft(), null).find((chain) => chain.button.id === id)!.conditions;
/** What a button asks for, as far as the user can change it. Every button of the form asks the lab's own script too. */
const demandsOf = (lab: Lab, button: { id: string }) =>
    conditionsOf(lab, button).flatMap((condition) => (condition.id.startsWith("cmdkit.lab.") ? [] : (demandIn(lab.draft(), condition) ?? [])));

/** R2 and R3 only show for a saved record, by the same rule. */
const RULE = { type: "display", id: "own.Saved" } as const;
const withRule = (ribbon: OwnRibbon, key: string) =>
    edited(ribbon, `cmdkit.lab.${key}.Command`, "<DisplayRules */>", `<DisplayRules><DisplayRule Id="${RULE.id}" /></DisplayRules>`);
const sharing = (rule = '<FormStateRule State="Existing" Default="false" />') =>
    openLab((ribbon) => withParts(["R2", "R3"].reduce(withRule, ribbon), `<DisplayRule Id="${RULE.id}">${rule}</DisplayRule>`));

describe("a new condition", () => {
    it.each([
        ["form", R3, [SAVED, MAY_WRITE, BIG, CAN_RUN]],
        // The opposite of the same.
        ["form", R2, [not(EDITABLE), not(MAY_WRITE), not(BIG), { ...not(BIG), orUnknown: true }, not(CAN_RUN)]],
        ["form", R3, [either(NEW, BIG), either(NEW, not(MAY_WRITE)), either(not(CAN_RUN), BIG, SAVED)]],
        ["view", V2, [either(ONE, CAN_RUN), not(ONE)]],
        ["view", V1, [ONE, { ...ONE, minimum: 2, maximum: null }, { ...MAY_WRITE, privilege: "AppendTo", table: "account" }]],
    ] as const)("on the %s arrives in the app the way the preview has shown it", async (location, button, demands) => {
        const lab = await openLab(undefined, location);
        const before = conditionsOf(lab, button).length;
        const names = demands.map((demand) => lab.state().setCondition(button, demand));
        expect(conditionsOf(lab, button)).toHaveLength(before + demands.length);
        expect(conditionsOf(lab, button)).toEqual(expect.arrayContaining(names.map((name): unknown => expect.objectContaining(name!))));
        expect(demandsOf(lab, button)).toEqual(expect.arrayContaining([...demands]));
        expect(lab.state().findings).toEqual(CLEAN);
        const preview = lab.shown();
        expect(await lab.run(lab.own(), lab.draft())).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(lab.world), LAB, location))).toEqual(asInApp(preview));
    });

    it("is one step, and its rule goes with it", async () => {
        const lab = await openLab();
        const name = lab.state().setCondition(R1, SAVED)!;
        expect(lab.changes()).toEqual([
            { kind: "CommandDefinition", id: "cmdkit.lab.R1.Command" },
            { kind: "DisplayRule", id: name.id },
        ]);
        lab.state().removeCondition(R1, name);
        expect(lab.changes()).toEqual([]);
        lab.state().undo();
        lab.state().undo();
        expect(lab.state().edits).toBeNull();
    });

    it("gets an id that neither this ribbon nor an installed solution has", async () => {
        const lab = await openLab((ribbon) =>
            withParts(ribbon, '<DisplayRule Id="cmdkit.cmdkit_lab.FormState.DisplayRule"><FormStateRule State="Create" /></DisplayRule>'),
        );
        lab.world.tables.ribbonrules!.push({ entity: LAB.name, ismanaged: true, ruleid: "cmdkit.cmdkit_lab.FormState.DisplayRule.2", ruletype: 2 });
        await lab.state().openTable(LAB, "form");
        expect(lab.state().setCondition(R1, SAVED)).toEqual({ type: "display", id: "cmdkit.cmdkit_lab.FormState.DisplayRule.3" });
    });

    it("cannot be added to a command of Microsoft this bar does not tell about", async () => {
        const lab = await openLab((ribbon) => edited(ribbon, R2.action, 'Command="[^"]*"', 'Command="Mscrm.HomepageGrid.Deactivate"'));
        expect(lab.state().setCondition(R2, SAVED)).toBeNull();
        expect(lab.changes()).toEqual([]);
    });
});

describe("changing a condition", () => {
    it("changes the rule itself when only this button has it, and keeps what else it says", async () => {
        const lab = await sharing();
        lab.state().removeCondition(R3, RULE);
        expect(lab.state().setCondition(R2, NEW, { name: RULE })).toEqual(RULE);
        expect(lab.xmlOf(RULE.id)).toBe('<DisplayRule Id="own.Saved"><FormStateRule State="Create" Default="false" /></DisplayRule>');
        expect(lab.state().findings).toEqual(CLEAN);
    });

    it("can take a limit away", async () => {
        const lab = await openLab(undefined, "view");
        const name = lab.state().setCondition(V1, ONE)!;
        lab.state().setCondition(V1, { ...ONE, maximum: null }, { name });
        expect(lab.xmlOf(name.id)).toBe(`<EnableRule Id="${name.id}"><SelectionCountRule AppliesTo="SelectedEntity" Minimum="1" /></EnableRule>`);
    });

    it("leaves the other buttons with the same condition alone, unless the user wants it for all", async () => {
        const lab = await sharing();
        const position = conditionsOf(lab, R2).findIndex(({ id }) => id === RULE.id);
        const copy = lab.state().setCondition(R2, NEW, { name: RULE })!;
        expect(conditionsOf(lab, R2)[position]).toMatchObject(copy);
        expect([demandsOf(lab, R2), demandsOf(lab, R3)]).toEqual([[NEW], [EDITABLE]]);
        expect(lab.xmlOf(copy.id)).toContain('Default="false"');
        lab.state().undo();
        expect(lab.state().setCondition(R3, NEW, { name: RULE, forAll: true })).toEqual(RULE);
        expect([demandsOf(lab, R2), demandsOf(lab, R3)]).toEqual([[NEW], [NEW]]);
        expect(lab.changes()).toEqual([{ kind: "DisplayRule", id: RULE.id }]);
        const factsNow = () => groupChanges(lab.own(), lab.draft()).map(({ facts }) => facts.map(({ button, kind }) => [button.id, kind]));
        const both = [
            [R2.id, "conditionChanged"],
            [R3.id, "conditionChanged"],
        ];
        expect(factsNow()).toEqual([both]);
        // With another change of its own, each button is told apart again.
        lab.state().setText(R3, { attribute: "LabelText", language: null }, "Anders");
        expect(factsNow()).toEqual([[both[0]], expect.arrayContaining([[R3.id, "text"], both[1]])]);
    });

    it("names every button whose function gets something else", async () => {
        const name = { type: "enable", id: "cmdkit.lab.R1.Enable" } as const;
        const lab = await openLab((ribbon) => edited(ribbon, "cmdkit.lab.R2.Command", "cmdkit.lab.R2.Enable", name.id));
        lab.state().setCondition(R1, { ...CAN_RUN, parameters: [] }, { name, forAll: true });
        const [group] = groupChanges(lab.own(), lab.draft());
        expect(group!.facts.map(({ button, kind }) => [button.id, kind])).toEqual([
            [R1.id, "conditionChanged"],
            [R2.id, "conditionChanged"],
        ]);
    });

    it("names the buttons also when a group without any goes by the same rule", async () => {
        const lab = await openLab((ribbon) => {
            const [group] = ownGroup("own.Group").map((xml) => xml.replace("Mscrm.Enabled", "own.Group.Command").replace(/<Button[^>]*>/, ""));
            const command = `<CommandDefinition Id="own.Group.Command"><EnableRules /><DisplayRules><DisplayRule Id="${RULE.id}" /></DisplayRules><Actions /></CommandDefinition>`;
            const added = withParts(
                ["R2", "R3"].reduce(withRule, ribbon),
                group!,
                command,
                `<DisplayRule Id="${RULE.id}"><FormStateRule State="Existing" /></DisplayRule>`,
            );
            // The first part that needs the rule is the one it belongs to.
            return { ...added, parts: [...added.parts].sort((a, b) => Number(b.id.startsWith("own.")) - Number(a.id.startsWith("own."))) };
        });
        lab.state().setCondition(R2, NEW, { name: RULE, forAll: true });
        const [group, ...others] = groupChanges(lab.own(), lab.draft());
        expect(others).toEqual([]);
        expect(group!.button).toMatchObject({ id: R2.id });
        expect(group!.facts.map(({ button }) => button.id)).toEqual([R2.id, R3.id]);
    });

    it("keeps a button away while the app does not know the value, unless a rule of another tool says otherwise", async () => {
        const lab = await openLab();
        const name = lab.state().setCondition(R1, BIG)!;
        expect(lab.xmlOf(name.id)).toContain('Default="false"');
        const other = await sharing('<ValueRule Field="cmdkit_kind" Value="1" />');
        expect(demandsOf(other, R2)).toEqual([{ ...BIG, value: "1", orUnknown: true }]);
        other.state().setCondition(R2, { ...BIG, orUnknown: true }, { name: RULE, forAll: true });
        expect(other.xmlOf(RULE.id)).toBe(`<DisplayRule Id="${RULE.id}"><ValueRule Field="cmdkit_kind" Value="2" /></DisplayRule>`);
    });

    it("takes no answer for a yes or a no, and leaves the rule alone where it says so already", async () => {
        const lab = await sharing('<ValueRule Field="cmdkit_kind" Value="1" Default="1" />');
        const change = (demand: Demand) => {
            lab.state().setCondition(R2, demand, { name: RULE, forAll: true });
            return /<ValueRule.*\/>/.exec(lab.xmlOf(RULE.id)!)?.[0];
        };
        expect(change({ ...BIG, orUnknown: true })).toBe('<ValueRule Field="cmdkit_kind" Value="2" Default="1" />');
        expect(change({ ...BIG, orUnknown: false })).toBe('<ValueRule Field="cmdkit_kind" Value="2" Default="false" />');
        expect(change({ ...BIG, orUnknown: true })).toBe('<ValueRule Field="cmdkit_kind" Value="2" Default="true" />');
        expect(await lab.run(lab.own(), lab.draft())).toEqual(PROVEN);
    });

    it("calls another function, and only gives it something else when the user wants that", async () => {
        const name = { type: "enable", id: "cmdkit.lab.R1.Enable" } as const;
        const lab = await openLab((ribbon) =>
            edited(edited(ribbon, name.id, "</CustomRule>", '<StringParameter Value="x" /></CustomRule>'), name.id, 'Default="false" ', ""),
        );
        const now = () =>
            demandIn(
                lab.draft(),
                conditionsOf(lab, R1).find(({ id }) => id === name.id)!,
            );
        const old = { ...CAN_RUN, parameters: [filledIn("PrimaryControl"), { element: "StringParameter", value: "x" }], orUnknown: true };
        expect(now()).toEqual(old);
        const before = lab.xmlOf(name.id)!;
        const hello = { ...old, functionName: "cmdkit.hello" };
        lab.state().setCondition(R1, hello, { name });
        expect(lab.xmlOf(name.id)).toBe(before.replace("canRun", "hello"));
        lab.state().setCondition(R1, { ...hello, parameters: EVERY_KIND }, { name });
        expect(now()).toEqual({ ...hello, parameters: EVERY_KIND });
        expect(await lab.run(lab.own(), lab.draft())).toEqual(PROVEN);
    });

    it("keeps the way a file is written that is no web resource", async () => {
        const name = { type: "enable", id: "cmdkit.lab.R1.Enable" } as const;
        const file = "/_static/_common/scripts/RibbonActions.js";
        const lab = await openLab((ribbon) => edited(ribbon, name.id, 'Library="[^"]*"', `Library="${file}"`));
        const now = demandIn(
            lab.draft(),
            conditionsOf(lab, R1).find(({ id }) => id === name.id)!,
        );
        expect(now).toMatchObject({ library: file });
        const before = lab.xmlOf(name.id)!;
        lab.state().setCondition(R1, { ...now, functionName: "XrmCore.other" } as Demand, { name });
        expect(lab.xmlOf(name.id)).toBe(before.replace("cmdkit.canRun", "XrmCore.other"));
    });

    it("stays shared when the change asks for what is there already", async () => {
        const lab = await sharing();
        expect(lab.state().setCondition(R2, EDITABLE, { name: RULE })).toEqual(RULE);
        expect(lab.state().edits).toBeNull();
    });

    it("counts a button of the other bar with the same id", async () => {
        const lab = await openLab((ribbon) => {
            const twin = ribbon.parts.find(({ id }) => id === V1.action)!;
            const inSubgrid = JSON.parse(JSON.stringify(twin.xml).replaceAll("HomepageGrid", "SubGrid")) as typeof twin.xml;
            const id = `${V1.action}.SubGrid`;
            return { ...ribbon, parts: [...ribbon.parts, { id, xml: { ...inSubgrid, attributes: { ...inSubgrid.attributes, Id: id } } }] };
        }, "view");
        const twin = { ...V1, action: `${V1.action}.SubGrid` };
        const name = lab.state().setCondition(V1, ONE)!;
        lab.state().addCondition(twin, name);
        expect(conditionsOf(lab, V1).find(({ id }) => id === name.id)!.usedBy).toMatchObject([twin]);
    });

    it("leaves a button alone that runs the same command", async () => {
        const lab = await openLab((ribbon) => {
            const same = edited(withRule(ribbon, "R2"), R3.action, 'Command="[^"]*"', 'Command="cmdkit.lab.R2.Command"');
            return withParts(same, `<DisplayRule Id="${RULE.id}"><FormStateRule State="Existing" /></DisplayRule>`);
        });
        lab.state().setCondition(R2, NEW, { name: RULE });
        expect([demandsOf(lab, R2), demandsOf(lab, R3)]).toEqual([[NEW], [EDITABLE]]);
        expect(lab.state().findings).toEqual(CLEAN);
    });

    it("never touches an own version of a rule of Microsoft, because its buttons go by it", async () => {
        const name = { type: "enable", id: "Mscrm.FormStateNotNew" } as const;
        const lab = await openLab((ribbon) => withParts(ribbon, `<EnableRule Id="${name.id}"><FormStateRule State="Existing" /></EnableRule>`));
        lab.state().addCondition(R2, name);
        const before = lab.xmlOf(name.id);
        const copy = lab.state().setCondition(R2, NEW, { name, forAll: true })!;
        expect(copy.id).toMatch(/^cmdkit\./);
        expect(lab.xmlOf(name.id)).toBe(before);
        expect(demandsOf(lab, R2)).toEqual([NEW]);
    });

    it("never touches a rule that an own version of a command of Microsoft names, and the preview and the app agree about its button", async () => {
        const lab = await openLab((ribbon) => {
            const save =
                '<CommandDefinition Id="Mscrm.SavePrimary"><EnableRules /><DisplayRules><DisplayRule Id="own.Saved" /></DisplayRules><Actions /></CommandDefinition>';
            return withParts(["R2", "R3"].reduce(withRule, ribbon), save, '<DisplayRule Id="own.Saved"><FormStateRule State="Existing" /></DisplayRule>');
        });
        lab.state().setCondition(R2, NEW, { name: RULE, forAll: true });
        expect([demandsOf(lab, R2), demandsOf(lab, R3)]).toEqual([[NEW], [EDITABLE]]);
        expect(lab.xmlOf(RULE.id)).toContain("Existing");
        const preview = lab.shown();
        expect(await lab.run(lab.own(), lab.draft())).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(lab.world), LAB, "form"))).toEqual(asInApp(preview));
    });

    it("turns an answer around, and a missing answer only when the user wants that", async () => {
        const lab = await sharing('<ValueRule Field="cmdkit_kind" Value="1" Default="false" InvertResult="1" />');
        const small = { ...BIG, value: "1" };
        // The app inverts what the rule says about a missing answer too.
        expect(demandsOf(lab, R2)).toEqual([{ ...not(small), orUnknown: true }]);
        const change = (demand: Demand) => {
            lab.state().setCondition(R2, demand, { name: RULE, forAll: true });
            return /<ValueRule Field="cmdkit_kind" Value="1" (.*) \/>/.exec(lab.xmlOf(RULE.id)!)?.[1];
        };
        expect(change(not(small))).toBe('Default="true" InvertResult="1"');
        expect(change(small)).toBe('Default="false"');
        expect(change({ ...not(small), orUnknown: true })).toBe('Default="false" InvertResult="true"');
        expect(demandsOf(lab, R2)).toEqual([{ ...not(small), orUnknown: true }]);
    });

    it("takes in another way to be met and gives it up again, and leaves the others alone", async () => {
        const rule = '<ValueRule Field="cmdkit_kind" Value="1" Default="0" InvertResult="0" />';
        const lab = await sharing(rule);
        const small = { ...BIG, value: "1" };
        const change = (demand: Demand, without?: number) => {
            lab.state().setCondition(R2, demand, { name: RULE, forAll: true, without });
            return lab.xmlOf(RULE.id)!.replace(`<DisplayRule Id="${RULE.id}">`, "").replace("</DisplayRule>", "");
        };
        const big = '<ValueRule Field="cmdkit_kind" Value="2" Default="false" />';
        expect(change(either(small, BIG))).toBe(`<OrRule><Or>${rule}</Or><Or>${big}</Or></OrRule>`);
        const isNew = '<FormStateRule State="Create" />';
        expect(change(either(small, BIG, NEW))).toBe(`<OrRule><Or>${rule}</Or><Or>${big}</Or><Or>${isNew}</Or></OrRule>`);
        expect(change(either(small, NEW), 1)).toBe(`<OrRule><Or>${rule}</Or><Or>${isNew}</Or></OrRule>`);
        expect(lab.state().findings).toEqual(CLEAN);
        expect(await lab.run(lab.own(), lab.draft())).toEqual(PROVEN);
        expect(change(small, 1)).toBe(rule);
    });

    // The tool sees no difference between the last two.
    it.each([
        ['<EntityPrivilegeRule PrivilegeType="Read" PrivilegeDepth="Global" EntityName="cmdkit_lab" />', "Read"],
        ['<EntityPrivilegeRule PrivilegeType="Write" PrivilegeDepth="Deep" AppliesTo="PrimaryEntity" EntityName="cmdkit_lab" />', "Write"],
        ['<EntityPrivilegeRule EntityName="cmdkit_lab" PrivilegeDepth="Basic" PrivilegeType="Write" />', "Write"],
    ])("goes on with the right rule when another one like it changes or goes: %s", async (first, privilege) => {
        const second = '<EntityPrivilegeRule PrivilegeType="Write" PrivilegeDepth="Basic" AppliesTo="SelectedEntity" EntityName="cmdkit_lab" />';
        const lab = await sharing(`<OrRule><Or>${first}</Or><Or>${second}</Or></OrRule>`);
        const may = { ...MAY_WRITE, privilege };
        expect(demandsOf(lab, R2)).toEqual([either(may, MAY_WRITE)]);
        const change = (demand: Demand, without?: number) => {
            lab.state().setCondition(R2, demand, { name: RULE, forAll: true, without });
            expect(demandsOf(lab, R2)).toEqual([demand]);
            return lab.xmlOf(RULE.id);
        };
        const changed = first.replace(`"${privilege}"`, '"Delete"');
        expect(change(either({ ...may, privilege: "Delete" }, MAY_WRITE))).toBe(
            `<DisplayRule Id="${RULE.id}"><OrRule><Or>${changed}</Or><Or>${second}</Or></OrRule></DisplayRule>`,
        );
        lab.state().undo();
        expect(lab.state().setCondition(R2, MAY_WRITE, { name: RULE, forAll: true })).toBeNull();
        expect(change(MAY_WRITE, 0)).toBe(`<DisplayRule Id="${RULE.id}">${second}</DisplayRule>`);
        // Each may ask for the same for a while.
        change(either(MAY_WRITE, MAY_WRITE));
        expect(change(either(MAY_WRITE, may), 1)).toContain(second);
    });

    it("leaves a rule as it is written when the one before it goes", async () => {
        const several = '<SelectionCountRule AppliesTo="PrimaryEntity" Minimum="2" />';
        const atMostOne = '<SelectionCountRule AppliesTo="SelectedEntity" Maximum="1" />';
        const lab = await openLab();
        const name = { type: "enable", id: "cmdkit.lab.R1.Enable" } as const;
        const ribbon = edited(lab.own(), name.id, "<CustomRule.*</CustomRule>", `<OrRule><Or>${several}</Or><Or>${atMostOne}</Or></OrRule>`);
        const second = { ...ONE, minimum: 0 };
        expect(demandIn(ribbon, name)).toEqual(either({ ...ONE, minimum: 2, maximum: null }, second));
        const changed = changeCondition(ribbon, R1, second, { name, without: 0 }, "cmdkit", new Set())!;
        const rule = changed.ribbon.parts.find(({ id }) => id === changed.name.id)!;
        expect(writeXml(rule.xml)).toBe(`<EnableRule Id="${changed.name.id}">${atMostOne}</EnableRule>`);
    });

    it.each(["only this button", "all"])("moves to where the schema allows all of it, for %s", async (who) => {
        const lab = await sharing('<FormStateRule State="Create" />');
        const name = lab.state().setCondition(R2, either(NEW, CAN_RUN), { name: RULE, forAll: who === "all" })!;
        expect(name.type).toBe("enable");
        expect(demandsOf(lab, R2)).toEqual([either(NEW, CAN_RUN)]);
        expect(demandsOf(lab, R3)).toEqual([who === "all" ? either(NEW, CAN_RUN) : NEW]);
        expect(lab.xmlOf(RULE.id) === undefined).toBe(who === "all");
        expect(lab.state().findings).toEqual(CLEAN);
        const preview = lab.shown();
        expect(await lab.run(lab.own(), lab.draft())).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(lab.world), LAB, "form"))).toEqual(asInApp(preview));
        // No type of rule knows both.
        expect(lab.state().setCondition(R2, either(MAY_WRITE, CAN_RUN), { name })).toBeNull();
        expect(lab.state().setCondition(R2, either(MAY_WRITE, CAN_RUN))).toBeNull();
    });

    it("is not offered for what the tool would have to simplify, nor for a rule of Microsoft", async () => {
        const two = '<FormStateRule State="Create" /><FormStateRule State="Existing" />';
        // It asks about the record, while the tool only writes the one about the table.
        const record = '<RecordPrivilegeRule PrivilegeType="Write" AppliesTo="PrimaryEntity" />';
        const alone = await openLab();
        const enable = { type: "enable", id: "cmdkit.lab.R1.Enable" } as const;
        for (const rule of [record, `<OrRule><Or>${record}</Or><Or><FormStateRule State="Create" /></Or></OrRule>`]) {
            const ribbon = edited(alone.own(), enable.id, "<CustomRule.*</CustomRule>", rule);
            expect(demandIn(ribbon, enable)).toBeNull();
            expect(changeCondition(ribbon, R1, NEW, { name: enable }, "cmdkit", new Set())).toBeNull();
        }
        for (const rule of [two, `<OrRule><Or>${two}</Or><Or><FormStateRule State="Disabled" /></Or></OrRule>`])
            expect(demandsOf(await sharing(rule), R2)).toEqual([]);
        const lab = await openLab(undefined, "view");
        lab.state().addCondition(V1, { type: "enable", id: "Mscrm.SelectionCountExactlyOne" });
        const [condition] = ownChains(lab.draft(), lab.shown())
            .find(({ button }) => button.id === V1.id)!
            .conditions.slice(-1);
        expect(condition).toMatchObject({ checks: [ONE] });
        expect(demandIn(lab.draft(), condition!)).toBeNull();
    });
});
