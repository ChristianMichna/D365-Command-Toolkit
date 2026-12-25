/** Conditions the user makes with the tool. They say what must hold, the tool picks the rule for it. */
import { elementsOf, type XmlElement } from "../xml/xml";
import { addCondition, changeRules, commandOf, element, RULES, type ConditionName } from "./commandEditing";
import { checksOfXml, libraryReference, PRIVILEGES, type Check, type Condition, type Question } from "./conditions";
import { RULE_TYPES } from "./ownChains";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { referenceKey, referencesIn, type Reference } from "./references";
import { mapParts, newId, type ButtonName } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

type FormStateDemand = Extract<Check, { kind: "formState" }>;

/** What a condition can ask for that the tool writes itself. */
export type Demand =
    | FormStateDemand
    | Extract<Question, { kind: "selection" | "value" | "privilege" }>
    /** `parameters` holds what the function gets, by the names of the ribbon. */
    | (Extract<Question, { kind: "javascript" }> & { parameters: string[] });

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
    value: { type: "enable", name: "Value" },
    privilege: { type: "display", name: "Privilege" },
    javascript: { type: "enable", name: "Script" },
} as const;

/** Left out, the app takes no answer as a yes. */
const unlessUnknown = ({ orUnknown }: { orUnknown: boolean }): Record<string, string> => (orUnknown ? {} : { Default: "false" });

const parametersOf = (rule: XmlElement) => elementsOf(rule).map(({ attributes }) => attributes.Value ?? "");

/** The rule for a demand: its element, what the demand says about it, and what a new one needs besides. `written` is what a rule says already. */
function ruleOf(
    demand: Demand,
    written: XmlElement["attributes"] = {},
): { element: string; says: Record<string, string | null>; needs: Record<string, string> } {
    switch (demand.kind) {
        case "formState":
            return { element: "FormStateRule", says: { State: demand.state, InvertResult: demand.inverted ? "true" : null }, needs: {} };
        case "selection": {
            const says = { Minimum: String(demand.minimum), Maximum: demand.maximum === null ? null : String(demand.maximum) };
            return { element: "SelectionCountRule", says, needs: { AppliesTo: "SelectedEntity" } };
        }
        case "value":
            return { element: "ValueRule", says: { Field: demand.column, Value: demand.value, ...unlessUnknown(demand) }, needs: {} };
        case "javascript": {
            const says = { Library: libraryReference(demand.library, written.Library), FunctionName: demand.functionName, ...unlessUnknown(demand) };
            return { element: "CustomRule", says, needs: {} };
        }
        case "privilege":
            return { element: "EntityPrivilegeRule", says: { PrivilegeType: demand.privilege, EntityName: demand.table }, needs: { PrivilegeDepth: "Basic" } };
    }
}

/** Changes what a rule asks for. Everything else it says stays. */
function saying(rule: XmlElement, demand: Demand): XmlElement {
    const { says } = ruleOf(demand, rule.attributes);
    const attributes = { ...rule.attributes };
    for (const [name, value] of Object.entries(says)) {
        if (value === null) Reflect.deleteProperty(attributes, name);
        else attributes[name] = value;
    }
    if (demand.kind !== "javascript" || demand.parameters.join() === parametersOf(rule).join()) return { ...rule, attributes };
    return { ...rule, attributes, children: demand.parameters.map((Value) => element("CrmParameter", { Value })) };
}

const isRule =
    ({ type, id }: ConditionName) =>
    (part: RibbonPart) =>
        RULE_TYPES[part.xml.name] === type && part.id === id;

/** What the user can change about a condition. Null for one of Microsoft, and for one that says more than a demand does. */
export function demandIn({ parts }: OwnRibbon, condition: Condition): Demand | null {
    const [check, ...others] = condition.checks;
    const [rule] = parts.filter(isRule(condition)).flatMap(({ xml }) => elementsOf(xml));
    if (!check || others.length || !rule) return null;
    if (check.kind === "formState")
        return Object.values(FORM_STATE_DEMANDS).find(({ state, inverted }) => state === check.state && inverted === check.inverted) ?? null;
    const { inverted, ...demand } = check;
    if (inverted) return null;
    if (demand.kind === "javascript") return { ...demand, parameters: parametersOf(rule) };
    if (demand.kind === "selection" || demand.kind === "value") return demand;
    return demand.kind === "privilege" && PRIVILEGES.includes(demand.privilege) ? demand : null;
}

/** The parts that name a rule. */
function usersOf({ parts }: OwnRibbon, rule: Reference): RibbonPart[] {
    const key = referenceKey(rule);
    return parts.filter(({ xml }) => referencesIn(xml).some((each) => referenceKey(each) === key));
}

/**
 * Whether buttons of Microsoft or an installed solution go by a rule: theirs has the same id, or an own version of one of their commands
 * names it.
 */
export function isOthersToo(ribbon: OwnRibbon, { type, id }: ConditionName, surroundings: Surroundings): boolean {
    const rule: Reference = { what: RULES[type].what, id };
    const commands = usersOf(ribbon, rule).map((user): Reference => ({ what: "command", id: user.id }));
    return [rule, ...commands].some((each) => surroundings.has(referenceKey(each)));
}

/** What a changed ribbon is now, and the condition the button has in it. */
interface Changed {
    ribbon: OwnRibbon;
    name: ConditionName;
}

/** Adds a rule under an id of its own. */
function withRule(ribbon: OwnRibbon, type: ConditionName["type"], demand: Demand, rule: XmlElement, prefix: string, surroundings: Surroundings): Changed {
    const id = newId(ribbon, [prefix, ribbon.table, KINDS[demand.kind].name, RULES[type].rule].filter(Boolean).join("."), surroundings);
    const xml = { ...rule, attributes: { ...rule.attributes, Id: id } };
    return { ribbon: { ...ribbon, parts: [...ribbon.parts, { id, xml }] }, name: { type, id } };
}

/** Gives a button a new condition. Null when its command is not part of this ribbon. */
export function makeCondition(ribbon: OwnRibbon, button: ButtonName, demand: Demand, prefix: string, surroundings: Surroundings): Changed | null {
    if (!commandOf(ribbon, button, surroundings)) return null;
    const { type } = KINDS[demand.kind];
    const { element: name, needs } = ruleOf(demand);
    const rule = element(RULES[type].rule, {}, [saying(element(name, needs), demand)]);
    const added = withRule(ribbon, type, demand, rule, prefix, surroundings);
    return { ...added, ribbon: addCondition(added.ribbon, button, added.name, surroundings) };
}

export interface ConditionChange {
    /** One that `demandIn` can tell. */
    name: ConditionName;
    /** Every own button with this condition gets the change. Otherwise the others keep what they have. */
    forAll?: boolean;
}

/**
 * Changes a condition of a button. The rule itself only changes when nobody else goes by it, or the user wants it for all. Otherwise the
 * button gets a copy. Buttons of others never change. Null when the command of the button or the rule is not part of this ribbon, or when the
 * rule is about something else than the demand.
 */
export function changeCondition(
    ribbon: OwnRibbon,
    button: ButtonName,
    demand: Demand,
    { name, forAll = false }: ConditionChange,
    prefix: string,
    surroundings: Surroundings,
): Changed | null {
    const command = commandOf(ribbon, button, surroundings);
    const old = ribbon.parts.find(isRule(name))?.xml;
    if (!command || !old || checksOfXml(old).some(({ kind }) => kind !== demand.kind)) return null;
    const rule = { ...old, children: elementsOf(old).map((child) => saying(child, demand)) };
    if (JSON.stringify(rule) === JSON.stringify(old)) return { ribbon, name };
    const isShared = command.isShared || usersOf(ribbon, { what: RULES[name.type].what, id: name.id }).length > 1;
    if (!isOthersToo(ribbon, name, surroundings) && (forAll || !isShared)) return { ribbon: mapParts(ribbon, ({ xml }) => (xml === old ? rule : xml)), name };
    const copy = withRule(ribbon, name.type, demand, rule, prefix, surroundings);
    const inItsPlace = (each: XmlElement) => (each.attributes.Id === name.id ? { ...each, attributes: { ...each.attributes, Id: copy.name.id } } : each);
    return { ...copy, ribbon: changeRules(copy.ribbon, button, name.type, surroundings, (rules) => rules.map(inItsPlace)) };
}
