/**
 * Modern commands in the bar the window shows. Where they stand beside the buttons of the ribbon is compared with the real app in
 * `preview.test.ts`.
 */
import { describe, expect, it } from "vitest";
import { createFakeDataverseClient, demoWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { everyControl } from "../../src/core/ribbon/appBar";
import { loadBar } from "../../src/core/ribbon/modernCommands";
import { offersFor } from "../../src/core/ribbon/offers";
import { ownChains } from "../../src/core/ribbon/ownChains";
import { asInApp } from "../support/bars";
import { buttonOf, openLab } from "../support/openLab";
import { LAB, PROVEN } from "../support/publishing";

const idOf = (key: string, location = 0) => `cmdkit_mod.${key}!cmdkit_lab!${location}`;

type Row = Record<string, unknown>;

/** The modern buttons of a bar of the lab table whose rows somebody has changed before. */
async function modernIn(location: "form" | "view", change: (rowOf: (key: string) => Row) => void = () => {}) {
    const world = demoWorld();
    change((key) => world.tables.appactions!.find(({ name }) => name === `cmdkit.mod.${key}`)!);
    const controls = everyControl(await loadBar(createFakeDataverseClient(world), LAB, location)).filter(({ modern }) => modern);
    return (key: string) => controls.find(({ id }) => id.startsWith(`cmdkit_mod.${key}!`));
}

describe("a modern command", () => {
    it("has the entries of its menu, group by group", async () => {
        const find = await modernIn("form");
        expect(find("D1")!.menu!.map(({ controls }) => controls.map(({ label }) => label))).toEqual([["Modern K1", "Modern K2"]]);
        expect(find("M1")!.menu).toBeNull();
    });

    it("tells the only app that shows it", async () => {
        expect((await modernIn("view"))("A1")!.modern).toEqual({ app: "Power Platform Environment Settings" });
        expect((await modernIn("form"))("M1")!.modern).toEqual({ app: null });
    });

    it("tells that a formula decides whether it appears", async () => {
        const find = await modernIn("form", (rowOf) => void (rowOf("M1").visibilitytype = 1));
        expect(find("M1")!.conditions.flatMap(({ checks }) => checks)).toMatchObject([{ kind: "formula" }]);
    });

    it("is left out where it is hidden, inactive or made for another table", async () => {
        const find = await modernIn("form", (rowOf) => {
            rowOf("M1").hidden = true;
            rowOf("M2").statecode = 1;
            rowOf("X1").contextvalue = "account";
            rowOf("K1").hidden = true;
        });
        expect([find("M1"), find("M2"), find("X1"), find("K1")]).toEqual([undefined, undefined, undefined, undefined]);
        expect(find("D1")!.menu!.flatMap(({ controls }) => controls.map(({ label }) => label))).toEqual(["Modern K2"]);
    });
});

describe("a button of the ribbon", () => {
    it.each([
        { side: "before", key: "M2", distance: -1 },
        // Its two entries come first.
        { side: "after", key: "D1", distance: 3 },
    ] as const)("can stand right $side a modern one", async ({ side, key, distance }) => {
        const { state, shown, own, draft, run, world } = await openLab();
        state().moveButton(buttonOf("R3"), { beside: idOf(key), side });
        const ids = everyControl(shown()).map(({ id }) => id);
        expect(ids.indexOf(buttonOf("R3").id) - ids.indexOf(idOf(key))).toBe(distance);
        const preview = shown();
        expect(await run(own(), draft())).toEqual(PROVEN);
        expect(asInApp(await loadBar(createFakeDataverseClient(world), LAB, "form"))).toEqual(asInApp(preview));
    });

    it("stays where it is when only modern ones can stand at the new place", async () => {
        const { state, shown, changes } = await openLab();
        const menu = everyControl(shown()).find(({ id }) => id === idOf("D1"))!.menu![0]!.id;
        state().moveButton(buttonOf("R1"), { beside: idOf("X1"), side: "after" });
        state().moveButton(buttonOf("R1"), { beside: idOf("K1"), side: "after" });
        state().moveButton(buttonOf("R1"), { into: menu });
        expect(changes()).toEqual([]);
    });

    it("is offered no rule only modern ones know", async () => {
        const { shown, draft } = await openLab();
        const chains = ownChains(draft(), shown());
        const { own, microsofts } = offersFor(chains[0]!, chains, draft(), shown());
        const ofModern = everyControl(shown()).flatMap(({ modern, conditions }) => (modern ? conditions.map(({ id }) => id) : []));
        expect(ofModern).toContain("cmdkit_mod.New!0!cmdkit_lab");
        expect([...own, ...microsofts].filter(({ condition }) => ofModern.includes(condition.id))).toEqual([]);
    });
});
