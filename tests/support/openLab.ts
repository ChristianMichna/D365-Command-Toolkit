/** The lab table as the window has it: opened from the in-memory environment, with a draft the user can change. */
import { createFakeDataverseClient, type FakeWorld } from "../../src/adapters/fake/fakeDataverseClient";
import { createRibbonStore } from "../../src/app/ribbonStore";
import { draftBar } from "../../src/core/ribbon/draftBar";
import type { BarLocation } from "../../src/core/ribbon/location";
import type { OwnRibbon } from "../../src/core/ribbon/ownRibbon";
import { changesBetween } from "../../src/core/ribbon/ribbonChanges";
import { writeXml } from "../../src/core/xml/xml";
import { createGatedClient } from "./gatedClient";
import { LAB, publish } from "./publishing";

export const buttonOf = (key: string) => ({ id: `cmdkit.lab.${key}.Button`, action: `cmdkit.lab.${key}.CustomAction` });

/**
 * The window with an open bar of the lab table, whose ribbon somebody has prepared before.
 * @param meddle Changes the environment besides.
 */
export async function openLab(
    prepare: (ribbon: OwnRibbon) => OwnRibbon = (ribbon) => ribbon,
    location: BarLocation = "form",
    meddle: (world: FakeWorld) => void = () => {},
) {
    const { world, run, result } = await publish(prepare, { meddle });
    if (result.kind !== "written") throw new Error(JSON.stringify(result));
    const gated = createGatedClient(createFakeDataverseClient(world));
    const { getState: state } = createRibbonStore({ client: gated.client });
    await state().loadSolutions();
    const { solutions } = state();
    const lab = solutions.status === "ready" && solutions.value.find(({ name }) => name === LAB.name);
    if (lab) await state().selectSolution(lab);
    await state().openTable(LAB, location);
    const own = () => {
        const { own: stored } = state();
        if (stored.status !== "ready") throw new Error("The own ribbon did not load.");
        return stored.value;
    };
    const draft = () => state().edits?.draft ?? own();
    const changes = () => changesBetween(own(), draft()).map(({ part }) => part);
    const xmlOf = (id: string) => draft().parts.flatMap((part) => (part.id === id ? [writeXml(part.xml)] : []))[0];
    const shown = () => {
        const { bar, originals, location: opened } = state();
        if (bar.status !== "ready") throw new Error("The bar did not load.");
        return draftBar(bar.value, own(), draft(), originals[opened]);
    };
    const orderIn = (group: string) =>
        shown()
            .groups.find(({ id }) => id.endsWith(`.${group}`))!
            .list.controls.filter(({ isHidden, modern }) => !isHidden && !modern)
            .map(({ id }) => id.replace(/^Mscrm\.\w+\.cmdkit_lab\.|^cmdkit\.lab\.|\.Button$/g, ""));
    return { ...gated, world, run, state, own, draft, changes, xmlOf, shown, orderIn };
}
