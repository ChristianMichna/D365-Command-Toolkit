/** The conditions a button can take over from the other ones in its bar. */
import { elementsOf } from "../xml/xml";
import { everyControl, type AppBar } from "./appBar";
import { conditionKey, isOldClientRule, type Check, type Condition } from "./conditions";
import { isModernPart } from "./modernParts";
import { canBeIn } from "./modernRules";
import { RULE_TYPES, type Chain } from "./ownChains";
import type { OwnRibbon } from "./ownRibbon";

export interface Offer {
    condition: Condition;
    /** How many buttons have it. */
    usedBy: number;
}

const USEFUL = new Set<Check["kind"]>(["formState", "selection", "privilege", "relationship"]);

/** Whether a condition of Microsoft makes sense for a button of anybody. Most only fit Microsoft's own ones. */
const isUseful = ({ checks: [check, ...others] }: Condition) =>
    check !== undefined && !others.length && USEFUL.has(check.kind) && !(check.kind === "privilege" && check.table !== null);

/** Whether checks say everything a rule does. Of a script they leave out what it gets, and of an unknown rule nearly everything. */
const tellAll = (checks: Check[]): boolean =>
    checks.every((check) => (check.kind === "anyOf" ? check.groups.every(tellAll) : !["javascript", "other", "unexplained"].includes(check.kind)));

const meaningOf = ({ checks }: Condition) => JSON.stringify(checks);

/** Each condition once, the most used first. Those with a key in `known` are left out. */
function offersFrom(conditions: Condition[], keyOf: (condition: Condition) => string, known: string[]): Offer[] {
    const offers = new Map<string, Offer>();
    for (const condition of conditions) {
        const key = keyOf(condition);
        const { usedBy } = offers.get(key) ?? { usedBy: 0 };
        if (!known.includes(key)) offers.set(key, { condition: offers.get(key)?.condition ?? condition, usedBy: usedBy + 1 });
    }
    return [...offers.values()].sort((a, b) => b.usedBy - a.usedBy || a.condition.id.localeCompare(b.condition.id));
}

/** @param ribbon The ribbon of the chains. */
export function offersFor({ button, conditions }: Chain, chains: Chain[], ribbon: OwnRibbon, bar: AppBar | null): { own: Offer[]; microsofts: Offer[] } {
    // One of the same kind comes first: the buttons can share it.
    const isOther = (chain: Chain) => Number(Boolean(chain.button.modern) !== Boolean(button.modern));
    const ofOwnButtons = [...chains]
        .sort((a, b) => isOther(a) - isOther(b))
        .filter((chain) => chain.button.location === button.location)
        .flatMap((chain) => chain.conditions.filter((condition) => !isOldClientRule(condition)));
    // Many ribbons have the same rule once for every button.
    const bodies = new Map(
        ribbon.parts.flatMap(({ id, xml }) => {
            const type = RULE_TYPES[xml.name];
            return type ? [[conditionKey({ type, id }), JSON.stringify(elementsOf(xml))]] : [];
        }),
    );
    const bodyOf = (condition: Condition) =>
        tellAll(condition.checks) ? meaningOf(condition) : (bodies.get(conditionKey(condition)) ?? conditionKey(condition));
    const canHave = ({ type, id }: Condition) => {
        const rule = ribbon.parts.find((part) => RULE_TYPES[part.xml.name] === type && part.id === id);
        return rule ? isModernPart(rule) === Boolean(button.modern) || canBeIn(rule.xml, Boolean(button.modern)) : !button.modern;
    };
    const own = offersFrom(ofOwnButtons.filter(canHave), bodyOf, conditions.map(bodyOf));
    // They are no rules a modern command could name.
    if (button.modern) return { own, microsofts: [] };
    const ofBar = (bar ? everyControl(bar) : []).flatMap((control) => (control.modern ? [] : control.conditions));
    // The ribbon does not know the rules of modern commands. Microsoft has many rules that mean the same.
    const known = [...conditions, ...own.map(({ condition }) => condition)].map(meaningOf);
    return { own, microsofts: offersFrom(ofBar.filter(isUseful), meaningOf, known) };
}
