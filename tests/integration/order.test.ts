/** The order of buttons of the ribbon and modern commands in one group: beside a hidden button, and in a group somebody has made. */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { everyList, loadOriginals, type AppBar } from "../../src/core/ribbon/appBar";
import { draftBar } from "../../src/core/ribbon/draftBar";
import { hide } from "../../src/core/ribbon/hiding";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { ownButtons } from "../../src/core/ribbon/ownButtons";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { moveButton } from "../../src/core/ribbon/placing";
import { ownGroup, withParts } from "../support/drafts";
import { LAB, publish } from "../support/publishing";

const NONE = new Set<string>();
/** A group where the button in the middle has no number, so it counts right behind the one before it. */
const REFRESH = "Mscrm.Form.cmdkit_lab.RefreshModernButton";
const PDF = "Mscrm.Form.cmdkit_lab.PDFButtonId";
const CHECKER = "AccessChecker.OpenDialog.cmdkit_lab.Button";
const GROUP = "Mscrm.Form.cmdkit_lab.MainTab.Own";
const [A, B] = [`${GROUP}.A`, `${GROUP}.B`];
const [R1, C4, M1] = ["cmdkit.lab.R1.Button", "cmdkit_mod.C4!cmdkit_lab!0", "cmdkit_mod.M1!cmdkit_lab!0"];

type Step = { hide: string } | { move: string; side: "before" | "after"; beside: string };

/** What the steps make of the list with a button, first in the preview and then in the app. */
async function orderAfter(steps: Step[], inList: string, setUp?: (world: FakeWorld) => void) {
    const { stored, run, world } = await publish((ribbon) => withParts(ribbon, ...ownGroup(GROUP)), { setUp });
    const base = await stored();
    const client = createFakeDataverseClient(world);
    const [published, originals] = [await loadBar(client, LAB, "form"), await loadOriginals(client, LAB, "form")];
    const shown = (draft: OwnRibbon) => draftBar(published, base, draft, originals);
    const draft = steps.reduce((ribbon, step) => {
        if ("hide" in step) return hide(ribbon, base, step.hide, "cmdkit", NONE);
        const button = ownButtons(ribbon).find(({ id }) => id === step.move)!;
        return moveButton(ribbon, shown(ribbon), button, { side: step.side, beside: step.beside }, NONE);
    }, base);
    const listIn = (bar: AppBar) => everyList(bar).find(({ controls }) => controls.some(({ id }) => id === inList))!.controls;
    const preview = listIn(shown(draft))
        .filter(({ isHidden }) => !isHidden)
        .map(({ id }) => id);
    expect((await run(base, draft)).kind).toBe("written");
    expect(listIn(await loadBar(client, LAB, "form")).map(({ id }) => id)).toEqual(preview);
    return preview;
}

describe("a modern command", () => {
    const hidden: Step = { hide: REFRESH };
    const behindPdf: Step = { move: C4, side: "after", beside: PDF };

    it.each<[string, Step[], string[]]>([
        ["stands where the user puts it beside a hidden button", [hidden, behindPdf], [PDF, C4, CHECKER]],
        ["shows where the app will have it once its neighbour is hidden", [{ move: C4, side: "before", beside: PDF }, hidden], [PDF, C4, CHECKER]],
        ["stays there when a button of the ribbon comes after it", [hidden, behindPdf, { move: R1, side: "after", beside: PDF }], [PDF, C4, CHECKER, R1]],
        ["stays there when a button of the ribbon comes before both", [hidden, behindPdf, { move: R1, side: "before", beside: PDF }], [R1, PDF, C4, CHECKER]],
    ])("%s", async (_, steps, expected) => {
        expect(await orderAfter(steps, PDF)).toEqual(expected);
    });

    it("does not keep the others in place when it shares its number with one of an installed solution", async () => {
        const [C1, C2, COPILOT] = ["cmdkit_mod.C1!cmdkit_lab!0", "cmdkit_mod.C2!cmdkit_lab!0", "msdyn_msdyn_Mscrm.Form.Copilot.Summarize!0"];
        const sameNumber = ({ tables }: FakeWorld) => {
            const rowOf = (id: string) => tables.appactions!.find(({ uniquename }) => uniquename === id)!;
            rowOf(COPILOT).sequence = rowOf(C1).sequence;
        };
        const [F1, F2, R3] = ["F1", "F2", "R3"].map((key) => `cmdkit.lab.${key}.Button`) as [string, string, string];
        const order = await orderAfter([{ move: R3, side: "after", beside: F1 }], F1, sameNumber);
        expect(order.slice(order.indexOf(F1)).slice(0, 3)).toEqual([F1, R3, F2]);
        expect(order.filter((id) => [C1, C2, COPILOT].includes(id))).toEqual([C1, C2, COPILOT]);
    });

    const behindB: Step = { move: C4, side: "after", beside: B };
    it.each<[string, Step[], string[]]>([
        ["another one leaves", [behindB, { move: A, side: "before", beside: PDF }], [B, C4]],
        ["another one comes between the first ones", [behindB, { move: R1, side: "after", beside: A }], [A, R1, B, C4]],
        ["another one comes right before it", [behindB, { move: R1, side: "before", beside: C4 }], [A, B, R1, C4]],
        [
            "another one comes before it and a second one",
            [
                { move: C4, side: "before", beside: B },
                { move: M1, side: "after", beside: C4 },
                { move: R1, side: "after", beside: A },
            ],
            [A, R1, C4, M1, B],
        ],
        [
            "another one comes behind it and a second one",
            [behindB, { move: M1, side: "after", beside: C4 }, { move: R1, side: "after", beside: M1 }],
            [A, B, C4, M1, R1],
        ],
    ])("keeps its place in a group somebody has made when %s", async (_, steps, expected) => {
        expect(await orderAfter(steps, B)).toEqual(expected);
    });
});
