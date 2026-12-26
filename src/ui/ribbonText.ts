/** Rules and problems in the words of the user. */
import type { RibbonProblem } from "../core/ribbon/check";
import { isWholeApp } from "../core/ribbon/wholeApp";
import type { Table } from "../core/solutions";
import type { Check, Condition } from "../core/ribbon/conditions";
import type { BarLocation } from "../core/ribbon/location";
import type { Parameter } from "../core/ribbon/parameters";
import type { HiddenReason } from "../core/ribbon/preview";
import type { RecordValues } from "../core/records";
import type { Messages } from "./i18n";

export interface ConditionText {
    text: string;
    /** What kind of rule it is, e.g. "Column value". */
    kind: string;
}

interface Phrase {
    text: string;
    /** The word that holds its parts together. */
    by?: "and" | "or" | "not";
}

/** What a technical name of Microsoft says: "SaveAndClose" for "Mscrm.Form.contact.SaveAndClose". */
export const shortId = (id: string) => /([^.]+)(?:\.Button)?$/.exec(id)?.[1] ?? id;

/** The last part of a function's name says what it does; the full name stands in the details. */
export const shortFunction = (name: string) => name.slice(name.lastIndexOf(".") + 1);

/** What a function gets, e.g. "The form". For a fixed value its kind, e.g. "Text". */
export function parameterName({ element, value }: Parameter, location: BarLocation | null, m: Messages["parameters"]): string {
    const own: Partial<Record<string, string>> = m.own;
    if (element !== "CrmParameter") return own[element] ?? element;
    const names: Partial<Record<string, string>> = m.filledIn;
    // A view and a form get the same by both names.
    if (location === "view" && value === "PrimaryControl") return m.filledIn.SelectedControl;
    if (location === "form" && value === "SelectedControl") return m.filledIn.PrimaryControl;
    return names[value] ?? value;
}

/** The same with the fixed values themselves. */
function parameterText(parameter: Parameter, location: BarLocation | null, m: Messages["parameters"]): string {
    const { element, value } = parameter;
    if (element === "CrmParameter") return parameterName(parameter, location, m);
    if (element === "StringParameter") return JSON.stringify(value);
    return element === "BoolParameter" && (value === "true" || value === "false") ? m.yesNo[value] : value;
}
export const parametersText = (parameters: Parameter[], location: BarLocation | null, m: Messages["parameters"]) =>
    parameters.map((each) => parameterText(each, location, m)).join(", ");

function plainText(check: Check, m: Messages["checks"]): ConditionText & Phrase {
    switch (check.kind) {
        case "formState":
            return { text: m.formStates[check.state] ?? check.state, kind: m.formState };
        case "selection":
            return { text: m.selection(check.minimum, check.maximum), kind: m.selectionKind };
        case "value":
            return { text: m.value(check.column, check.value), kind: m.valueKind };
        case "javascript":
            return { text: shortFunction(check.functionName), kind: m.script };
        case "privilege": {
            const kind = check.ofRecord ? m.recordPrivilegeKind : m.privilegeKind(check.table);
            return { text: m.privilege(m.privileges[check.privilege] ?? check.privilege, check.depth && m.depths[check.depth]), kind };
        }
        case "tableProperty":
            return { text: m.tableProperty(check.property, check.expected), kind: m.tableKind };
        case "tableName":
            return { text: m.tableName(check.name), kind: m.tableKind };
        case "relationship":
            return { text: m.relationships[check.type] ?? check.type, kind: m.selectionKind };
        case "app":
            return { text: m.app[check.asks], kind: m.appKind };
        case "feature":
            return { text: m.feature(check.name, check.expected), kind: m.appKind };
        case "anyOf":
            return { ...eitherOr(check.groups, m), kind: m.anyOf };
        case "other":
            return { text: check.name, kind: m.other };
        case "formula":
            return { text: m.formula, kind: m.other };
        case "unexplained":
            return { text: check.name, kind: m.unexplained };
    }
}

/** Several parts as one sentence. Brackets keep "and", "or" and "not" apart. */
function join(parts: Phrase[], by: "and" | "or", m: Messages["checks"]): Phrase {
    const [first, ...others] = parts;
    if (first && !others.length) return first;
    return { text: parts.map((part) => (part.by && part.by !== by ? `(${part.text})` : part.text)).join(m[by]), by };
}

function phraseOf(check: Check, m: Messages["checks"]): Phrase {
    if (check.kind === "formState" && check.state === "Create" && check.inverted) return { text: m.saved };
    const { text, by } = plainText(check, m);
    return check.inverted ? { text: m.not(by ? `(${text})` : text), by: "not" } : { text, by };
}

export const checkText = (check: Check, m: Messages["checks"]) => phraseOf(check, m).text;

const allOf = (checks: Check[], m: Messages["checks"]): Phrase => {
    const parts = checks.map((check) => phraseOf(check, m));
    return parts.length ? join(parts, "and", m) : { text: m.always };
};
const eitherOr = (groups: Check[][], m: Messages["checks"]): Phrase => {
    const parts = groups.map((group) => allOf(group, m));
    return parts.length ? join(parts, "or", m) : { text: m.never };
};

export function conditionText({ checks }: Condition, { checks: m }: Messages): ConditionText {
    const [first, ...others] = checks;
    return { text: allOf(checks, m).text, kind: first && !others.length ? plainText(first, m).kind : m.other };
}

/** What the user has open where a bar stands. */
export const screenAt = (location: BarLocation | null) => (location === "form" ? "form" : "view");

/** What a real record says to a condition. Null when that does not matter. */
export const recordText = (values: RecordValues, { checks: m }: Messages) =>
    values.size ? m.inRecord([...values].map(([column, { value }]) => m.value(column, value ?? "")).join(m.and)) : null;

/** What the window calls a table, or the whole app in the place of one. */
export const tableText = (table: Table, m: Messages) => (isWholeApp(table.name) ? m.start.wholeApp.name : table.displayName);

export function reasonText(reason: HiddenReason, m: Messages): string {
    switch (reason.kind) {
        case "condition":
            return m.reasons.unmet(conditionText(reason.condition, m).text);
        case "menu":
            return m.reasons.menu(reason.label);
        case "ignoresSelection":
        case "emptyMenu":
        case "hiddenForAll":
            return m.reasons[reason.kind];
    }
}

export function problemText(problem: RibbonProblem, { findings: m }: Messages): string {
    switch (problem.kind) {
        case "missing":
            return m.missing[problem.what](problem.id);
        case "duplicate":
            return m.duplicate(problem.id);
        case "tooEarly":
            return m.tooEarly(problem.place, problem.sequence);
        case "neededByTables":
            return m.neededByTables;
        case "unknownElement":
            return m.unknownElement(problem.element, problem.parent);
        case "arrangement":
            return m.arrangement(problem.element);
        case "unknownAttribute":
            return m.unknownAttribute(problem.element, problem.attribute);
        case "missingAttribute":
            return m.missingAttribute(problem.element, problem.attribute);
        case "badValue":
            return m.badValue(problem.element, problem.attribute, problem.value);
        case "strayText":
            return m.strayText(problem.element);
    }
}
