/**
 * The rules of modern commands. Dataverse keeps each as JSON, the way the app gets those of the ribbon. Whatever the tool can write itself
 * becomes the same element as in the ribbon, so that reading and changing conditions works alike for both. The rest is kept word for word.
 */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import type { RawParameter } from "./appBar";
import { APP_RULE, checksOfApp, DEPTHS, FORM_STATES, isInverted, isOn, PRIVILEGES, type RawRule } from "./conditions";
import { parameterFrom, parameterInApp, parametersOf, type Parameter } from "./parameters";
import { element } from "./ribbonEdits";

const TYPES = { OrBlock: 2, Value: 3, JavaScript: 4, SelectionCount: 5, Privilege: 6, FormState: 7 };
type RuleKind = keyof typeof TYPES;
const typeName = (kind: string) => `${kind}RulePart:#Microsoft.Crm.Application.SharedObjects.Ribbon`;

const [PRIMARY, SELECTED] = [1, 2];
const [NO_LIMIT, NO_DEPTH] = [-1, -1];

/** A parameter as a rule or a click keeps it. Throws for one the app does not know. */
export function rawParameter(parameter: Parameter, isClick: boolean): RawParameter {
    const raw = parameterInApp(parameter, isClick);
    if (!raw) throw new Error(`The app does not know the parameter ${parameter.element} ${parameter.value}.`);
    return raw;
}

/** A rule for Dataverse. Throws for one a modern command cannot have. */
export function rawRuleOf(rule: XmlElement): RawRule {
    const { name, attributes: a } = rule;
    const raw = (kind: RuleKind, says: Record<string, unknown>): RawRule => ({
        __type: typeName(kind),
        DefaultValue: isOn(a.Default, true),
        InvertResult: isInverted(a),
        RuleType: TYPES[kind],
        ...says,
    });
    const AppliesTo = a.AppliesTo === "SelectedEntity" ? SELECTED : PRIMARY;
    switch (name) {
        case APP_RULE.name:
            return JSON.parse(a[APP_RULE.content] ?? "") as RawRule;
        case "OrRule":
            return raw("OrBlock", { OrGroups: elementsOf(rule).map((group) => ({ Rules: elementsOf(group).map(rawRuleOf) })) });
        case "FormStateRule":
            return raw("FormState", { FormState: FORM_STATES.indexOf(a.State ?? "") + 1 });
        case "SelectionCountRule":
            return raw("SelectionCount", { AppliesTo, Maximum: Number(a.Maximum ?? NO_LIMIT), Minimum: Number(a.Minimum ?? NO_LIMIT) });
        case "ValueRule":
            return raw("Value", { Field: a.Field, Value: a.Value });
        case "CustomRule": {
            const Parameters = parametersOf(rule).map((each) => ({ Name: each.element, ParameterName: null, ...rawParameter(each, false) }));
            return raw("JavaScript", { FunctionName: a.FunctionName, Library: a.Library, Parameters });
        }
        case "EntityPrivilegeRule":
        case "RecordPrivilegeRule": {
            const PrivilegeType = 2 ** PRIVILEGES.indexOf(a.PrivilegeType ?? "");
            const PrivilegeDepth = DEPTHS.findIndex((depth) => depth === a.PrivilegeDepth);
            return raw("Privilege", { EntityLogicalName: a.EntityName ?? "", AppliesTo, PrivilegeDepth, PrivilegeType });
        }
        default:
            throw new Error(`A modern command cannot have a <${name}>.`);
    }
}

/** Whether a rule can belong to a modern command, or to a button of the ribbon. */
export function canBeIn(rule: XmlElement, isModern: boolean): boolean {
    if (!isModern) return !withDescendants(rule).some(({ name }) => name === APP_RULE.name);
    try {
        return elementsOf(rule).map(rawRuleOf).length > 0;
    } catch {
        return false;
    }
}

/** The order of the fields means nothing. */
const meaningOf = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(meaningOf);
    if (typeof value !== "object" || value === null) return value;
    const fields = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
    return fields.map(([name, each]) => [name, meaningOf(each)]);
};
const isSame = (a: unknown, b: unknown) => JSON.stringify(meaningOf(a)) === JSON.stringify(meaningOf(b));

/** The element that comes closest. Null for a kind the tool does not write. */
function closestTo(rule: RawRule): XmlElement | null {
    const kind = Object.keys(TYPES).find((each) => typeName(each) === rule.__type) as RuleKind | undefined;
    const text = (field: string) => String(rule[field]);
    const number = (field: string) => Number(rule[field]);
    const written = (name: string, says: Record<string, string | false | undefined>, children: XmlElement[] = []) => {
        const attributes = Object.entries({ ...says, Default: rule.DefaultValue === false && "false", InvertResult: rule.InvertResult && "true" });
        return element(name, Object.fromEntries(attributes.flatMap(([key, value]) => (typeof value === "string" ? [[key, value]] : []))), children);
    };
    switch (kind) {
        case "OrBlock":
            return written(
                "OrRule",
                {},
                (rule.OrGroups ?? []).map(({ Rules }) => element("Or", {}, Rules.map(ruleOfRaw))),
            );
        case "FormState":
            return written("FormStateRule", { State: FORM_STATES[number("FormState") - 1] });
        case "SelectionCount": {
            const limit = (field: string) => number(field) !== NO_LIMIT && text(field);
            const AppliesTo = rule.AppliesTo === SELECTED ? "SelectedEntity" : "PrimaryEntity";
            return written("SelectionCountRule", { AppliesTo, Minimum: limit("Minimum"), Maximum: limit("Maximum") });
        }
        case "Value":
            return written("ValueRule", { Field: text("Field"), Value: text("Value") });
        case "JavaScript": {
            const parameters = ((rule.Parameters ?? []) as RawParameter[]).map(parameterFrom);
            return written(
                "CustomRule",
                { Library: text("Library"), FunctionName: text("FunctionName") },
                parameters.map((each) => element(each.element, { Value: each.value })),
            );
        }
        case "Privilege": {
            const depth = number("PrivilegeDepth");
            const isOfRecord = !rule.EntityLogicalName && depth === NO_DEPTH;
            return written(isOfRecord ? "RecordPrivilegeRule" : "EntityPrivilegeRule", {
                PrivilegeType: PRIVILEGES[Math.log2(number("PrivilegeType"))],
                PrivilegeDepth: DEPTHS[depth] ?? "None",
                EntityName: rule.EntityLogicalName !== "" && text("EntityLogicalName"),
                AppliesTo: rule.AppliesTo === SELECTED && "SelectedEntity",
            });
        }
        default:
            return null;
    }
}

function ruleOfRaw(rule: RawRule): XmlElement {
    const close = closestTo(rule);
    const isExact = () => close !== null && isSame(rawRuleOf(close), rule);
    // Reading it back throws where it holds something the ribbon has no word for.
    let isKnown = false;
    try {
        isKnown = isExact();
    } catch {
        // Then it is kept as it is.
    }
    return close && isKnown ? close : element(APP_RULE.name, { [APP_RULE.content]: JSON.stringify(rule) });
}

/** The rules in a definition. Null when Dataverse holds something nobody can read. */
export function rulesIn(definition: string): XmlElement[] | null {
    try {
        const { Rules } = JSON.parse(definition) as { Rules: RawRule[] };
        // It throws when it cannot tell what they mean.
        checksOfApp(Rules);
        return Rules.map(ruleOfRaw);
    } catch {
        return null;
    }
}

/**
 * The name the app knows a rule by. It finds the rules of a button by that, and not by the unique name of the row, so no two rules of a table
 * may have the same. Measured on a real environment.
 */
export const definitionId = (definition: string): string => String((JSON.parse(definition) as { Id?: string }).Id ?? "");

export const definitionOf = (name: string, rule: XmlElement): string => JSON.stringify({ Id: name, Rules: elementsOf(rule).map(rawRuleOf) });
