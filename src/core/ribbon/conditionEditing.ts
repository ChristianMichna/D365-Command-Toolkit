/** Conditions the user makes with the tool. They say what must hold, the tool picks the rule for it. */
import { elementsOf, type XmlElement } from "../xml/xml";
import { changeRules, commandOf, element, RULES, type ConditionName } from "./commandEditing";
import { PRIVILEGES, type Check, type Condition, type Question } from "./conditions";
import { RULE_TYPES } from "./ownChains";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { referenceKey, referencesIn } from "./references";
import { mapParts, newId, type ButtonName } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

type FormStateDemand = Extract<Check, { kind: "formState" }>;

/** What a condition can ask for that the tool writes itself. */
export type Demand = FormStateDemand | Extract<Question, { kind: "selection" | "privilege" }>;

const inState = (state: string, inverted = false): FormStateDemand => ({ kind: "formState", state, inverted });
/** "Existing" leaves inactive records out. So "saved" is what is not new. */
export const FORM_STATE_DEMANDS = {
    new: inState("Create"),
    saved: inState("Create", true),
    editable: inState("Existing"),
    readOnly: inState("ReadOnly"),
    inactive: inState("Disabled"),
};

/** Where each demand belongs. The app looks at both types of rules whenever it draws the bar, so this only keeps the ribbon tidy. */
const KINDS = {
    formState: { type: "display", name: "FormState" },
    selection: { type: "enable", name: "Selection" },
    privilege: { type: "display", name: "Privilege" },
} as const;

/** The rule for a demand: its element, what the demand says about it, and what a new one needs besides. */
function ruleOf(demand: Demand): { element: string; says: Record<string, string | null>; needs: Record<string, string> } {
    switch (demand.kind) {
        case "formState":
            return { element: "FormStateRule", says: { State: demand.state, InvertResult: demand.inverted ? "true" : null }, needs: {} };
        case "selection": {
            const says = { Minimum: String(demand.minimum), Maximum: demand.maximum === null ? null : String(demand.maximum) };
            return { element: "SelectionCountRule", says, needs: { AppliesTo: "SelectedEntity" } };
        }
        case "privilege":
            return { element: "EntityPrivilegeRule", says: { PrivilegeType: demand.privilege, EntityName: demand.table }, needs: { PrivilegeDepth: "Basic" } };
    }
}

/** Changes what a rule asks for. Everything else it says stays. */
function saying(rule: XmlElement, demand: Demand): XmlElement {
    const { says } = ruleOf(demand);
    const attributes = { ...rule.attributes };
    for (const [name, value] of Object.entries(says)) {
        if (value === null) Reflect.deleteProperty(attributes, name);
        else attributes[name] = value;
    }
    return { ...rule, attributes };
}

const isRule =
    ({ type, id }: ConditionName) =>
    (part: RibbonPart) =>
        RULE_TYPES[part.xml.name] === type && part.id === id;

/** What the user can change about a condition. Null for one of Microsoft, and for one that says more than a demand does. */
export function demandIn({ parts }: OwnRibbon, condition: Condition): Demand | null {
    const [check, ...others] = condition.checks;
    if (!check || others.length || !parts.some(isRule(condition))) return null;
    if (check.kind === "formState")
        return Object.values(FORM_STATE_DEMANDS).find(({ state, inverted }) => state === check.state && inverted === check.inverted) ?? null;
    const { inverted, ...demand } = check;
    if (inverted) return null;
    if (demand.kind === "selection") return demand;
    return demand.kind === "privilege" && PRIVILEGES.includes(demand.privilege) ? demand : null;
}

/** Whether Microsoft or an installed solution has the same rule. Their buttons go by the own version of it. */
export const isOthersToo = ({ type, id }: ConditionName, surroundings: Surroundings) => surroundings.has(referenceKey({ what: RULES[type].what, id }));

export interface ConditionChange {
    name: ConditionName;
    /** Every button with this condition gets the change. Otherwise the others keep what they have. */
    forAll?: boolean;
}

/**
 * Gives a button a new condition, or changes one it has.
 * @returns The ribbon, and the condition the button has now. Null when its command is not part of this ribbon.
 */
export function setCondition(
    ribbon: OwnRibbon,
    button: ButtonName,
    demand: Demand,
    prefix: string,
    surroundings: Surroundings,
    change?: ConditionChange,
): { ribbon: OwnRibbon; name: ConditionName } | null {
    const command = commandOf(ribbon, button, surroundings);
    if (!command) return null;
    const changed = change && ribbon.parts.find(isRule(change.name))?.xml;
    const inside = (rule: XmlElement) => ({ ...rule, children: elementsOf(rule).map((child) => saying(child, demand)) });

    if (change && changed && !isOthersToo(change.name, surroundings)) {
        const key = referenceKey({ what: RULES[change.name.type].what, id: change.name.id });
        const users = ribbon.parts.filter(({ xml }) => referencesIn(xml).some((each) => referenceKey(each) === key));
        if (change.forAll || (users.length === 1 && !command.isShared))
            return { ribbon: mapParts(ribbon, ({ xml }) => (xml === changed ? inside(xml) : xml)), name: change.name };
    }

    const { type, name } = change ? { type: change.name.type, name: KINDS[demand.kind].name } : KINDS[demand.kind];
    const { rule: kind } = RULES[type];
    const id = newId(ribbon, [prefix, ribbon.table, name, kind].filter(Boolean).join("."), surroundings);
    const { element: child, needs } = ruleOf(demand);
    const rule = changed ? inside(changed) : inside(element(kind, {}, [element(child, needs)]));
    const parts = [...ribbon.parts, { id, xml: { ...rule, attributes: { ...rule.attributes, Id: id } } }];
    const reference = element(kind, { Id: id });
    const isOld = ({ attributes }: XmlElement) => attributes.Id === change?.name.id;
    return {
        ribbon: changeRules({ ...ribbon, parts }, button, type, surroundings, (rules) =>
            change ? rules.map((each) => (isOld(each) ? reference : each)) : [...rules, reference],
        ),
        name: { type, id },
    };
}
