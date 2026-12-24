/** What the workspace shows, worked out from the loaded ribbon, the situation and the user's assumptions. */
import { everyControl, type AppBar } from "../core/ribbon/appBar";
import { conditionKey, type Condition } from "../core/ribbon/conditions";
import type { Chain } from "../core/ribbon/ownChains";
import { answerTo, visibilityOf, type Answer, type Situation, type Visibility } from "../core/ribbon/preview";
import type { Table } from "../core/solutions";

/** A button, or one condition of it. */
export interface Selection {
    button: string;
    condition?: string;
}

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
    /** "missing": saved in Dataverse, but the app does not have the button. */
    status: "visible" | "hidden" | "missing" | "loading";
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

export function chainStates(chains: Chain[], bar: AppBar | null, assumptions: Assumptions): ChainState[] {
    const inApp = bar && new Set(everyControl(bar).map((control) => control.id));
    const { table, situation, answeredNo } = assumptions;
    return chains.map((chain) => {
        const visibility = visibilityOf({ command: chain.button.command, conditions: chain.conditions }, table, situation, answeredNo);
        const inBar = inApp?.has(chain.button.id);
        // Without the bar, the conditions of a command of Microsoft are not known yet.
        const status = inBar === false ? "missing" : !visibility.visible ? "hidden" : inApp || !chain.foreignCommand ? "visible" : "loading";
        return { chain, conditions: conditionStates(chain.conditions, assumptions), visibility, status };
    });
}

/** The same assumptions with one answer changed. */
export function withAnswer(answeredNo: ReadonlySet<string>, condition: Condition, met: boolean): ReadonlySet<string> {
    const next = new Set(answeredNo);
    if (met) next.delete(conditionKey(condition));
    else next.add(conditionKey(condition));
    return next;
}
