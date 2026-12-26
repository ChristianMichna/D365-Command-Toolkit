/**
 * What a command or a rule asks for, in a form that is the same for the ribbon and for the data of the app. The two write
 * it in different ways, and Dataverse adds a few rules of its own.
 */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import type { RawCommand, RawParameter } from "./appBar";
import { checksOfApp, checksOfXml, type Check, type RawRule } from "./conditions";
import { parameterInApp } from "./parameters";

/** Rules Dataverse adds on the way to the app: the first one to every command, the others to some of Microsoft's. */
const ADDED_RULES = new Set<unknown>([
    "Mscrm.OutlookRenderTypeWeb",
    "Mscrm.GlobalTab",
    "Mscrm.IsEntityEnabledForCharts",
    "Mscrm.DisplayCharts",
    "Mscrm.NotOffline",
    "Mscrm.OpenCustomizations",
]);

/** What can be compared of a command or a rule, or null when the tool cannot tell how the app would write it. */
export type Facts = string | null;

const parameterFacts = ({ ParameterType, Value }: RawParameter) => [ParameterType, Value];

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
    const isCommand = part.name === "CommandDefinition";
    const inApp = withDescendants(part)
        .filter(({ name }) => name.endsWith("Parameter"))
        .map(({ name, attributes }) => parameterInApp({ element: name, value: attributes.Value ?? "" }, isCommand));
    const parameters = inApp.flatMap((parameter) => (parameter ? [parameterFacts(parameter)] : []));
    if (parameters.length < inApp.length) return null;
    if (!isCommand) return ruleFacts(checksOfXml(part), parameters);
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
        Actions.flatMap((action) => action.Parameters.map(parameterFacts)),
    );

export function factsOfRule({ Rules }: { Rules: RawRule[] }): Facts {
    const parametersOf = (rule: RawRule): RawParameter[] => [
        ...((rule.Parameters as RawParameter[] | null | undefined) ?? []),
        ...(rule.OrGroups ?? []).flatMap((group) => group.Rules).flatMap(parametersOf),
    ];
    return ruleFacts(checksOfApp(Rules), Rules.flatMap(parametersOf).map(parameterFacts));
}
