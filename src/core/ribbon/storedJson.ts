/** The JSON Dataverse keeps in the rows of modern commands. */
import { fitForXml, withDescendants, type XmlElement } from "../xml/xml";
import type { RawParameter } from "./appBar";
import { parameterFrom, parameterInApp, parametersOf, type Parameter } from "./parameters";
import { element } from "./ribbonEdits";

/** The order of the fields means nothing. */
function meaningOf(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(meaningOf);
    if (typeof value !== "object" || value === null) return value;
    const fields = Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1));
    return fields.map(([name, each]) => [name, meaningOf(each)]);
}
export const isSameValue = (a: unknown, b: unknown): boolean => JSON.stringify(meaningOf(a)) === JSON.stringify(meaningOf(b));

/** The same text for everything that means the same. What is no JSON only means itself. */
export function meaningOfJson(text: string): string {
    try {
        return JSON.stringify(meaningOf(JSON.parse(text)));
    } catch {
        return text;
    }
}

/** A parameter as a rule or a click keeps it. Throws for one the app does not know. */
export function rawParameter(parameter: Parameter, isClick: boolean): RawParameter {
    const raw = parameterInApp(parameter, isClick);
    if (!raw) throw new Error(`The app does not know the parameter ${parameter.element} ${parameter.value}.`);
    return raw;
}

/** Whether XML can hold everything that elements say. */
export const isFitForXml = (elements: XmlElement[]): boolean =>
    elements.flatMap(withDescendants).every(({ attributes }) => Object.values(attributes).every((value) => value === fitForXml(value)));

const NONE = "[]";
/** What the function of a click gets, as Dataverse keeps it. */
export const storedParameters = (call: XmlElement): string =>
    JSON.stringify(
        parametersOf(call)
            .map((each) => rawParameter(each, true))
            .map(({ ParameterType, Value }) => ({ type: ParameterType, value: Value })),
    );

/** The way the ribbon writes it. Null for something it cannot say, which then has to stay word for word. */
export function parametersIn(stored: string): XmlElement[] | null {
    try {
        const all = JSON.parse(stored || NONE) as Array<{ type: number; value: RawParameter["Value"] }>;
        const written = all.map(({ type, value }) => parameterFrom({ ParameterType: type, Value: value }));
        const elements = written.map((each) => element(each.element, { Value: each.value }));
        const isExact = isFitForXml(elements) && isSameValue(JSON.parse(storedParameters(element("JavaScriptFunction", {}, elements))), all);
        return isExact ? elements : null;
    } catch {
        return null;
    }
}

/** What a function gets, for comparing. Dataverse says "nothing" in more than one way. */
export const meaningOfParameters = (stored: string | null | undefined): string => meaningOfJson(stored || NONE);
