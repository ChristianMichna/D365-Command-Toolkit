/** The buttons of a table the way an AI gets them. */
import { messageOf } from "../errors";
import type { DataverseClient } from "../ports";
import { entriesIn, loadAppBar, type AppBar, type BarControl } from "../ribbon/appBar";
import { checkRibbon, type Finding } from "../ribbon/check";
import type { Condition } from "../ribbon/conditions";
import { imageOf, textIn, textsOf } from "../ribbon/editing";
import { hiddenPlaces } from "../ribbon/hiding";
import { sameBar, type BarLocation } from "../ribbon/location";
import { ownChains, type Action, type Chain } from "../ribbon/ownChains";
import { loadOwnRibbon, type OwnRibbon } from "../ribbon/ownRibbon";
import { versionOf } from "../ribbon/ribbonChanges";
import { loadSurroundings } from "../ribbon/surroundings";
import type { Table } from "../solutions";

interface OwnButtonReport {
    id: string;
    label: string;
    tooltip: { title: string; text: string };
    /** The way the ribbon names it: "$webresource:name" or a name of Microsoft. */
    icon: string | null;
    /** Null when its place does not tell the bar. */
    bar: BarLocation | null;
    isMenu: boolean;
    /** The ids of the menus around it, the outermost first. */
    inMenus: string[];
    /** All of them must hold for the button to appear. `sharedWith` holds the ids of other own buttons with the same one. */
    conditions: Array<Condition & { sharedWith: string[] }>;
    /** What a click does, one after the other. */
    click: Action[];
}

interface BarButton {
    id: string;
    label: string;
    isOwn: boolean;
    /** Only for a menu. */
    entries?: BarButton[];
}

export interface RibbonReport {
    table: string;
    /** Changes with every change of the own ribbon, whichever bar it is in. */
    version: string;
    ownButtons: OwnButtonReport[];
    /** Every button the app offers in this bar, or null when it did not tell. Then `barProblem` says why. */
    bar: BarButton[] | null;
    barProblem?: string;
    /** The ids of the buttons of Microsoft and of installed solutions that the own ribbon hides, in all bars. */
    hidden: string[];
    problems: Finding[];
}

function ownButtonReport(ribbon: OwnRibbon, { button, conditions, actions, menus }: Chain, language: string | null): OwnButtonReport {
    const text = (attribute: Parameters<typeof textsOf>[2]) => textIn(textsOf(ribbon, button, attribute), language);
    return {
        id: button.id,
        label: button.label,
        tooltip: { title: text("ToolTipTitle"), text: text("ToolTipDescription") },
        icon: imageOf(ribbon, button),
        bar: button.location,
        isMenu: button.menu !== null,
        inMenus: menus.map(({ id }) => id),
        conditions: conditions.map(({ usedBy, ...condition }) => ({ ...condition, sharedWith: usedBy.map(({ id }) => id) })),
        click: actions,
    };
}

function barReport({ groups }: AppBar, own: Set<string>): BarButton[] {
    const report = (control: BarControl): BarButton => ({
        id: control.id,
        label: control.label,
        isOwn: own.has(control.id),
        ...(control.menu && { entries: entriesIn(control).map(report) }),
    });
    return groups.flatMap(({ list }) => list.controls).map(report);
}

export async function readRibbon(client: DataverseClient, table: Table, location: BarLocation): Promise<RibbonReport> {
    const [ribbon, bar] = await Promise.all([
        loadOwnRibbon(client, table.name),
        // Microsoft does not document this one, so the own buttons must come without it, too.
        loadAppBar(client, table, location).catch((error: unknown) => messageOf(error)),
    ]);
    const appBar = typeof bar === "string" ? null : bar;
    const chains = ownChains(ribbon, appBar).filter(({ button }) => sameBar(button.location, location));
    return {
        table: table.name,
        version: versionOf(ribbon),
        ownButtons: chains.map((chain) => ownButtonReport(ribbon, chain, appBar?.language ?? null)),
        bar: appBar && barReport(appBar, new Set(chains.map(({ button }) => button.id))),
        ...(typeof bar === "string" && { barProblem: bar }),
        hidden: [...hiddenPlaces(ribbon)],
        problems: checkRibbon(ribbon, await loadSurroundings(client, ribbon)),
    };
}
