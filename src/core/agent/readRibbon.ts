/** The buttons of a table the way an AI gets them. */
import { messageOf } from "../errors";
import type { DataverseClient } from "../ports";
import { groupChanges } from "../ribbon/changeGroups";
import type { KeptDraft } from "../ribbon/drafts";
import { shownIn, type AppBar, type BarControl } from "../ribbon/appBar";
import { checkRibbon, type Finding } from "../ribbon/check";
import { demandIn, type Demand } from "../ribbon/conditionEditing";
import type { Condition } from "../ribbon/conditions";
import { imageOf, textsOf, type ButtonText } from "../ribbon/editing";
import { hiddenPlaces } from "../ribbon/hiding";
import { sameBar, type BarLocation } from "../ribbon/location";
import { ownVersions } from "../ribbon/movingOriginals";
import { loadBar } from "../ribbon/modernCommands";
import { otherChanges, ownChains, ownMenusOf, type Action, type Chain } from "../ribbon/ownChains";
import { loadOwnRibbon, type OwnRibbon } from "../ribbon/ownRibbon";
import { carryOver, changesBetween, versionOf, type PartName } from "../ribbon/ribbonChanges";
import { loadSurroundings, type Surroundings } from "../ribbon/surroundings";
import { isWholeApp } from "../ribbon/wholeApp";
import type { Table } from "../solutions";
import { barWith, gapsIn, withHidden, type PublishedBar } from "./shownBar";

interface OwnButtonReport {
    id: string;
    /** In the language of the user, if the app tells it. */
    label: string;
    /** Everything it says in every language it has. A language that is missing here has no text in the app. */
    texts: { label: ButtonText[]; tooltipTitle: ButtonText[]; tooltip: ButtonText[] };
    /** The way the ribbon names it: "$webresource:name" or a name of Microsoft. */
    icon: string | null;
    /** An own version of a button of Microsoft or an installed solution. Their later changes do not arrive, and showAgain brings the original back. */
    isOwnVersion: boolean;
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
    /** What a click does, one after the other. Null when nobody here knows what. */
    click: Action[] | null;
}

interface BarButton {
    id: string;
    label: string;
    isOwn: boolean;
    /** Only for a modern command. `onlyInApp` names the only app that shows it. */
    modern?: { onlyInApp: string | null };
    /** Only for a menu. The app fills one of Microsoft without any by itself. */
    entries?: BarButton[];
}

export interface RibbonReport {
    /** Null for the bar at the very top of every app. */
    table: string | null;
    ownButtons: OwnButtonReport[];
    /**
     * Every button the app has for this bar, whether its conditions hold or not, with the modern commands somebody has made. Null when the app did
     * not tell; then `barProblem` says why.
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
    const { button, conditions, foreignCommand, unknownCommand, explained } = chain;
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
        isOwnVersion: ownVersions(ribbon)(button),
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
        click: unknownCommand ? null : chain.actions,
    };
}

function barReport({ groups }: AppBar, own: Set<string>): BarButton[] {
    const report = (control: BarControl): BarButton => ({
        id: control.id,
        label: control.label,
        isOwn: own.has(control.id),
        ...(control.modern && { modern: { onlyInApp: control.modern.app } }),
        ...(control.menu && { entries: shownIn(control).map(report) }),
    });
    return groups.flatMap(({ list }) => shownIn({ menu: [list] })).map(report);
}

/** A ribbon with the bar it makes. */
interface Shown extends Pick<PublishedBar, "location" | "bar" | "barProblem" | "published"> {
    table: Table;
    ribbon: OwnRibbon;
}

export function reportOf({ table, location, published, ribbon, bar, barProblem }: Shown, surroundings: Surroundings): RibbonReport {
    const chains = ownChains(ribbon, bar);
    const inThisBar = chains.filter(({ button }) => sameBar(button.location, location));
    return {
        table: isWholeApp(table.name) ? null : table.name,
        ownButtons: inThisBar.map((chain) => ownButtonReport(ribbon, chain, inThisBar, bar)),
        bar: bar && barReport(bar, new Set(inThisBar.map(({ button }) => button.id))),
        ...(barProblem !== null && { barProblem }),
        hidden: [...hiddenPlaces(ribbon)],
        otherChanges: otherChanges(ribbon, chains).flatMap(({ id, xml }) => (xml.name === "HideCustomAction" ? [] : [{ kind: xml.name, id }])),
        problems: checkRibbon(ribbon, surroundings, published),
    };
}

/** What an AI works with: the environment, and what the window keeps on the computer of the user. */
export interface AgentHost {
    client: DataverseClient;
    loadDraft: (table: string) => Promise<KeptDraft | null>;
}

/** The state of a ribbon a plan builds on. */
interface PlanState {
    shown: PublishedBar;
    /** The ribbon as the user has it: the published one with their draft. */
    ribbon: OwnRibbon;
    /** Null when nothing waits to be published. */
    draft: { savedAt: string } | { problem: string } | null;
}

/** The draft of the user, on top of what is published now, as the window has it. */
async function loadDraftOnto({ loadDraft }: AgentHost, published: OwnRibbon): Promise<Pick<PlanState, "ribbon" | "draft">> {
    const without = (problem: string) => ({ ribbon: published, draft: { problem } });
    let kept: KeptDraft | null;
    try {
        kept = await loadDraft(published.table);
    } catch (error) {
        return without(`The draft of the user cannot be read (${messageOf(error)}). Ask them to open the table in the window.`);
    }
    if (!kept) return { ribbon: published, draft: null };
    const ribbon = carryOver(kept.base, kept.draft, published);
    if (!ribbon)
        return without(
            "The user has a draft from an earlier state that does not fit what has been published since. Ask them to open the table in the window and to publish or discard it first.",
        );
    return changesBetween(published, ribbon).length ? { ribbon, draft: { savedAt: kept.savedAt } } : { ribbon: published, draft: null };
}

export async function loadState(host: AgentHost, table: Table, location: BarLocation): Promise<PlanState> {
    const loadOwn = async () => {
        const published = await loadOwnRibbon(host.client, table.name);
        return { published, ...(await loadDraftOnto(host, published)) };
    };
    const [{ published, ribbon, draft }, bar] = await Promise.all([
        loadOwn(),
        // Microsoft does not document this one, so the own buttons must come without it, too.
        loadBar(host.client, table, location).catch((error: unknown) => messageOf(error)),
    ]);
    const shown = { published, location, ...(typeof bar === "string" ? { bar: null, barProblem: bar } : { bar, barProblem: null }) };
    return { shown, ribbon, draft };
}

/** It changes with every change of the own ribbon, whichever bar that is in, and with every one of the draft. */
export const versionOfState = ({ shown: { published }, ribbon }: PlanState) => [published, ...(ribbon === published ? [] : [ribbon])].map(versionOf).join(".");

interface DraftReport {
    savedAt: string;
    /** `button` is the id of the button a part belongs to, or null when the part tells itself. */
    changes: Array<{ button: string | null; part: PartName; change: "added" | "changed" | "removed" }>;
}

export interface TableReport extends RibbonReport {
    version: string;
    /** What the user has changed and not published. Missing without a draft. */
    draft?: DraftReport | { problem: string };
}

/** @param isPublished The buttons as they are published, without the draft of the user. */
export async function readRibbon(host: AgentHost, table: Table, location: BarLocation, isPublished = false): Promise<TableReport> {
    const state = await loadState(host, table, location);
    const { shown, draft } = state;
    const { published } = shown;
    const ribbon = isPublished ? published : state.ribbon;
    const { bar, barProblem } = shown;
    const drawn = async () => {
        const base = await withHidden(host.client, table, shown);
        return { bar: barWith(base, ribbon), barProblem: gapsIn(base, ribbon) };
    };
    const [seen, surroundings] = await Promise.all([ribbon === published ? { bar, barProblem } : drawn(), loadSurroundings(host.client, ribbon)]);
    const changes = groupChanges(published, state.ribbon).flatMap(({ button, changes: ofButton }) =>
        ofButton.map(({ part, before, after }) => ({
            button: button?.id ?? null,
            part,
            change: !before ? ("added" as const) : after ? ("changed" as const) : ("removed" as const),
        })),
    );
    return {
        version: versionOfState(state),
        ...(draft && { draft: "problem" in draft ? draft : { ...draft, changes } }),
        ...reportOf({ table, location, published, ribbon, ...seen }, surroundings),
    };
}
