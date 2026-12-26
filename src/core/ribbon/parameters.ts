/** What a function gets when the app calls it. */
import { elementsOf, type XmlElement } from "../xml/xml";
import type { RawParameter } from "./appBar";

/** The values the app fills in, by their numbers in its data. */
export const FILLED_IN = {
    PrimaryEntityTypeCode: 1,
    PrimaryEntityTypeName: 2,
    PrimaryItemIds: 3,
    FirstPrimaryItemId: 4,
    PrimaryControl: 5,
    PrimaryControlId: 6,
    SelectedEntityTypeCode: 7,
    SelectedEntityTypeName: 8,
    FirstSelectedItemId: 10,
    SelectedControl: 12,
    OrgName: 14,
    OrgLcid: 15,
    UserLcid: 16,
    CommandProperties: 17,
    SelectedControlSelectedItemCount: 22,
    SelectedControlSelectedItemIds: 23,
    SelectedControlSelectedItemReferences: 24,
    SelectedControlAllItemCount: 25,
    SelectedControlAllItemIds: 26,
    SelectedControlAllItemReferences: 27,
    SelectedControlUnselectedItemCount: 28,
    SelectedControlUnselectedItemIds: 29,
    SelectedControlUnselectedItemReferences: 30,
};
export type FilledIn = keyof typeof FILLED_IN;

/** The elements for values that are always the same, by their numbers in the data of the app. */
const FIXED = { BoolParameter: 18, DecimalParameter: 19, IntParameter: 20, StringParameter: 21 };
export type Fixed = keyof typeof FIXED;

const NUMBERS = new Map<string, number>([...Object.entries(FILLED_IN), ...Object.entries(FIXED)]);

/** One value, the way the ribbon writes it. A "CrmParameter" holds the name of what the app fills in. */
export interface Parameter {
    element: string;
    value: string;
}

export const filledIn = (value: FilledIn): Parameter => ({ element: "CrmParameter", value });

/** @param call A function or a rule that asks one. */
export const parametersOf = (call: XmlElement): Parameter[] =>
    elementsOf(call).map(({ name, attributes }) => ({ element: name, value: attributes.Value ?? "" }));

/** What a function gets instead. A value it had before keeps its element, with whatever else that says. */
export function withParameters(call: XmlElement, parameters: Parameter[]): XmlElement {
    const before = parametersOf(call);
    const isSame = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
    if (isSame(parameters, before)) return call;
    const old = elementsOf(call).map((xml, index) => ({ xml, parameter: before[index] }));
    const elementFor = (parameter: Parameter): XmlElement => {
        const kept = old.find((each) => isSame(each.parameter, parameter));
        if (!kept) return { kind: "element", name: parameter.element, attributes: { Value: parameter.value }, children: [] };
        old.splice(old.indexOf(kept), 1);
        return kept.xml;
    };
    return { ...call, children: parameters.map(elementFor) };
}

function fixedValue({ element, value }: Parameter, isClick: boolean): RawParameter["Value"] {
    if (element === "StringParameter") return value;
    if (element !== "BoolParameter") return Number(value);
    if (/^(true|false)$/i.test(value)) return value.toLowerCase() === "true";
    // The schema allows 1 and 0 as well, but a click then gets nothing.
    return isClick ? null : value === "1";
}

const NAMES = new Map([...NUMBERS].map(([name, number]) => [number, name]));

/** Whether the ribbon can write a parameter the app has. */
export const isKnownParameter = ({ ParameterType, Value }: RawParameter): boolean => {
    const name = NAMES.get(ParameterType);
    return name !== undefined && (!Object.hasOwn(FIXED, name) || Value !== null);
};

/** The way the ribbon writes a parameter the app has. One nobody knows is named by its number. */
export function parameterFrom({ ParameterType, Value }: RawParameter): Parameter {
    const name = NAMES.get(ParameterType) ?? String(ParameterType);
    return Object.hasOwn(FIXED, name) ? { element: name, value: String(Value) } : filledIn(name as FilledIn);
}

/** How the app gets a parameter. Null for one it does not know. */
export function parameterInApp(parameter: Parameter, isClick: boolean): RawParameter | null {
    const isFixed = parameter.element !== "CrmParameter";
    const ParameterType = NUMBERS.get(isFixed ? parameter.element : parameter.value);
    if (ParameterType === undefined) return null;
    return { ParameterType, Value: isFixed ? fixedValue(parameter, isClick) : null };
}
