/** Conditions the user makes with the tool. They say what must hold, the tool picks the rule for it. */
import { elementsOf, type XmlElement } from "../xml/xml";
import { addCondition, commandOf, element, RULES, swapCondition, swapRule, type ConditionName } from "./commandEditing";
import { checksOfXml, isInverted, isMetUnknown, libraryReference, type Check, type Condition } from "./conditions";
import { RULE_TYPES } from "./ownChains";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { parametersOf, withParameters, type Parameter } from "./parameters";
import { referenceKey, referencesIn, type Reference } from "./references";
import { mapParts, newId, withoutUnused, type ButtonName } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

type FormStateDemand = Extract<Check, { kind: "formState" }>;

/** One thing a condition can ask for that the tool writes itself. */
export type SingleDemand =
    | FormStateDemand
    | Extract<Check, { kind: "selection" }>
    | Extract<Check, { kind: "value" }>
    | Extract<Check, { kind: "privilege" }>
    | (Extract<Check, { kind: "javascript" }> & { parameters: Parameter[] });

/** What a condition can ask for: one thing, or several of which one is enough. */
export type Demand = SingleDemand | { kind: "anyOf"; of: SingleDemand[] };

export const alternativesIn = (demand: Demand): SingleDemand[] => (demand.kind === "anyOf" ? demand.of : [demand]);
export const demandFor = (alternatives: SingleDemand[]): Demand => {
    const [first, ...others] = alternatives;
    return first && !others.length ? first : { kind: "anyOf", of: alternatives };
};

const inState = (state: string, inverted = false): FormStateDemand => ({ kind: "formState", state, inverted });
/** "Existing" leaves inactive records out. So "saved" is what is not new. */
export const FORM_STATE_DEMANDS = {
    new: inState("Create"),
    saved: inState("Create", true),
    editable: inState("Existing"),
    readOnly: inState("ReadOnly"),
    inactive: inState("Disabled"),
};

/**
 * Where each demand can stand, its usual place first. The schema decides that; the app looks at both types of rules whenever it draws the
 * bar, so the rest only keeps the ribbon tidy.
 */
const KINDS: Record<SingleDemand["kind"], { types: Array<Condition["type"]>; name: string }> = {
    formState: { types: ["display", "enable"], name: "FormState" },
    selection: { types: ["enable"], name: "Selection" },
    value: { types: ["enable", "display"], name: "Value" },
    privilege: { types: ["display"], name: "Privilege" },
    javascript: { types: ["enable"], name: "Script" },
};
const nameOf = (demand: Demand) => (demand.kind === "anyOf" ? "AnyOf" : KINDS[demand.kind].name);

/** The type of rule that can ask for all of it, if possible the one it has now. Null when there is none. */
export function typeFor(kinds: Array<SingleDemand["kind"]>, now?: Condition["type"]): Condition["type"] | null {
    const possible = (kinds[0] ? KINDS[kinds[0]].types : []).filter((type) => kinds.every((kind) => KINDS[kind].types.includes(type)));
    return possible.find((type) => type === now) ?? possible[0] ?? null;
}

/** The rule for a demand: its element, what the demand says about it, and what a new one needs besides. */
function ruleOf(demand: SingleDemand): { element: string; says: Record<string, string | null>; needs: Record<string, string> } {
    switch (demand.kind) {
        case "formState":
            return { element: "FormStateRule", says: { State: demand.state }, needs: {} };
        case "selection": {
            const says = { Minimum: String(demand.minimum), Maximum: demand.maximum === null ? null : String(demand.maximum) };
            return { element: "SelectionCountRule", says, needs: { AppliesTo: "SelectedEntity" } };
        }
        case "value":
            return { element: "ValueRule", says: { Field: demand.column, Value: demand.value }, needs: {} };
        case "javascript":
            return { element: "CustomRule", says: { Library: libraryReference(demand.library), FunctionName: demand.functionName }, needs: {} };
        case "privilege":
            return {
                element: "EntityPrivilegeRule",
                says: { PrivilegeType: demand.privilege, EntityName: demand.table },
                needs: { PrivilegeDepth: "Basic" },
            };
    }
}

/** Changes what a rule asks for. Everything else it says stays, also the way it says what stays the same. */
function saying(rule: XmlElement, demand: SingleDemand): XmlElement {
    const attributes = { ...rule.attributes };
    const says = (name: string, value: string | null) => {
        if (value === null) Reflect.deleteProperty(attributes, name);
        else attributes[name] = value;
    };
    for (const [name, value] of Object.entries(ruleOf(demand).says)) says(name, value);
    if (isInverted(attributes) !== demand.inverted) says("InvertResult", demand.inverted ? "true" : null);
    // The app inverts this one too.
    if ("orUnknown" in demand && isMetUnknown(attributes) !== demand.orUnknown) says("Default", String(demand.orUnknown !== demand.inverted));
    const changed = { ...rule, attributes };
    return demand.kind === "javascript" ? withParameters(changed, demand.parameters) : changed;
}

/** The single rules in a condition, whether one of them is enough or not. */
const singleRules = (rules: XmlElement[]) => rules.flatMap((rule) => (rule.name === "OrRule" ? elementsOf(rule).flatMap(elementsOf) : [rule]));

/** The rules for a demand. The ones that are there already are kept or changed, whatever their order. */
function rulesFor(demand: Demand, before: XmlElement[]): XmlElement[] {
    const rest = singleRules(before);
    const take = (isIt: (rule: XmlElement) => boolean) => {
        const index = rest.findIndex(isIt);
        return index < 0 ? undefined : rest.splice(index, 1)[0];
    };
    const asksFor = (rule: XmlElement, each: SingleDemand) => {
        const now = singleDemandIn(rule);
        return now?.kind === each.kind && JSON.stringify(saying(rule, now)) === JSON.stringify(saying(rule, each));
    };
    const wanted = alternativesIn(demand).map((each) => {
        const { element: name, needs } = ruleOf(each);
        return { each, name, needs, same: take((rule) => asksFor(rule, each)) };
    });
    const rules = wanted.map(({ each, name, needs, same }) => same ?? saying(take((rule) => rule.name === name) ?? element(name, needs), each));
    return demand.kind === "anyOf"
        ? [
              element(
                  "OrRule",
                  {},
                  rules.map((rule) => element("Or", {}, [rule])),
              ),
          ]
        : rules;
}

const isRule =
    ({ type, id }: ConditionName) =>
    (part: RibbonPart) =>
        RULE_TYPES[part.xml.name] === type && part.id === id;

function demandOfCheck(check: Check, rule: XmlElement): SingleDemand | null {
    switch (check.kind) {
        case "formState":
        case "selection":
        case "value":
        case "privilege":
            return check;
        case "javascript":
            return { ...check, parameters: parametersOf(rule) };
        default:
            return null;
    }
}

/** Null for a rule the tool would write as another one, such as a privilege for the record instead of the table. */
function singleDemandIn(rule: XmlElement): SingleDemand | null {
    const [check] = checksOfXml(element("Or", {}, [rule]));
    const demand = check && demandOfCheck(check, rule);
    return demand && ruleOf(demand).element === rule.name ? demand : null;
}

/** Null for one that says more than a demand does, also when two of its rules only differ in what a demand leaves out. */
function demandOf(condition: XmlElement): Demand | null {
    const [rule, ...others] = elementsOf(condition);
    if (!rule || others.length) return null;
    const groups = rule.name === "OrRule" ? elementsOf(rule).map(elementsOf) : [[rule]];
    const demands = groups.map(([first, ...more]) => (first && !more.length ? singleDemandIn(first) : null));
    const known = demands.filter((demand) => demand !== null);
    const different = (all: unknown[]) => new Set(all.map((each) => JSON.stringify(each))).size;
    if (!known.length || known.length < demands.length || different(known) < different(groups)) return null;
    return demandFor(known);
}

/** What the user can change about a condition. Null for one of Microsoft, and for one that says more than a demand does. */
export function demandIn({ parts }: OwnRibbon, condition: ConditionName): Demand | null {
    const part = parts.find(isRule(condition));
    return part ? demandOf(part.xml) : null;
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
function withRule(ribbon: OwnRibbon, type: ConditionName["type"], demand: Demand, before: XmlElement[], prefix: string, surroundings: Surroundings): Changed {
    const { rule } = RULES[type];
    const id = newId(ribbon, [prefix, ribbon.table, nameOf(demand), rule].filter(Boolean).join("."), surroundings);
    const xml = element(rule, { Id: id }, rulesFor(demand, before));
    return { ribbon: { ...ribbon, parts: [...ribbon.parts, { id, xml }] }, name: { type, id } };
}

const kindsIn = (demand: Demand) => alternativesIn(demand).map(({ kind }) => kind);

/** Gives a button a new condition. Null when its command is not part of this ribbon, or when no rule can ask for all of it. */
export function makeCondition(ribbon: OwnRibbon, button: ButtonName, demand: Demand, prefix: string, surroundings: Surroundings): Changed | null {
    const type = typeFor(kindsIn(demand));
    if (!type || !commandOf(ribbon, button, surroundings)) return null;
    const added = withRule(ribbon, type, demand, [], prefix, surroundings);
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
 * button gets a copy. Buttons of others never change. Null when the command of the button or the rule is not part of this ribbon, when the
 * rule says more than a demand does, or when no rule can ask for all of it.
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
    const type = typeFor(kindsIn(demand), name.type);
    if (!command || !old || !type || !demandOf(old)) return null;
    const before = elementsOf(old);
    const children = rulesFor(demand, before);
    if (JSON.stringify(children) === JSON.stringify(before)) return { ribbon, name };
    const isShared = command.isShared || usersOf(ribbon, { what: RULES[name.type].what, id: name.id }).length > 1;
    const goesForAll = !isOthersToo(ribbon, name, surroundings) && (forAll || !isShared);
    if (goesForAll && type === name.type) return { ribbon: mapParts(ribbon, ({ xml }) => (xml === old ? { ...old, children } : xml)), name };
    const copy = withRule(ribbon, type, demand, before, prefix, surroundings);
    if (!goesForAll) return { ...copy, ribbon: swapCondition(copy.ribbon, button, name, copy.name, surroundings) };
    const swapped = mapParts(copy.ribbon, ({ xml }) => (xml.name === "CommandDefinition" ? swapRule(xml, name, copy.name) : xml));
    return { ...copy, ribbon: withoutUnused(swapped, [{ what: RULES[name.type].what, id: name.id }], surroundings) };
}
