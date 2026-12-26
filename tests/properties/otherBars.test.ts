/** A table has one ribbon for all its bars, and some entries of the subgrid have ids of the view. Whatever the user does in one bar, the others stay. */
import fc from "fast-check";
import { expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl, everyList, type AppBar } from "../../src/core/ribbon/appBar";
import { iconOf } from "../../src/core/ribbon/icon";
import { hiddenPlaces } from "../../src/core/ribbon/hiding";
import { belongsTo, type BarLocation } from "../../src/core/ribbon/location";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { movableIn, ownVersions } from "../../src/core/ribbon/movingOriginals";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { asInApp } from "../support/bars";
import { openLab } from "../support/openLab";
import { LAB } from "../support/publishing";

const BARS = ["view", "subgrid", "form"] as const;
const number = fc.nat({ max: 1000 });
const step = fc.record({
    bar: fc.constantFrom(...BARS),
    does: fc.constantFrom("move", "move", "into", "leave", "hide", "show", "icon", "rename", "customize", "publish"),
    button: number,
    beside: number,
    isYes: fc.boolean(),
});

/** The lists of a bar. The app still counts the original of a moved button for the order, the preview does not, so that one may differ. */
const listsOf = (bar: AppBar) =>
    everyList(asInApp(bar)).map(({ id, controls }) => ({
        id,
        controls: controls.map((control) => ({ ...control, menu: control.menu?.map((list) => list.id) })).sort((a, b) => a.id.localeCompare(b.id)),
    }));

it("a change in one bar leaves the others alone", async () => {
    await fc.assert(
        fc.asyncProperty(fc.array(step, { minLength: 3, maxLength: 9 }), async (steps) => {
            const { state, own, draft, shown, run, world } = await openLab(undefined, "view");
            const allBut = async <T>(changed: string | null, read: (bar: AppBar) => T) => {
                const all: Record<string, T> = {};
                for (const bar of BARS) if (bar !== changed) all[bar] = read(await previewOf(bar));
                return all;
            };
            const previewOf = async (bar: (typeof BARS)[number]) => {
                await state().selectLocation(bar);
                return shown();
            };
            /** The buttons of Microsoft that stand in their place in the other bars, in a version of the user. */
            const versionsBeside = (changed: BarLocation) => {
                const inPlace = ownButtons(draft()).filter(({ id, list }) => list === null && !belongsTo(id, changed));
                return inPlace.filter(ownVersions(draft())).map(({ id }) => id);
            };
            const publish = async () => {
                const before = await allBut(null, listsOf);
                const result = await run(own(), draft());
                expect(result.kind === "written" ? result.proof : result).toMatchObject({ environment: [], solution: [], app: { missing: [] } });
                for (const bar of BARS) expect(listsOf(await loadBar(createFakeDataverseClient(world), LAB, bar))).toEqual(before[bar]);
                state().settle(LAB, draft());
                await state().openTable(LAB, "view");
            };
            for (const { bar, does, button, beside, isYes } of steps) {
                if (does === "publish") {
                    if (own() !== draft()) await publish();
                    continue;
                }
                const before = await allBut(bar, asInApp);
                const versions = versionsBeside(bar);
                await state().selectLocation(bar);
                // Most of what can go wrong is around the two menus for Excel.
                const controls = everyControl(shown()).filter(({ modern }) => !modern);
                const around = controls.filter(({ id }) => /Excel|Worksheet|Workesheet|Pivot|NewRecord$|Deactivate$|^cmdkit/.test(id));
                const target = around[button % around.length]!;
                const buttons = ownButtons(draft()).filter(({ location, list }) => location === bar && list !== null);
                const mine = buttons.find(({ id }) => id === target.id);
                if (does === "move" || does === "into") {
                    const moving = movableIn(draft(), shown()).get(target.id);
                    const [list] = around.filter(({ id }) => id !== target.id).flatMap(({ menu }) => menu ?? []);
                    const place = { beside: controls[beside % controls.length]!.id, side: isYes ? ("before" as const) : ("after" as const) };
                    // The window keeps other kinds of controls out of menus.
                    const isInMenu = everyControl(shown()).some(({ menu }) => menu?.some((each) => each.controls.some(({ id }) => id === place.beside)));
                    if (moving && (moving.canBeEntry || !(isInMenu || does === "into")))
                        state().moveButton(moving, does === "into" && list ? { into: list.id } : place);
                } else if (does === "leave" && mine && ownVersions(draft())(mine)) state().leaveOwnVersion(mine, isYes);
                else if (does === "hide" && !mine) state().hide(target.id);
                else if (does === "show" && hiddenPlaces(draft(), bar).size) state().showAgain([...hiddenPlaces(draft(), bar)][0]!);
                else if (does === "customize") {
                    if (state().withCustomized(target.id)) {
                        state().customize(target.id);
                        const isVersion = ownVersions(draft());
                        expect(ownButtons(draft()).filter((button) => button.id === target.id && isVersion(button) && belongsTo(button.id, bar))).toHaveLength(
                            1,
                        );
                    }
                } else if (does === "rename" && mine) state().setText(mine, { attribute: "LabelText", language: null }, `Name ${button}`);
                else if (does === "icon" && !target.isHidden && !target.menu) {
                    const isKnown = mine ?? target.written;
                    if (isKnown && (mine || bar === "view")) {
                        state().setImage(mine ?? { id: target.id, action: null, written: target.written }, "Add");
                        expect(everyControl(shown()).find(({ id }) => id === target.id)!.icon).toEqual(iconOf("Add"));
                    }
                }
                expect(versionsBeside(bar)).toEqual(versions);
                expect(await allBut(bar, asInApp)).toEqual(before);
                expect(state().findings).toEqual({ status: "ready", value: [] });
            }
            if (own() !== draft()) await publish();
        }),
        { numRuns: 25 },
    );
}, 120_000);
