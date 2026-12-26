import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl, everyList, loadOriginals, type AppBar } from "../../src/core/ribbon/appBar";
import { checkRibbon } from "../../src/core/ribbon/check";
import {
    addCondition,
    changeCondition,
    demandIn,
    FORM_STATE_DEMANDS,
    isOthersToo,
    makeCondition,
    type Demand,
    type SingleDemand,
} from "../../src/core/ribbon/conditionEditing";
import { addButton, removeAction, withCommandChanged } from "../../src/core/ribbon/commandEditing";
import type { Condition } from "../../src/core/ribbon/conditions";
import { draftBar } from "../../src/core/ribbon/draftBar";
import { setText, textsOf } from "../../src/core/ribbon/editing";
import { hide, placesOfHides } from "../../src/core/ribbon/hiding";
import { iconOf } from "../../src/core/ribbon/icon";
import { belongsTo, isModernGroup, sameBar } from "../../src/core/ribbon/location";
import { ownChains, type Chain } from "../../src/core/ribbon/ownChains";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { deleteButton, type Place } from "../../src/core/ribbon/placing";
import { movableIn, moveAny, ownVersions, shownAgain, takenOriginals, withoutOwnVersion, withOwnVersion } from "../../src/core/ribbon/movingOriginals";
import { groupChanges } from "../../src/core/ribbon/changeGroups";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { changesBetween, type RibbonChange } from "../../src/core/ribbon/ribbonChanges";
import { restyle, withoutRestyling } from "../../src/core/ribbon/restyling";
import { filledIn, type Parameter } from "../../src/core/ribbon/parameters";
import { ribbonDiff } from "../../src/core/ribbon/ribbonDiff";
import { loadSurroundings } from "../../src/core/ribbon/surroundings";
import { element, parseXml, writeXml } from "../../src/core/xml/xml";
import { asInApp } from "../support/bars";
import { edited, EVERY_KIND, menu, mixedMenu, ownGroup, withParts } from "../support/drafts";
import { inExportMenu, LAB, publish, type Change } from "../support/publishing";

const kindIs = (value: string) => ({ kind: "value" as const, column: "cmdkit_kind", value, orUnknown: false, inverted: false });
const canRun = (...parameters: Parameter[]) => ({
    kind: "javascript" as const,
    library: "cmdkit_/lab.js",
    functionName: "cmdkit.canRun",
    parameters,
    orUnknown: false,
    inverted: false,
});
const single = fc
    .tuple(
        fc.constantFrom<SingleDemand[]>(
            ...Object.values(FORM_STATE_DEMANDS),
            kindIs("1"),
            kindIs("2"),
            canRun(filledIn("PrimaryControl")),
            canRun(...EVERY_KIND),
        ),
        fc.boolean(),
    )
    .map(([demand, inverted]) => ({ ...demand, inverted }));
const demand = fc.oneof(
    single,
    fc.array(single, { minLength: 2, maxLength: 3 }).map((of): Demand => ({ kind: "anyOf", of })),
);
const pick = fc.nat({ max: 1000 });
const step = fc.oneof(
    {
        weight: 6,
        arbitrary: fc.record({ kind: fc.constant("move" as const), button: pick, beside: pick, side: fc.constantFrom("before" as const, "after" as const) }),
    },
    {
        weight: 4,
        arbitrary: fc.record({
            kind: fc.constant("moveOriginal" as const),
            button: pick,
            beside: pick,
            side: fc.constantFrom("before" as const, "after" as const),
        }),
    },
    { weight: 4, arbitrary: fc.record({ kind: fc.constant("customize" as const), button: pick }) },
    { weight: 4, arbitrary: fc.record({ kind: fc.constant("command" as const), button: pick, isLess: fc.boolean() }) },
    { weight: 2, arbitrary: fc.record({ kind: fc.constant("leaveOwn" as const), button: pick, isShown: fc.boolean() }) },
    { weight: 3, arbitrary: fc.record({ kind: fc.constant("into" as const), button: pick, list: pick }) },
    { weight: 2, arbitrary: fc.record({ kind: fc.constant("rename" as const), button: pick, text: fc.stringMatching(/^[A-Za-z<&"' ]{0,6}x$/) }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant("delete" as const), button: pick }) },
    { weight: 3, arbitrary: fc.record({ kind: fc.constant("toggle" as const), button: pick }) },
    { weight: 3, arbitrary: fc.record({ kind: fc.constant("icon" as const), button: pick, image: fc.constantFrom("Add", "Delete", null) }) },
    {
        weight: 6,
        arbitrary: fc.record({
            kind: fc.constant("condition" as const),
            button: pick,
            does: fc.constantFrom("make" as const, "take" as const, "change" as const, "changeAll" as const),
            demand,
            without: fc.option(fc.nat({ max: 2 }), { nil: undefined }),
        }),
    },
    {
        weight: 1,
        arbitrary: fc.record({
            kind: fc.constant("add" as const),
            button: pick,
            what: fc.constantFrom("button" as const, "menu" as const),
            isModern: fc.boolean(),
        }),
    },
);

const inView = (xml: string) =>
    xml.replace("Mscrm.Form.cmdkit_lab.MainTab.Save", "Mscrm.HomepageGrid.cmdkit_lab.MainTab.Management").replaceAll("cmdkit.lab.R1", "cmdkit.lab.V1");
const menus = [...mixedMenu("own.First"), menu("own.Second", "A"), menu("own.Third")];
const naming = (id: string) => `<DisplayRules><DisplayRule Id="${id}" /></DisplayRules>`;
/** Two groups of buttons with a condition of their own. A command of Microsoft has got the one of the second group too. */
function sharing(ribbon: OwnRibbon, [first, second]: [string[], string[]], microsofts: string): OwnRibbon {
    const giving = (rule: string) => (before: OwnRibbon, key: string) =>
        edited(before, `cmdkit.lab.${key}.Command`, "<DisplayRules( />|></DisplayRules>)", naming(rule));
    return withParts(
        second.reduce(giving("own.Saved"), first.reduce(giving("own.New"), ribbon)),
        `<CommandDefinition Id="${microsofts}"><EnableRules />${naming("own.Saved")}<Actions /></CommandDefinition>`,
        '<DisplayRule Id="own.New"><FormStateRule State="Create" /></DisplayRule>',
        '<DisplayRule Id="own.Saved"><FormStateRule State="Existing" /></DisplayRule>',
    );
}
const PREPARED = {
    form: (ribbon: OwnRibbon) =>
        withParts(
            sharing(
                ribbon,
                [
                    ["R2", "F4", "F6", "F8", "FB"],
                    ["R3", "FE"],
                ],
                "Mscrm.SavePrimary",
            ),
            ...menus,
            ...ownGroup("Mscrm.Form.cmdkit_lab.MainTab.Own"),
        ),
    view: (ribbon: OwnRibbon) =>
        withParts(
            sharing(
                ribbon,
                [
                    ["V1", "V3", "V5", "V6", "V9"],
                    ["V2", "V4"],
                ],
                "Mscrm.NewRecordFromGrid",
            ),
            ...menus.map(inView),
            inExportMenu,
        ),
};

/** Has another icon from the start, so that its own one comes back. */
const RESTYLED = { form: "Mscrm.Form.cmdkit_lab.Delete", view: "Mscrm.HomepageGrid.cmdkit_lab.StaticWorksheetAll" };

/** The buttons that are own ones for the user. */
const chainButtons = (ribbon: OwnRibbon) => ownChains(ribbon, null).map(({ button }) => button);

/** A group only modern commands stand in is gone without them. */
const idsIn = (bar: AppBar, without: ReadonlySet<string> = new Set()) =>
    Object.fromEntries(
        everyList(bar)
            .map(({ id, controls }) => [id, controls.map((control) => control.id).filter((each) => !without.has(each))] as const)
            .filter(([id, ids]) => !isModernGroup(id) || ids.length),
    );

/** What the user sees before the publish must be all there is: every changed part once, and in its lines both states to the letter. */
function showsEveryChange(before: OwnRibbon, after: OwnRibbon) {
    const changes = groupChanges(before, after).flatMap((group) => group.changes);
    const nameOf = ({ part }: RibbonChange) => `${part.kind}|${part.id}`;
    expect(changes.map(nameOf).sort()).toEqual(changesBetween(before, after).map(nameOf).sort());
    const rowsOf = ribbonDiff(before, after);
    for (const change of changes) {
        const rows = rowsOf(change);
        for (const side of ["before", "after"] as const) {
            const lines = rows.flatMap((row) => row[side] ?? []);
            expect(lines.length ? writeXml(parseXml(lines.map(({ text }) => text.trim()).join(""))) : null).toBe(change[side] && writeXml(change[side]));
            expect(lines.map(({ number }) => number - lines[0]!.number)).toEqual(lines.map((_, index) => index));
        }
        expect(rows.every(({ before: old, after: current, isChanged }) => isChanged === (old?.text !== current?.text))).toBe(true);
    }
}

describe("whatever a user does with the buttons of a bar and its menus", () => {
    it.each(["form", "view"] as const)(
        "a move does what it says, and the app shows the %s as the preview did",
        async (location) => {
            const untouched = everyControl(await loadBar(createFakeDataverseClient(), LAB, location));
            const allWritten = untouched.flatMap((control) => control.written ?? []);
            const written = new Map(untouched.flatMap((control) => (control.written?.name === "Button" ? [[control.id, control.written]] : [])));
            const restyled = { id: RESTYLED[location], written: written.get(RESTYLED[location]) };
            const prepare: Change = (ribbon) => restyle(PREPARED[location](ribbon), ribbon, restyled, "Appointment", "cmdkit", null);
            // Of those with the same number only the app knows the order, and nobody what it does once one was deleted and has come back.
            const apart = (row: Record<string, unknown>, index: number) => row.ParentAppActionId === null && (row.sequence = Number(row.sequence) + index);
            const { stored, run, world } = await publish(prepare, { setUp: ({ tables }) => tables.appactions!.forEach(apart) });
            const base = await stored();
            const client = createFakeDataverseClient(world);
            const published = await loadBar(client, LAB, location);
            world.tables.ribbontabtocommandmaps!.push(...everyList(published).map(({ id }) => ({ ismanaged: true, entity: null, controlid: id })));
            // The window looks up the icons of a menu of Microsoft as soon as it moves.
            const icons = { id: "", xml: element("CustomAction", {}, allWritten) };
            const surroundings = await loadSurroundings(client, { ...base, parts: [...base.parts, icons] });
            const originals = await loadOriginals(client, LAB, location);
            const shown = (draft: OwnRibbon) => draftBar(published, base, draft, originals);

            const basis = { barOf: shown, published: base, prefix: "cmdkit", surroundings, originals };
            function moved(draft: OwnRibbon, button: { id: string; action: string | null; modern?: unknown }, place: Place): OwnRibbon {
                const before = shown(draft);
                const next = moveAny(draft, button, place, basis);
                const after = shown(next);
                // A menu of Microsoft that moves leaves its hidden entries behind.
                const there = new Set(everyControl(after).map(({ id }) => id));
                const left = new Set(everyControl(before).flatMap(({ id, isHidden }) => (isHidden && !there.has(id) ? [id] : [])));
                expect(idsIn(after, new Set([button.id]))).toEqual(idsIn(before, new Set([button.id, ...left])));
                if (next === draft) return next;
                // Beside a modern command it may go on to another group.
                const inBar = after.groups.flatMap(({ list }) => list.controls);
                const lists = [inBar, ...everyControl(after).flatMap(({ menu }) => menu?.map(({ controls }) => controls) ?? [])];
                const ids = lists.map((controls) => controls.map(({ id }) => id)).find((all) => all.includes(button.id))!;
                if ("into" in place) expect(idsIn(after)[place.into]!.at(-1)).toBe(button.id);
                else {
                    const [from, to] = [ids.indexOf(place.beside), ids.indexOf(button.id)];
                    expect(from).toBeGreaterThanOrEqual(0);
                    expect(place.side === "after" ? to > from : to < from).toBe(true);
                    // Own buttons can always make room. Only one of Microsoft may be in the way, or one of the other kind beside Microsoft's: with
                    // the same number, a modern one stands before that and one of the ribbon behind it. One of the other kind also stays where a
                    // group only takes its kind, so that the button goes on to the next group.
                    const all = new Map(chainButtons(next).map((each) => [each.id, each]));
                    const around = after.groups.find(({ list }) => list.controls.some(({ id }) => id === button.id));
                    const isMade = around?.list.controls.some(({ id }) => id === place.beside) && around.list.controls.every(({ id }) => all.has(id));
                    const own = new Set([...all.values()].flatMap(({ id, modern }) => (isMade || Boolean(modern) === Boolean(button.modern) ? [id] : [])));
                    const between = ids.slice(Math.min(from, to) + 1, Math.max(from, to));
                    expect(between.every((id) => own.has(id)) ? between : []).toEqual([]);
                }
                return next;
            }

            await fc.assert(
                fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 12 }), async (steps) => {
                    let draft = base;
                    for (const each of steps) {
                        const buttons = chainButtons(draft).filter((button) => sameBar(button.location, location));
                        const button = buttons[each.button % buttons.length];
                        if (!button) break;
                        if (each.kind === "add")
                            draft = addButton(
                                draft,
                                base,
                                { kind: each.what, location, prefix: "cmdkit", label: "New", isModern: each.isModern },
                                surroundings,
                            ).ribbon;
                        else if (each.kind === "delete")
                            draft = takenOriginals(draft, surroundings)(button)
                                ? withoutOwnVersion(draft, button, false, basis)
                                : deleteButton(draft, button, surroundings);
                        else if (each.kind === "moveOriginal") {
                            const originalsNow = [...movableIn(draft, shown(draft)).values()].filter(({ action }) => action === null);
                            const controls = everyControl(shown(draft));
                            const original = originalsNow[each.button % originalsNow.length];
                            const beside = controls[each.beside % controls.length]!.id;
                            if (original?.canBeEntry) draft = moved(draft, original, { beside, side: each.side });
                        } else if (each.kind === "customize") {
                            const originalsNow = [...movableIn(draft, shown(draft)).values()].filter(({ action }) => action === null);
                            const { id } = originalsNow[each.button % originalsNow.length]!;
                            const before = shown(draft);
                            draft = withOwnVersion(draft, id, basis) ?? draft;
                            // Only the hidden entries of a menu are no longer there.
                            const there = new Set(everyControl(shown(draft)).map((control) => control.id));
                            const left = everyControl(before).flatMap((control) => (control.isHidden && !there.has(control.id) ? [control.id] : []));
                            expect(idsIn(shown(draft))).toEqual(idsIn(before, new Set(left)));
                        } else if (each.kind === "command") {
                            draft = withCommandChanged(draft, button, { known: published.commands, prefix: "cmdkit", surroundings }, (ribbon) =>
                                each.isLess
                                    ? removeAction(ribbon, button, 0, surroundings)
                                    : addCondition(ribbon, button, { type: "enable", id: "Mscrm.CanWritePrimary" }, "cmdkit", surroundings),
                            );
                        } else if (each.kind === "leaveOwn") {
                            const taken = buttons.filter(ownVersions(draft));
                            const own = taken[each.button % taken.length];
                            if (!own) continue;
                            draft = withoutOwnVersion(draft, own, each.isShown, basis);
                            // A moved menu does not show what is hidden in it.
                            const now = everyControl(shown(draft)).filter(({ id, isHidden }) => id === own.id && !isHidden);
                            expect(now).toHaveLength(each.isShown ? 1 : 0);
                        } else if (each.kind === "toggle") {
                            const own = new Set([base, draft].flatMap(chainButtons).map(({ id }) => id));
                            const others = everyControl(shown(draft)).filter(({ id, modern }) => !own.has(id) && !modern);
                            const { id, isHidden } = others[each.button % others.length]!;
                            draft = isHidden ? (shownAgain(draft, id, basis) ?? draft) : hide(draft, base, id, "cmdkit", surroundings);
                        } else if (each.kind === "icon") {
                            const ownNow = new Set(buttons.filter(ownVersions(draft)).map(({ id }) => id));
                            const others = everyControl(shown(draft)).filter(
                                ({ id, isHidden }) => written.has(id) && !ownNow.has(id) && !isHidden && belongsTo(id, location),
                            );
                            const control = others[each.button % others.length]!;
                            draft =
                                each.image === null
                                    ? withoutRestyling(draft, control.id)
                                    : restyle(draft, base, { id: control.id, written: written.get(control.id) }, each.image, "cmdkit", surroundings);
                            expect(everyControl(shown(draft)).find(({ id }) => id === control.id)!.icon).toEqual(
                                iconOf(each.image ?? written.get(control.id)!.attributes.ModernImage),
                            );
                        } else if (each.kind === "condition") {
                            const before = ownChains(draft, null);
                            const ribbon = draft;
                            const known = ({ conditions }: Chain) => conditions.filter((condition) => demandIn(ribbon, condition));
                            const withKnown = before.filter((chain) => sameBar(chain.button.location, location) && known(chain).length);
                            const other = withKnown[each.button % withKnown.length];
                            const name = other && known(other)[0];
                            if (each.does === "take") {
                                if (name) draft = addCondition(draft, button, name, "cmdkit", surroundings);
                                continue;
                            }
                            const change = each.does === "make" ? null : name && { name, forAll: each.does === "changeAll", without: each.without };
                            const target = change && other ? other.button : button;
                            const result = change
                                ? changeCondition(draft, target, each.demand, change, "cmdkit", surroundings)
                                : makeCondition(draft, target, each.demand, "cmdkit", surroundings);
                            if (!result) continue;
                            draft = result.ribbon;
                            // The button asks for it now, and the others for the same as before.
                            const isIt = (chain: Chain) => chain.button.id === target.id && chain.button.action === target.action;
                            const after = ownChains(draft, null);
                            const asked = after.find(isIt)!.conditions.find(({ type, id }) => type === result.name.type && id === result.name.id)!;
                            expect(demandIn(draft, asked)).toEqual(each.demand);
                            // For all, the others have got the same instead.
                            const isForAll = change?.forAll && !isOthersToo(ribbon, change.name, surroundings);
                            const says = (of: OwnRibbon, one: Condition) => JSON.stringify(demandIn(of, one) ?? one.checks);
                            const askedIn = (chains: Chain[], what: (one: Condition) => string) =>
                                chains.filter((chain) => !isIt(chain)).map(({ conditions }) => conditions.map(what).sort());
                            const isOld = ({ type, id }: Condition) => type === change?.name.type && id === change.name.id;
                            expect(askedIn(after, (one) => says(draft, one))).toEqual(
                                askedIn(before, (one) => (isForAll && isOld(one) ? says(draft, asked) : says(ribbon, one))),
                            );
                        } else if (each.kind === "rename") {
                            const { language } = textsOf(draft, button, "LabelText")[0]!;
                            draft = setText(draft, button, { attribute: "LabelText", language }, each.text, surroundings);
                        } else if (each.kind === "into") {
                            const lists = everyControl(shown(draft)).flatMap((control) => control.menu ?? []);
                            if (lists.length) draft = moved(draft, button, { into: lists[each.list % lists.length]!.id });
                        } else {
                            const controls = everyControl(shown(draft));
                            draft = moved(draft, button, { beside: controls[each.beside % controls.length]!.id, side: each.side });
                        }
                        expect(checkRibbon(draft, surroundings, { ...draft, parts: [] })).toEqual([]);
                        expect(new Set(placesOfHides(draft)).size).toBe(placesOfHides(draft).length);
                    }
                    showsEveryChange(base, draft);
                    const current = await stored();
                    if (changesBetween(current, draft).length) {
                        const result = await run(current, draft);
                        expect(result.kind === "written" ? result.proof : result).toMatchObject({ environment: [], solution: [] });
                    }
                    expect(asInApp(await loadBar(client, LAB, location))).toEqual(asInApp(shown(draft)));
                }),
                { numRuns: 60 },
            );
        },
        120_000,
    );
});
