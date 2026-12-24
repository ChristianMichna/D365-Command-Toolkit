import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { loadAppBar } from "../../src/core/ribbon/appBar";
import { draftBar } from "../../src/core/ribbon/draftBar";
import { deleteButton, moveButton, placedButtons, setText, textsOf } from "../../src/core/ribbon/editing";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { loadSurroundings } from "../../src/core/ribbon/surroundings";
import { LAB, publish } from "../support/publishing";

const pick = fc.nat({ max: 1000 });
const step = fc.oneof(
    {
        weight: 6,
        arbitrary: fc.record({ kind: fc.constant("move" as const), button: pick, beside: pick, side: fc.constantFrom("before" as const, "after" as const) }),
    },
    { weight: 2, arbitrary: fc.record({ kind: fc.constant("rename" as const), button: pick, text: fc.stringMatching(/^[A-Za-z<&"' ]{0,6}x$/) }) },
    { weight: 1, arbitrary: fc.record({ kind: fc.constant("delete" as const), button: pick }) },
);

describe("whatever a user does with the buttons of a bar", () => {
    it.each(["form", "view"] as const)(
        "a move does what it says, and the app shows the %s as the preview did",
        async (location) => {
            const { stored, run, world } = await publish((ribbon) => ribbon);
            const base = await stored();
            const client = createFakeDataverseClient(world);
            const surroundings = await loadSurroundings(client, base);
            const published = await loadAppBar(client, LAB, location);
            await fc.assert(
                fc.asyncProperty(fc.array(step, { minLength: 1, maxLength: 12 }), async (steps) => {
                    let draft = base;
                    for (const each of steps) {
                        const buttons = ownButtons(draft).filter((button) => button.location === location);
                        const button = buttons[each.button % buttons.length];
                        if (!button) break;
                        if (each.kind === "delete") draft = deleteButton(draft, button, surroundings);
                        else if (each.kind === "rename")
                            draft = setText(
                                draft,
                                button,
                                { attribute: "LabelText", language: textsOf(draft, button, "LabelText")[0]!.language },
                                each.text,
                                surroundings,
                            );
                        else {
                            const before = draftBar(published, base, draft);
                            const controls = before.groups.flatMap((group) => group.controls);
                            const beside = controls[each.beside % controls.length]!.id;
                            const next = moveButton(draft, before, button, { beside, side: each.side });
                            const group = draftBar(published, base, next).groups.find((group) => group.controls.some(({ id }) => id === beside))!;
                            const ids = group.controls.map(({ id }) => id);
                            const [from, to] = [ids.indexOf(beside), ids.indexOf(button.id)];
                            if (next !== draft && beside !== button.id) expect(each.side === "after" ? to > from : to >= 0 && to < from).toBe(true);
                            // Own buttons can always make room. Only one of Microsoft may be in the way.
                            const own = new Set(placedButtons(next).map(({ id }) => id));
                            const between = ids.slice(Math.min(from, to) + 1, Math.max(from, to));
                            if (next !== draft) expect(between.every((id) => own.has(id)) ? between : []).toEqual([]);
                            const others = (each: typeof before) =>
                                each.groups.map(({ controls }) => controls.map(({ id }) => id).filter((id) => id !== button.id));
                            expect(others(draftBar(published, base, next))).toEqual(others(before));
                            draft = next;
                        }
                    }
                    const current = await stored();
                    if (changesBetween(current, draft).length) expect((await run(current, draft)).kind).toBe("written");
                    expect(await loadAppBar(client, LAB, location)).toEqual(draftBar(published, base, draft));
                }),
                { numRuns: 40 },
            );
        },
        60_000,
    );
});
