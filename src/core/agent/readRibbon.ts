/** The buttons of a table the way an AI gets them. */
import { messageOf } from "../errors";
import type { DataverseClient } from "../ports";
import { loadAppBar, shownIn, type AppBar, type BarControl } from "../ribbon/appBar";
import { checkRibbon, type Finding } from "../ribbon/check";
import { demandIn, type Demand } from "../ribbon/conditionEditing";
import type { Condition } from "../ribbon/conditions";
import { imageOf, textsOf, type ButtonText } from "../ribbon/editing";
import { hiddenPlaces, placesOfHides } from "../ribbon/hiding";
import { sameBar, type BarLocation } from "../ribbon/location";
import { otherChanges, ownChains, ownMenusOf, type Action, type Chain } from "../ribbon/ownChains";
import { loadOwnRibbon, type OwnRibbon } from "../ribbon/ownRibbon";
import { versionOf, type PartName } from "../ribbon/ribbonChanges";
import { loadSurroundings, type Surroundings } from "../ribbon/surroundings";
import type { Table } from "../solutions";

interface OwnButtonReport {
    id: string;
    /** In the language of the user, if the app tells it. */
    label: string;
    /** Everything it says in every language it has. A language that is missing here has no text in the app. */
    texts: { label: ButtonText[]; tooltipTitle: ButtonText[]; tooltip: ButtonText[] };
    /** The way the ribbon names it: "$webresource:name" or a name of Microsoft. */
    icon: string | null;
    /** A button of Microsoft or an installed solution that this ribbon only shows in another place. */
    isMoved: boolean;
    /** Null when its place does not tell the bar. */
    bar: BarLocation | null;
    isMenu: boolean;
    /** Whether the app has it in this bar. Null when the app did not tell its bar. */
    inApp: boolean | null;
    /** The id of the group or menu list it stands in. Null for one that takes the place of another button. */
    list: string | null;
    /** The ids of the menus around it, the outermost first. Without the button in the app only the own menus are known, and `list` has to tell. */
    inMenus: string[];
    /**
     * `isOwn` tells whether this ribbon defines it. Otherwise it belongs to Microsoft, an installed solution or the ribbon for all tables, or it is
     * missing, which `problems` tells. Null for a button that runs nothing.
     */
    command: { id: string; isOwn: boolean } | null;
    /**
     * All of them must hold for the button to appear. `sharedWith` holds the ids of other own buttons with the same one. `demand` is what a plan
     * can change, in the words of a plan; null for a condition it can only add or take away. Null when nobody here knows what the command asks for.
     */
    conditions: Array<Condition & { sharedWith: string[]; demand: Demand | null }> | null;
    /** What a click does, one after the other. Null when the command is not an own one: it does something, but nobody here knows what. */
    click: Action[] | null;
}

interface BarButton {
    id: string;
    label: string;
    isOwn: boolean;
    /** Only for a menu. The app fills one of Microsoft without any by itself. */
    entries?: BarButton[];
}

export interface RibbonReport {
    table: string;
    ownButtons: OwnButtonReport[];
    /**
     * Every classic button the app has for this bar, whether its conditions hold or not. Modern commands are missing. Null when the app did not tell;
     * then `barProblem` says why.
     */
    bar: BarButton[] | null;
    barProblem?: string;
    /** The ids of the buttons and groups of Microsoft and of installed solutions that this ribbon hides, in all bars. The ribbon for all tables may hide more. */
    hidden: string[];
    /** What this ribbon changes besides, in all bars, such as another icon for a button of Microsoft or an own version of one of its commands. */
    otherChanges: PartName[];
    problems: Finding[];
}

function ownButtonReport(ribbon: OwnRibbon, chain: Chain, chains: Chain[], bar: AppBar | null): OwnButtonReport {
    const { button, conditions, foreignCommand, explained } = chain;
    const menus = chain.control ? chain.menus : ownMenusOf(chain, chains).map((menu) => menu.button);
    return {
        id: button.id,
        label: button.label,
        texts: {
            label: textsOf(ribbon, button, "LabelText"),
            tooltipTitle: textsOf(ribbon, button, "ToolTipTitle"),
            tooltip: textsOf(ribbon, button, "ToolTipDescription"),
        },
        icon: imageOf(ribbon, button),
        isMoved: placesOfHides(ribbon).includes(button.id),
        bar: button.location,
        isMenu: button.menu !== null,
        inApp: bar && chain.control !== null,
        list: button.list,
        inMenus: menus.map(({ id }) => id),
        command: button.command === null ? null : { id: button.command, isOwn: !foreignCommand },
        conditions:
            foreignCommand && !explained && !conditions.length
                ? null
                : conditions.map(({ usedBy, ...condition }) => ({
                      ...condition,
                      sharedWith: usedBy.map(({ id }) => id),
                      demand: demandIn(ribbon, condition),
                  })),
        click: foreignCommand ? null : chain.actions,
    };
}

function barReport({ groups }: AppBar, own: Set<string>): BarButton[] {
    const report = (control: BarControl): BarButton => ({
        id: control.id,
        label: control.label,
        isOwn: own.has(control.id),
        ...(control.menu && { entries: shownIn(control).map(report) }),
    });
    return groups.flatMap(({ list }) => shownIn({ menu: [list] })).map(report);
}

/** A ribbon with the bar it makes. */
export interface Shown {
    table: Table;
    location: BarLocation;
    ribbon: OwnRibbon;
    bar: AppBar | null;
    /** Why there is no bar, or what is missing in it. */
    barProblem: string | null;
}

export async function loadShown(client: DataverseClient, table: Table, location: BarLocation): Promise<Shown> {
    const [ribbon, bar] = await Promise.all([
        loadOwnRibbon(client, table.name),
        // Microsoft does not document this one, so the own buttons must come without it, too.
        loadAppBar(client, table, location).catch((error: unknown) => messageOf(error)),
    ]);
    return { table, location, ribbon, ...(typeof bar === "string" ? { bar: null, barProblem: bar } : { bar, barProblem: null }) };
}

export function reportOf({ table, location, ribbon, bar, barProblem }: Shown, surroundings: Surroundings): RibbonReport {
    const chains = ownChains(ribbon, bar);
    const inThisBar = chains.filter(({ button }) => sameBar(button.location, location));
    return {
        table: table.name,
        ownButtons: inThisBar.map((chain) => ownButtonReport(ribbon, chain, inThisBar, bar)),
        bar: bar && barReport(bar, new Set(inThisBar.map(({ button }) => button.id))),
        ...(barProblem !== null && { barProblem }),
        hidden: [...hiddenPlaces(ribbon)],
        otherChanges: otherChanges(ribbon, chains).flatMap(({ id, xml }) => (xml.name === "HideCustomAction" ? [] : [{ kind: xml.name, id }])),
        problems: checkRibbon(ribbon, surroundings),
    };
}

/** @returns The version with it: it changes with every change of the own ribbon, whichever bar that is in. */
export async function readRibbon(client: DataverseClient, table: Table, location: BarLocation): Promise<RibbonReport & { version: string }> {
    const shown = await loadShown(client, table, location);
    return { version: versionOf(shown.ribbon), ...reportOf(shown, await loadSurroundings(client, shown.ribbon)) };
}
