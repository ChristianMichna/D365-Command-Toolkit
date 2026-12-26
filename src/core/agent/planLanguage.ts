/**
 * How an AI writes a plan: single changes in plain data. The names and values are the ones `read` answers with. Whatever is not
 * understood is an error, so that nothing gets lost in silence.
 */
import { addressIn, type ConditionName } from "../ribbon/commandEditing";
import { demandFor, type Demand, type SingleDemand } from "../ribbon/conditionEditing";
import { FORM_STATES, PRIVILEGES } from "../ribbon/conditions";
import { textFrom } from "../ribbon/editing";
import { isMicrosoftIcon, MICROSOFT_ICONS } from "../ribbon/icon";
import { FILLED_IN, parameterInApp, type Parameter } from "../ribbon/parameters";

/** What is wrong with a plan, for the one who has written it. Everything else that fails is no fault of the plan. */
export class PlanError extends Error {}

/** Reads one value, or fails with what is wrong about it. A missing one is undefined. */
type Reader<T> = (value: unknown, path: string) => T;
type Readers = Record<string, Reader<unknown>>;
type ValuesOf<R extends Readers> = { [Name in keyof R]: ReturnType<R[Name]> };
/** What stands behind one of several words, such as the change behind `do`. */
type OneOf<Word extends string, Variants extends Record<string, Readers>> = {
    [Name in keyof Variants]: Record<Word, Name> & ValuesOf<Variants[Name]>;
}[keyof Variants];

export const listed = (names: readonly string[], most = 500): string => names.slice(0, most).join(", ") + (names.length > most ? ", …" : "");
const quoted = (names: readonly string[]) => names.map((name) => `"${name}"`).join(", ");

export const text: Reader<string> = (value, path) => {
    if (typeof value !== "string" || !value.trim()) throw new PlanError(`${path} must be a text.`);
    if (textFrom(value) !== value) throw new PlanError(`${path} holds a character that is not allowed in XML.`);
    return value;
};
/** Nothing in it means that there is no such text. */
const anyText: Reader<string> = (value, path) => (value === "" ? value : text(value, path));
export const flag: Reader<boolean> = (value = false, path) => {
    if (typeof value !== "boolean") throw new PlanError(`${path} must be true or false.`);
    return value;
};
const count: Reader<number> = (value, path) => {
    if (typeof value !== "number" || !Number.isInteger(value) || value < 0) throw new PlanError(`${path} must be a whole number from 0.`);
    return value;
};
const optional =
    <T>(reader: Reader<T>): Reader<T | null> =>
    (value, path) =>
        value === undefined || value === null ? null : reader(value, path);
const oneOf =
    <T extends string>(...values: T[]): Reader<T> =>
    (value, path) => {
        const found = values.find((each) => each === value);
        if (!found) throw new PlanError(`${path} must be one of ${quoted(values)}.`);
        return found;
    };
const listOf =
    <T>(reader: Reader<T>, least = 0): Reader<T[]> =>
    (value, path) => {
        if (!Array.isArray(value) || value.length < least) throw new PlanError(`${path} must be a list${least ? ` with at least ${least} entries` : ""}.`);
        return value.map((each, index) => reader(each, `${path}[${index}]`));
    };

export const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

const fields =
    <R extends Readers>(readers: R): Reader<ValuesOf<R>> =>
    (value, path) => {
        if (!isObject(value)) throw new PlanError(`${path || "A change"} must be an object.`);
        const unknown = Object.keys(value).find((name) => !Object.hasOwn(readers, name));
        if (unknown !== undefined) throw new PlanError(`There is no "${unknown}" here. Known are: ${listed(Object.keys(readers))}.`);
        return Object.fromEntries(Object.entries(readers).map(([name, reader]) => [name, reader(value[name], path ? `${path}.${name}` : name)])) as ValuesOf<R>;
    };

/** An object with one word that decides what else is in there. */
const variants =
    <Word extends string, Variants extends Record<string, Readers>>(word: Word, readers: Variants): Reader<OneOf<Word, Variants>> =>
    (value, path) => {
        if (!isObject(value)) throw new PlanError(`${path || "A change"} must be an object.`);
        const name = oneOf(...Object.keys(readers))(value[word], path ? `${path}.${word}` : word);
        return fields({ [word]: () => name, ...readers[name] })(value, path) as OneOf<Word, Variants>;
    };

const parameter: Reader<Parameter> = (value, path) => {
    const read = fields({ element: text, value: anyText })(value, path);
    if (!parameterInApp(read, true)) {
        const filled = Object.keys(FILLED_IN);
        const fixed = 'or "StringParameter", "BoolParameter", "IntParameter" or "DecimalParameter" with a value of your own';
        throw new PlanError(`${path} is nothing the app knows. element must be "CrmParameter" with one of ${quoted(filled)} as its value, ${fixed}.`);
    }
    return read;
};

const DEMANDS = {
    formState: { state: oneOf(...FORM_STATES), inverted: flag },
    selection: { minimum: count, maximum: optional(count), inverted: flag },
    value: { column: text, value: anyText, orUnknown: flag, inverted: flag },
    privilege: { privilege: oneOf(...PRIVILEGES), table: optional(text), inverted: flag },
    javascript: {
        library: text,
        functionName: text,
        parameters: (value: unknown = [], path: string) => listOf(parameter)(value, path),
        orUnknown: flag,
        inverted: flag,
    },
};
const singleDemand: Reader<SingleDemand> = (value, path) => {
    const demand = variants("kind", DEMANDS)(value, path);
    if (demand.kind === "selection" && demand.maximum !== null && demand.maximum < demand.minimum)
        throw new PlanError(`${path}.maximum must not be smaller than minimum.`);
    return demand;
};
const demand: Reader<Demand> = (value, path) => {
    if (!isObject(value) || value.kind !== "anyOf") {
        if (isObject(value) && !Object.hasOwn(DEMANDS, String(value.kind))) oneOf(...Object.keys(DEMANDS), "anyOf")(value.kind, `${path}.kind`);
        return singleDemand(value, path);
    }
    return demandFor(fields({ kind: oneOf("anyOf"), of: listOf(singleDemand, 2) })(value, path).of);
};
const conditionName: Reader<ConditionName> = fields({ type: oneOf("display", "enable"), id: text });

const ACTIONS = {
    javascript: { library: text, functionName: text, parameters: optional(listOf(parameter)) },
    url: {
        address: (value: unknown, path: string) => {
            const address = addressIn(text(value, path));
            if (!address) throw new PlanError(`${path} must begin with https://, http:// or / and hold no spaces.`);
            return address;
        },
    },
};

/** Next to another button, or at the end of a menu. */
export type PlannedPlace = { before: string } | { after: string } | { into: string };
const place: Reader<PlannedPlace> = (value, path) => {
    const all = fields({ before: optional(text), after: optional(text), into: optional(text) })(value, path);
    const given = Object.entries(all).filter(([, button]) => button !== null);
    if (given.length !== 1) throw new PlanError(`${path} must have exactly one of ${listed(Object.keys(all))}.`);
    return Object.fromEntries(given) as PlannedPlace;
};

const icon: Reader<string | null> = (value, path) => {
    if (value === null) return null;
    const name = text(value, path);
    if (!name.startsWith("$webresource:") && !isMicrosoftIcon(name))
        throw new PlanError(
            `There is no icon "${name}". Microsoft's are: ${listed(MICROSOFT_ICONS)}. A picture of the environment is "$webresource:" and its name.`,
        );
    return name;
};

const button = text;
const CHANGES = {
    /**
     * `name` is what the other changes call the new button. The tool makes the id. It becomes a modern command unless `classic` says otherwise.
     * `onlyInApp` is the name of the only app that shows it.
     */
    addButton: {
        name: text,
        label: text,
        menu: flag,
        classic: flag,
        onlyInApp: optional(text),
        place: optional(place),
    },
    moveButton: { button, place },
    deleteButton: { button },
    setText: { button, text: oneOf("label", "tooltipTitle", "tooltip"), value: anyText, language: optional(text) },
    setIcon: { button, icon },
    hide: { button },
    showAgain: { button },
    /** `at` counts from 0. Without it, a click does this behind everything else. */
    setAction: { button, at: optional(count), action: variants("kind", ACTIONS) },
    removeAction: { button, at: count },
    addCondition: {
        button,
        condition: (value: unknown, path: string) => (isObject(value) && "id" in value ? conditionName(value, path) : demand(value, path)),
    },
    changeCondition: { button, condition: conditionName, to: demand, forAll: flag },
    removeCondition: { button, condition: conditionName },
};
export type PlannedChange = OneOf<"do", typeof CHANGES>;

const change = variants("do", CHANGES);
export const changeFrom = (value: unknown): PlannedChange => change(value, "");
