/** What the workspace shows, worked out from the loaded ribbon, the situation and the user's assumptions. */
import type { Loadable } from "../app/ribbonStore";
import { everyControl, type AppBar } from "../core/ribbon/appBar";
import type { Finding } from "../core/ribbon/check";
import { conditionKey, type Condition } from "../core/ribbon/conditions";
import type { Chain } from "../core/ribbon/ownChains";
import { answerTo, visibilityOf, type Answer, type PreviewButton, type Situation, type Visibility } from "../core/ribbon/preview";
import type { Table } from "../core/solutions";

/** A button, or one condition of it. */
export interface Selection {
    button: string;
    condition?: string;
    /** What the user is choosing for the button. */
    choosing?: "condition" | "function";
    /** The user has just added the button. */
    isNew?: true;
}

/** Whether the command of a button is part of the open ribbon, so that its conditions can change. */
export const hasOwnCommand = ({ button, foreignCommand }: Chain) => button.command !== null && !foreignCommand;

/** Whether the user can choose what a click calls. A menu calls nothing, and a command that does several things is not simple. */
export const canCall = (chain: Chain) =>
    hasOwnCommand(chain) && !chain.button.menu && chain.actions.length < 2 && chain.actions.every(({ kind }) => kind === "javascript");

export interface ConditionState {
    condition: Condition;
    answer: Answer;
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
    conditions.map((condition) => ({
        condition,
        answer: answerTo(condition, table, situation, answeredNo),
        assumed: answerTo(condition, table, situation, NOTHING) === "assumed",
    }));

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
    return chains.map((chain) => {
        const own = visibilityOf({ command: chain.button.command, conditions: chain.conditions }, table, situation, answeredNo);
        const menu = own.visible && closedMenu(chain, assumptions);
        const visibility: Visibility = menu ? { visible: false, reason: { kind: "menu", label: menu.label } } : own;
        return { chain, conditions: conditionStates(chain.conditions, assumptions), visibility, status: statusOf(chain, visibility, inApp) };
    });
}

/** Where a button stands among the ones the user sees, whether it is to be seen itself or not. Null when the bar does not have it. */
export function placeIn(bar: PreviewButton[], id: string) {
    const index = bar.findIndex(({ control }) => control.id === id);
    if (index < 0) return null;
    const seen = (buttons: PreviewButton[]) => buttons.flatMap(({ control, visibility }) => (visibility.visible ? [control] : []));
    const before = seen(bar.slice(0, index));
    return { position: before.length + 1, before: before.at(-1), after: seen(bar.slice(index + 1))[0] };
}

const RULE_ELEMENTS = { display: "DisplayRule", enable: "EnableRule" };

/** What is wrong with the parts a button is made of: its action, its command and its rules. */
export function findingsOf({ button, conditions }: Chain, findings: Finding[]): Finding[] {
    const parts = [
        { kind: "CustomAction", id: button.action },
        { kind: "CommandDefinition", id: button.command },
        ...conditions.map(({ type, id }) => ({ kind: RULE_ELEMENTS[type], id })),
    ];
    return findings.filter(({ part }) => parts.some(({ kind, id }) => part.kind === kind && part.id === id));
}

/** The menu that hides a button, if there is one. */
const closedMenu = ({ menus }: Chain, { table, situation, answeredNo }: Assumptions) =>
    menus.find((menu) => !visibilityOf(menu, table, situation, answeredNo).visible);

/** The same assumptions with one answer changed. */
export function withAnswer(answeredNo: ReadonlySet<string>, condition: Condition, met: boolean): ReadonlySet<string> {
    const next = new Set(answeredNo);
    if (met) next.delete(conditionKey(condition));
    else next.add(conditionKey(condition));
    return next;
}
