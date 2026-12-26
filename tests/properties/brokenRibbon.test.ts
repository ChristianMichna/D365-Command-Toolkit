/** Dataverse stores a ribbon whose menus share a list, stand in themselves or have no ids. The window must still show all of it, and lose nothing. */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient } from "../../src/adapters/fake/fakeDataverseClient";
import { draftBar } from "../../src/core/ribbon/draftBar";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { CONTROLS, ownButtons } from "../../src/core/ribbon/ownButtons";
import { ownChains } from "../../src/core/ribbon/ownChains";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { deleteButton, moveButton } from "../../src/core/ribbon/placing";
import { withDescendants } from "../../src/core/xml/xml";
import { boardRows, chainStates } from "../../src/ui/workspace";
import { withParts } from "../support/drafts";
import { LAB, publish } from "../support/publishing";

const BAR = "Mscrm.Form.cmdkit_lab.MainTab.Save.Controls";
const OLD_TAB = "Mscrm.BasicHomeTab.Tools.Controls";
/** Few of them, so that menus share them and stand in each other. One belongs to Microsoft, and one is missing. */
const LISTS = ["own.L1", "own.L2", BAR, null];

/** A button, or a menu with its entries. */
type Control = { list?: string | null; second?: string; entries?: Control[] };
const { control } = fc.letrec<{ control: Control }>((tie) => ({
    control: fc.oneof(
        { maxDepth: 2 },
        fc.constant({}),
        fc.record({
            list: fc.constantFrom(...LISTS),
            second: fc.option(fc.constantFrom("own.L1", "own.L2"), { nil: undefined }),
            entries: fc.array(tie("control"), { maxLength: 2 }),
        }),
    ),
}));
const action = fc.record({ place: fc.constantFrom(BAR, OLD_TAB, "own.L1", "own.L2"), sequence: fc.integer({ min: 1, max: 4 }), control });
const pick = fc.nat({ max: 1000 });
const edit = fc.record({ kind: fc.constantFrom("into" as const, "beside" as const, "delete" as const), button: pick, target: pick });

function xmlOf(actions: Array<{ place: string; sequence: number; control: Control }>): string[] {
    let count = 0;
    const write = ({ list, second, entries = [] }: Control): string => {
        const id = `own.${++count}`;
        const attributes = `Id="${id}" Command="cmdkit.lab.R1.Command" LabelText="${id}" Sequence="${count}"`;
        if (list === undefined) return `<Button ${attributes} />`;
        const controls = `<Controls${list === null ? "" : ` Id="${list}"`}>${entries.map(write).join("")}</Controls>`;
        const section = second === undefined ? "" : `<MenuSection Id="${id}.Section2"><Controls Id="${second}" /></MenuSection>`;
        return `<FlyoutAnchor ${attributes}><Menu Id="${id}.Menu"><MenuSection Id="${id}.Section">${controls}</MenuSection>${section}</Menu></FlyoutAnchor>`;
    };
    return actions.map(
        ({ place, sequence, control }, index) =>
            `<CustomAction Id="own.Action${index}" Location="${place}._children" Sequence="${sequence}"><CommandUIDefinition>${write(control)}</CommandUIDefinition></CustomAction>`,
    );
}

const controlsOf = ({ parts }: OwnRibbon) =>
    parts
        .filter(({ xml }) => xml.name === "CustomAction")
        .flatMap(({ xml }) => withDescendants(xml))
        .flatMap(({ name, attributes }) => (CONTROLS.has(name) ? [attributes.Id!] : []))
        .sort();

describe("a broken ribbon", () => {
    it("keeps what stands in the other menu when one of two with the same list is deleted", async () => {
        const { stored } = await publish((ribbon) => ribbon);
        const action = (id: string, place: string, control: string) =>
            `<CustomAction Id="${id}.Action" Location="${place}._children" Sequence="100"><CommandUIDefinition>${control}</CommandUIDefinition></CustomAction>`;
        const menu = (id: string, sequence: number, list: string, entry = "") =>
            `<FlyoutAnchor Id="${id}" Sequence="${sequence}"><Menu Id="${id}.Menu"><MenuSection Id="${id}.Section"><Controls Id="${list}">${entry}</Controls></MenuSection></Menu></FlyoutAnchor>`;
        const base = withParts(
            await stored(),
            action("own.Y", "own.Outer", menu("own.Y", 50, "own.L")),
            action("own.P", BAR, menu("own.P", 10, "own.Outer", menu("own.X", 20, "own.L"))),
            action("own.E", "own.L", '<Button Id="own.E" Sequence="10" />'),
        );
        const left = controlsOf(deleteButton(base, { id: "own.X", action: "own.P.Action" }, new Set()));
        expect(controlsOf(base).filter((id) => !left.includes(id))).toEqual(["own.X"]);
    });

    it("is shown with every button once, and no edit loses or doubles one", async () => {
        const { stored, world } = await publish((ribbon) => ribbon);
        const intact = await stored();
        const app = await loadBar(createFakeDataverseClient(world), LAB, "form");
        const assumptions = { table: LAB, situation: { location: "form", record: "existing" } as const, answeredNo: new Set<string>() };

        function shown(base: OwnRibbon, draft: OwnRibbon, isLoading: boolean): string[] {
            const bar = isLoading ? null : draftBar(app, base, draft);
            const chains = ownChains(draft, bar);
            const inForm = chains.filter(({ button }) => button.location === "form");
            const states = chainStates(inForm, bar ? { status: "ready", value: bar } : { status: "loading" }, assumptions);
            const onBoard = boardRows(states, true).flatMap((row) => (row.kind === "chain" ? [row.chain.chain.button.id] : []));
            const elsewhere = chains.flatMap(({ button }) => (button.location === "form" ? [] : [button.id]));
            return [...onBoard, ...elsewhere].sort();
        }

        fc.assert(
            fc.property(fc.array(action, { minLength: 1, maxLength: 4 }), edit, fc.boolean(), (actions, { kind, button, target }, isLoading) => {
                const base = withParts(intact, ...xmlOf(actions));
                expect(shown(base, base, isLoading)).toEqual(controlsOf(base));

                const buttons = ownButtons(base);
                const any = buttons[button % buttons.length]!;
                const lists = buttons.flatMap(({ menu }) => menu ?? []);
                const beside = { beside: buttons[target % buttons.length]!.id, side: "after" } as const;
                const place = kind === "into" && lists.length ? { into: lists[target % lists.length]! } : beside;
                const bar = isLoading ? null : draftBar(app, base, base);
                const draft = kind === "delete" ? deleteButton(base, any, new Set()) : moveButton(base, bar, any, place, new Set());
                expect(shown(base, draft, isLoading)).toEqual(controlsOf(draft));
                const left = new Set(controlsOf(draft));
                const gone = controlsOf(base).filter((id) => !left.has(id));
                if (kind !== "delete") expect(gone).toEqual([]);
                else expect(gone).toContain(any.id);
                // Only what stands in the menus of the button goes with it.
                const inside = new Set([any.id]);
                for (let size = 0; size !== inside.size;) {
                    size = inside.size;
                    for (const { id, list } of buttons)
                        if (buttons.some((menu) => list !== null && inside.has(menu.id) && menu.menu?.includes(list))) inside.add(id);
                    for (const element of base.parts.flatMap(({ xml }) => withDescendants(xml)))
                        if (inside.has(element.attributes.Id ?? "")) for (const { attributes } of withDescendants(element)) inside.add(attributes.Id ?? "");
                }
                expect(gone.filter((id) => !inside.has(id))).toEqual([]);
            }),
            { numRuns: 500 },
        );
    }, 30_000);
});
