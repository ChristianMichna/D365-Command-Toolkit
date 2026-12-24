/**
 * What a command or a rule asks for, in a form that is the same for the ribbon and for the data of the app. The two write
 * it in different ways, and Dataverse adds a few rules of its own.
 */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import type { RawCommand, RawParameter } from "./appBar";
import { checksOfApp, checksOfXml, type Check, type RawRule } from "./conditions";

/** The numbers that stand in the data of the app for the values Dataverse fills in. Read off Microsoft's own commands. */
const FILLED_IN: Record<string, number> = {
    PrimaryEntityTypeCode: 1,
    PrimaryEntityTypeName: 2,
    FirstPrimaryItemId: 4,
    PrimaryControl: 5,
    SelectedEntityTypeCode: 7,
    SelectedEntityTypeName: 8,
    FirstSelectedItemId: 10,
    SelectedControl: 12,
    CommandProperties: 17,
    SelectedControlSelectedItemIds: 23,
    SelectedControlSelectedItemReferences: 24,
    SelectedControlAllItemCount: 25,
};
/** Rules Dataverse adds on the way to the app: the first one to every command, the others to some of Microsoft's. */
const ADDED_RULES = new Set<unknown>([
    "Mscrm.OutlookRenderTypeWeb",
    "Mscrm.IsEntityEnabledForCharts",
    "Mscrm.DisplayCharts",
    "Mscrm.NotOffline",
    "Mscrm.OpenCustomizations",
]);

/** What can be compared of a command or a rule, or null when the tool cannot tell how the app would write it. */
export type Facts = string | null;

const parameterOfXml = ({ name, attributes: { Value = "" } }: XmlElement) => (name === "CrmParameter" ? FILLED_IN[Value] : Value.toLowerCase());
const parameterOfApp = ({ ParameterType, Value }: RawParameter) => (Value === null ? ParameterType : String(Value).toLowerCase());

const commandFacts = (enable: unknown[], display: unknown[], actions: Array<Record<string, unknown>>, parameters: unknown[]) =>
    JSON.stringify([
        enable,
        display.filter((id) => !ADDED_RULES.has(id)),
        actions.map(({ FunctionName, Library, Address }) => [FunctionName, Library, Address]),
        parameters,
    ]);

const isUnknown = (check: Check): boolean => check.kind === "other" || (check.kind === "anyOf" && check.groups.flat().some(isUnknown));
const ruleFacts = (checks: Check[], parameters: unknown[]): Facts => (checks.some(isUnknown) ? null : JSON.stringify([checks, parameters]));

export function factsOfXml(part: XmlElement): Facts {
    const inside = (name: string) => elementsOf(part).filter((element) => element.name === name);
    const parameters = withDescendants(part)
        .filter((element) => element.name.endsWith("Parameter"))
        .map(parameterOfXml);
    if (parameters.includes(undefined)) return null;
    if (part.name !== "CommandDefinition") return ruleFacts(checksOfXml(part), parameters);
    const ids = (list: string) =>
        inside(list)
            .flatMap(elementsOf)
            .map((rule) => rule.attributes.Id);
    const actions = inside("Actions").flatMap(elementsOf);
    return commandFacts(
        ids("EnableRules"),
        ids("DisplayRules"),
        actions.map((action) => action.attributes),
        parameters,
    );
}

export const factsOfCommand = ({ EnableRules, DisplayRules, Actions }: RawCommand): Facts =>
    commandFacts(
        EnableRules,
        DisplayRules,
        Actions.map((action) => action.Attributes),
        Actions.flatMap((action) => action.Parameters.map(parameterOfApp)),
    );

export function factsOfRule({ Rules }: { Rules: RawRule[] }): Facts {
    const parametersOf = (rule: RawRule): RawParameter[] => [
        ...((rule.Parameters as RawParameter[] | null | undefined) ?? []),
        ...(rule.OrGroups ?? []).flatMap((group) => group.Rules).flatMap(parametersOf),
    ];
    return ruleFacts(checksOfApp(Rules), Rules.flatMap(parametersOf).map(parameterOfApp));
}
