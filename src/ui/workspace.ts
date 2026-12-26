/** What the workspace shows, worked out from the loaded ribbon, the situation and the user's assumptions. */
import type { Loadable, RibbonState } from "../app/ribbonStore";
import { entriesIn, everyControl, everyPlace, type AppBar, type BarControl } from "../core/ribbon/appBar";
import type { Finding } from "../core/ribbon/check";
import { conditionKey, type Check, type Condition } from "../core/ribbon/conditions";
import type { BarLocation } from "../core/ribbon/location";
import { ownMenusOf, type Chain } from "../core/ribbon/ownChains";
import { answerTo, visibilityOf, type Answer, type Previewed, type Situation, type Visibility } from "../core/ribbon/preview";
import { nextGroup } from "../core/ribbon/placing";
import type { RecordValues } from "../core/records";
import { isNowhere, type Screen } from "../core/screens";
import type { Table } from "../core/solutions";

/** A button, or one condition of it. */
export interface Selection {
    button: string;
    condition?: string;
    /** What the condition was when the user came to it. A change may give it another id or type, and it is still the same to them. */
    openedAs?: string;
    /** What the user is choosing for the button, or that they want to try it. */
    choosing?: "condition" | "action" | "icon" | "trial";
    /** The user has just added the button. */
    isNew?: true;
    /** The arrow the user has just moved a button of Microsoft with, which has made it an own one. */
    movedTo?: "before" | "after";
}

/** Whether it is known what the command of a button says, so that its conditions can change. One of Microsoft becomes an own one for that. */
export const canChangeCommand = ({ button, unknownCommand }: Chain) => button.command !== null && !unknownCommand;

/** A formula decides alone, so nothing can stand beside it. */
export const canHaveConditions = (chain: Chain) =>
    canChangeCommand(chain) && !chain.conditions.some(({ checks }) => checks.some(({ kind }) => kind === "formula"));

/** Whether the user can choose what a click does. A click on a menu only opens it. */
export const canAct = (chain: Chain) => canChangeCommand(chain) && !chain.button.menu;

/** The columns whose values some checks ask for. */
export function columnsIn(checks: Check[]): string[] {
    const all = checks.flatMap((check) => (check.kind === "value" ? [check.column] : check.kind === "anyOf" ? check.groups.flatMap(columnsIn) : []));
    return [...new Set(all)];
}

/** The forms or views the user may have open there. Nobody has seen yet what the app takes from the rows of a subgrid, and the very top knows no values. */
export const screensAt = ({ screens }: Pick<RibbonState, "screens">, location: BarLocation): Screen[] | undefined =>
    screens.status === "ready" && location !== "subgrid" && location !== "top" ? screens.value[location] : undefined;

export interface ConditionState {
    condition: Condition;
    answer: Answer;
    /** The columns it asks for that are on no form or view, so that the app never knows their values. */
    nowhere: string[];
    /** What the picked record holds in the others. */
    values: RecordValues;
    /** The tool cannot know the answer, so the user may change it. */
    assumed: boolean;
}

export interface ChainState {
    chain: Chain;
    conditions: ConditionState[];
    visibility: Visibility;
    /** "missing": saved in Dataverse, but the app does not have the button. "unknown": it depends on something the tool does not know, or not before the bar is there. */
    status: "visible" | "hidden" | "missing" | "unknown";
}

export interface Assumptions {
    table: Table;
    situation: Situation;
    answeredNo: ReadonlySet<string>;
}

const NOTHING: ReadonlySet<string> = new Set();

export const conditionStates = (conditions: Condition[], { table, situation, answeredNo }: Assumptions): ConditionState[] =>
    conditions.map((condition) => {
        const columns = columnsIn(condition.checks);
        const nowhere = columns.filter((column) => isNowhere(column, situation.screens ?? []));
        const found = [...(situation.values ?? [])].filter(([column]) => columns.includes(column) && !nowhere.includes(column));
        return {
            condition,
            answer: answerTo(condition, table, situation, answeredNo),
            nowhere,
            values: new Map(found),
            assumed: answerTo(condition, table, situation, NOTHING) === "assumed",
        };
    });

function statusOf(chain: Chain, visibility: Visibility, bar: { outdated?: true; ids: ReadonlySet<string> } | null): ChainState["status"] {
    // An earlier bar cannot tell that a button is missing: it may just have arrived.
    if (bar && !bar.ids.has(chain.button.id)) return bar.outdated ? "unknown" : "missing";
    // One condition or menu that is certainly in the way settles it, whatever the unexplained ones ask for.
    if (!visibility.visible && visibility.reason.kind !== "ignoresSelection") return "hidden";
    if (!chain.explained) return "unknown";
    return visibility.visible ? "visible" : "hidden";
}

export function chainStates(chains: Chain[], bar: Loadable<AppBar>, assumptions: Assumptions): ChainState[] {
    const inApp = bar.status === "ready" ? { outdated: bar.outdated, ids: new Set(everyControl(bar.value).map((control) => control.id)) } : null;
    const { table, situation, answeredNo } = assumptions;
    /** Without the bar, a menu has the entries the ribbon knows of. */
    const previewed = ({ button, conditions, control }: Chain): Previewed => {
        const entriesOf = (list: string) => chains.filter((each) => each.button.list === list).map((each) => ({ ...each.button, ...previewed(each) }));
        const menu = control ? control.menu : (button.menu?.map((id) => ({ id, controls: entriesOf(id) })) ?? null);
        return { command: button.command, conditions, menu };
    };
    return chains.map((chain) => {
        const own = visibilityOf(previewed(chain), table, situation, answeredNo);
        const menus = chain.control ? chain.menus : ownMenusOf(chain, chains).map((each) => ({ ...previewed(each), label: each.button.label }));
        const menu = own.visible && menus.find((each) => !visibilityOf(each, table, situation, answeredNo).visible);
        const visibility: Visibility = menu ? { visible: false, reason: { kind: "menu", label: menu.label } } : own;
        return { chain, conditions: conditionStates(chain.conditions, assumptions), visibility, status: statusOf(chain, visibility, inApp) };
    });
}

/** The app of the menus around a button. An entry shows nowhere else. */
const appOfMenus = ({ menus }: Chain): string | null => menus.find(({ modern }) => modern?.app)?.modern?.app ?? null;
/** The name of the only app that shows a button. */
export const onlyAppOf = (chain: Chain): string | null => chain.button.modern?.app ?? appOfMenus(chain);

/** The menu a selected button is or stands in, with the menus around it. The outermost comes first. */
export function openMenus(bar: AppBar, id: string | undefined): BarControl[] {
    const place = everyPlace(bar).find(({ control }) => control.id === id);
    return place ? [...place.menus, ...(place.control.menu ? [place.control] : [])] : [];
}

/** A line of the board. */
export type BoardRow = {
    /** Says for every menu around it, the outermost first, whether more of its entries follow below. */
    rails: boolean[];
} &
    /** `root` is the button of the bar it stands under. Null in a menu that is not an own one. */
    (
        | { kind: "chain"; chain: ChainState; entries: number; root: string | null }
        /** A menu that is not an own one. `isOpen`: the entries of the app follow. */
        | { kind: "menu"; menu: BarControl; isOpen: boolean }
        | { kind: "appEntries"; menu: BarControl; entries: BarControl[] }
        /** The place for the next entry. A menu the app does not have, or will not have any more, takes no button in: nobody would see it any more. */
        | ({ kind: "add"; isEmpty: boolean; root: string | null } & AddingTo)
    );
/** The menu a new entry goes into. */
interface AddingTo {
    label: string;
    list: string;
    isModern: boolean;
    /** The only app that shows it. */
    app: string | null;
    takesIn: boolean;
}

/** Whether the menu can take a button in. */
export const canStandIn = ({ modern }: Pick<BarControl, "modern">, { isModern, app }: AddingTo): boolean =>
    Boolean(modern) === isModern && (!app || !modern?.app || modern.app === app);

/**
 * The chains as the board shows them: every menu is followed by its entries, and after these comes the place for a new one.
 * @param open The menu of the app the user is working with, if any. The board shows it even without own entries.
 */
export function boardRows(chains: ChainState[], canEdit: boolean, open: BarControl | null = null): BoardRow[] {
    const chainsIn = (lists: string[]) => chains.filter(({ chain: { button } }) => button.list !== null && lists.includes(button.list));

    function withEntries(chain: ChainState, rails: boolean[], root: string | null): BoardRow[] {
        const { menu, label, modern } = chain.chain.button;
        const entries = chainsIn(menu ?? []);
        const list = menu?.at(-1);
        const to = list === undefined ? null : { label, list, isModern: Boolean(modern), app: modern?.app ?? null, takesIn: chain.status !== "missing" };
        return [{ kind: "chain", chain, entries: entries.length, root, rails }, ...below(entries, to, rails, root)];
    }
    function below(entries: ChainState[], to: AddingTo | null, rails: boolean[], root: string | null): BoardRow[] {
        const add: BoardRow[] = canEdit && to ? [{ kind: "add", ...to, isEmpty: !entries.length, root, rails: [...rails, false] }] : [];
        const goesOn = (index: number) => add.length > 0 || index < entries.length - 1;
        return [...entries.flatMap((entry, index) => withEntries(entry, [...rails, goesOn(index)], root)), ...add];
    }

    const isInOwnMenu = ({ chain: { button } }: ChainState) => chains.some(({ chain }) => button.list !== null && chain.button.menu?.includes(button.list));
    const outside = chains.filter((chain) => !isInOwnMenu(chain));
    const ownIds = new Set(chains.map(({ chain }) => chain.button.id));

    function menuOfApp(menu: BarControl, own: ChainState[]): BoardRow[] {
        const isOpen = menu.id === open?.id;
        const entries = isOpen ? entriesIn(menu).filter(({ id }) => !ownIds.has(id)) : [];
        const list = menu.menu?.at(-1)?.id;
        const to =
            list === undefined
                ? null
                : { label: menu.label, list, isModern: menu.modern !== undefined, app: menu.modern?.app ?? null, takesIn: !menu.isHidden };
        const rest = below(own, to, [], null);
        const ofApp: BoardRow[] = entries.length ? [{ kind: "appEntries", menu, entries, rails: [rest.length > 0] }] : [];
        return [{ kind: "menu", menu, isOpen, rails: [] }, ...ofApp, ...rest];
    }
    const withOwn = outside.flatMap((chain, index) => {
        const menu = chain.chain.menus.at(-1);
        if (!menu) return withEntries(chain, [], chain.chain.button.id);
        const isIn = (each: ChainState) => each.chain.menus.at(-1)?.id === menu.id;
        if (outside.findIndex(isIn) !== index) return [];
        return menuOfApp(menu, outside.filter(isIn));
    });
    const isShown = withOwn.some((row) => row.kind === "menu" && row.isOpen);
    return open && !isShown ? [...menuOfApp(open, []), ...withOwn] : withOwn;
}

export type ButtonPlace = NonNullable<ReturnType<typeof placeIn>>;

/**
 * Where a button stands: in the bar among the ones the user sees, in a menu among all entries, because the board shows them all.
 * Null when the bar does not have it.
 */
export function placeIn(bar: AppBar, id: string, { table, situation, answeredNo }: Assumptions) {
    const place = everyPlace(bar).find(({ control }) => control.id === id);
    if (!place) return null;
    const [outermost] = place.menus;
    const menu = place.menus.at(-1);
    const all = menu ? entriesIn(menu) : bar.groups.flatMap((group) => group.list.controls);
    const isSeen = (control: BarControl) => (menu ? !control.isHidden : visibilityOf(control, table, situation, answeredNo).visible);
    const index = all.indexOf(place.control);
    const before = all.slice(0, index).filter(isSeen);
    /** A neighbour the button can go past. At both ends of the bar there may be groups that only take modern commands, or none. */
    const passable = (control: BarControl | undefined, isBefore: boolean) => {
        const list = bar.groups.find((group) => control && group.list.controls.includes(control))?.list.id;
        return list === undefined || nextGroup(bar, list, isBefore, place.control) ? control : undefined;
    };
    return {
        position: before.length + 1,
        before: before.at(-1),
        toBefore: passable(before.at(-1), true),
        toAfter: passable(all.slice(index + 1).find(isSeen), false),
        /** For an entry: how many there are, and the button of the bar that opens the menu. */
        inMenu: outermost ? { count: all.filter(isSeen).length, opener: outermost } : null,
    };
}

const RULE_ELEMENTS = { display: "DisplayRule", enable: "EnableRule" };

/** What is wrong with a condition. */
export const findingsOn = ({ type, id }: Condition, findings: Finding[]) => findings.filter(({ part }) => part.kind === RULE_ELEMENTS[type] && part.id === id);

/** What is wrong with the parts a button is made of: its action, its command and its rules. */
export function findingsOf({ button, conditions }: Chain, findings: Finding[]): Finding[] {
    const parts = [
        { kind: "CustomAction", id: button.action },
        { kind: "CommandDefinition", id: button.command },
        ...conditions.map(({ type, id }) => ({ kind: RULE_ELEMENTS[type], id })),
    ];
    return findings.filter(({ part }) => parts.some(({ kind, id }) => part.kind === kind && part.id === id));
}

/** The same assumptions with one answer changed. */
export function withAnswer(answeredNo: ReadonlySet<string>, condition: Condition, met: boolean): ReadonlySet<string> {
    const next = new Set(answeredNo);
    if (met) next.delete(conditionKey(condition));
    else next.add(conditionKey(condition));
    return next;
}
