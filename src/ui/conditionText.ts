/** Rules in the words of the user. */
import type { Check, Condition } from "../core/ribbon/conditions";
import type { HiddenReason } from "../core/ribbon/preview";
import type { Messages } from "./i18n";

export interface ConditionText {
    text: string;
    /** What kind of rule it is, e.g. "Column value". */
    kind: string;
}

/** The last part of a function's name says what it does; the full name stands in the details. */
export const shortFunction = (name: string) => name.slice(name.lastIndexOf(".") + 1);

function plainText(check: Check, m: Messages["checks"]): ConditionText {
    switch (check.kind) {
        case "formState":
            return { text: m.formStates[check.state] ?? check.state, kind: m.formState };
        case "selection":
            return { text: m.selection(check.minimum, check.maximum), kind: m.selectionKind };
        case "value":
            return { text: m.value(check.column, check.value), kind: m.valueKind };
        case "javascript":
            return { text: shortFunction(check.functionName), kind: m.script };
        case "privilege":
            return { text: m.privilege(m.privileges[check.privilege] ?? check.privilege), kind: m.privilegeKind(check.table) };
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
            return { text: check.groups.map((group) => textOf(group, m)).join(m.or), kind: m.anyOf };
        case "other":
            return { text: check.name, kind: m.other };
        case "unexplained":
            return { text: check.name, kind: m.unexplained };
    }
}

const textOf = (checks: Check[], m: Messages["checks"]): string =>
    checks.map((check) => (check.inverted ? m.not(plainText(check, m).text) : plainText(check, m).text)).join(m.and) || m.always;

export function conditionText({ checks }: Condition, { checks: m }: Messages): ConditionText {
    const [first, ...others] = checks;
    return { text: textOf(checks, m), kind: first && !others.length ? plainText(first, m).kind : m.other };
}

export const reasonText = (reason: HiddenReason, m: Messages): string =>
    reason.kind === "condition" ? m.reasons.unmet(conditionText(reason.condition, m).text) : m.reasons.ignoresSelection;
