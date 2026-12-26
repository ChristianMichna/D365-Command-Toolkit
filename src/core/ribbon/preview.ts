/**
 * What the app would show of a bar in a given situation, and why a button is missing. Tested against the real app: see
 * tests/integration/preview.test.ts.
 */
import type { RecordValues } from "../records";
import { privilegeKey, type Rights } from "../rights";
import { isNowhere, type Screen } from "../screens";
import type { Table, TableTrait } from "../solutions";
import { shownIn, type AppBar, type BarControl } from "./appBar";
import { conditionKey, DEPTHS, type Check, type Condition } from "./conditions";
import type { BarLocation } from "./location";

export type Situation = {
    /** Those of the record on the form or of the selected row. Without them the tool takes every rule about a value as met. */
    values?: RecordValues;
    /** The forms or views the user may have open. */
    screens?: Screen[];
    /** What the user may do. Without them the tool takes every rule about a privilege as met. */
    rights?: Rights;
} & (
    | { location: Extract<BarLocation, "form">; record: "new" | "existing" | "inactive" }
    | { location: Extract<BarLocation, "view" | "subgrid">; selectedRows: number }
    /** On whatever page the user is. */
    | { location: Extract<BarLocation, "top"> }
);

/** The bar at the very top never gets to know about a selection. */
const selectedIn = (situation: Situation) => ("selectedRows" in situation ? situation.selectedRows : 0);

/** The situation with one real record: open on the form, or selected in the view. */
export const situationWith = (location: "form" | "view", values: RecordValues): Situation =>
    location === "form"
        ? { location, record: (values.get("statecode")?.value ?? "0") === "0" ? "existing" : "inactive", values }
        : { location, selectedRows: 1, values };

export type HiddenReason =
    | { kind: "condition"; condition: Condition }
    /** With a selected row, the app hides every command that has no rule about the selection. */
    | { kind: "ignoresSelection" }
    /** It sits in a menu that is not visible. */
    | { kind: "menu"; label: string }
    /** The app shows no menu without entries. */
    | { kind: "emptyMenu" }
    /** The own ribbon hides it. */
    | { kind: "hiddenForAll" };

export type Visibility = { visible: true } | { visible: false; reason: HiddenReason };

export interface PreviewButton {
    control: BarControl;
    visibility: Visibility;
}

/** "assumed": it depends on the user, the record or a script, so the tool takes it as met. */
export type Answer = "yes" | "no" | "assumed";
const known = (holds: boolean): Answer => (holds ? "yes" : "no");

const FORM_STATE = { new: "Create", existing: "Existing", inactive: "Disabled" };

const APP_ANSWERS = {
    modernApp: true,
    browser: true,
    online: true,
    notTablet: true,
    oldClient: false,
    outlook: false,
    offline: false,
    phone: false,
    quickAction: false,
    oldPage: false,
};

const TRAIT_OF_PROPERTY: Record<string, TableTrait> = {
    HasActivities: "HasActivities",
    IsActivity: "IsActivity",
    IsBPFEntity: "IsBPFEntity",
    IsBusinessProcessEnabled: "IsBusinessProcessEnabled",
    IsConnectionsEnabled: "IsConnectionsEnabled",
    WorksWithQueue: "IsValidForQueue",
};

/**
 * Scripts and features of Microsoft that said no in the real app. Without them the preview would show buttons that are
 * normally not there. They only touch Microsoft's buttons, and a table with the feature in use may differ.
 */
const USUALLY_NO = new Set([
    "XrmCore.Rules.Enabled.neverEnabled",
    "XrmCore.Rules.Dashboard.isDashboardPage",
    "XrmCore.Commands.Share.showLegacyShareAndEmailALink",
    "XrmCore.Rules.Hierarchy.IsFormHierarchyEnabled",
    "XrmCore.Rules.Hierarchy.IsRecordHierarchyEnabled",
    "AppCommon.RibbonRules.isPdfCommandEnabled",
    "AppCommon.DialogActions.showShareSecuredFieldsButton",
    "isAppCopilotEnabled",
    "USD.IsAssociatedWithConfiguration",
    "Activities.TeamsChatCommands.IsTeamsChatButtonVisible",
    "FCB.EnableFlowSubMenuUCI",
    "FCB.ShowAiBuilderCommandInUCI",
]);
/** Scripts of the old web client. The app does not load them. */
const OLD_CLIENT_LIBRARY = "/_static/";

/** Keeps its place next to a selection although it has no rule about it. */
const EMAIL_A_LINK = "Mscrm.SendShortcutSelected.AlwaysEnabled";

const allOf = (answers: Answer[]): Answer => (answers.includes("no") ? "no" : answers.includes("assumed") ? "assumed" : "yes");
const anyOf = (answers: Answer[]): Answer => (answers.includes("yes") ? "yes" : answers.includes("assumed") ? "assumed" : "no");

function valueAnswer({ column, value, orUnknown, inverted }: Extract<Check, { kind: "value" }>, { values, screens = [] }: Situation): Answer {
    if (isNowhere(column, screens)) return known(orUnknown);
    const found = values?.get(column);
    if (!found) return "assumed";
    // The app takes an empty column for one without an answer, unless the rule asks for that.
    if (found.value === null && value !== "") return known(orUnknown);
    // Nobody has seen yet how the app reads another way to write a choice, such as "true".
    if (value !== "" && found.choices && !found.choices.includes(value)) return "assumed";
    return known(((found.value ?? "") === value) !== inverted);
}

function privilegeAnswer(check: Extract<Check, { kind: "privilege" }>, { rights }: Situation, table: Table): Answer {
    if (!rights) return "assumed";
    if (check.ofRecord) return known(rights.onRecord.has(check.privilege));
    const depth = rights.depths.get(privilegeKey(check, table.name));
    if (depth === undefined) return "assumed";
    if (depth === null) return "no";
    // Dataverse says "Basic" for whatever comes from a team, however far it goes.
    return DEPTHS.indexOf(depth) < DEPTHS.indexOf(check.depth ?? "Basic") ? "assumed" : "yes";
}

function answer(check: Check, situation: Situation, table: Table): Answer {
    if (check.kind === "value") return valueAnswer(check, situation);
    const plain = plainAnswer(check, situation, table);
    if (!check.inverted || plain === "assumed") return plain;
    return plain === "yes" ? "no" : "yes";
}

function plainAnswer(check: Exclude<Check, { kind: "value" }>, situation: Situation, table: Table): Answer {
    // At the very top it is the table of the page.
    const isTableOpen = situation.location === "top" || (situation.location === "subgrid" && "of" in check && check.of === "primary");
    switch (check.kind) {
        case "anyOf":
            return anyOf(check.groups.map((group) => allOf(group.map((each) => answer(each, situation, table)))));
        case "formState":
            if (situation.location === "subgrid" || situation.location === "top") return "assumed";
            return known(situation.location === "form" && check.state === FORM_STATE[situation.record]);
        case "selection": {
            const count = selectedIn(situation);
            return known(count >= check.minimum && count <= (check.maximum ?? Infinity));
        }
        case "tableProperty": {
            const trait = TRAIT_OF_PROPERTY[check.property];
            return trait && !isTableOpen ? known(table.traits.includes(trait) === check.expected) : "assumed";
        }
        case "tableName":
            return isTableOpen ? "assumed" : known(check.name === table.name);
        case "relationship":
            if (situation.location === "subgrid" && check.type !== "NoRelationship") return "assumed";
            return known(situation.location !== "subgrid" && check.type === "NoRelationship");
        case "app":
            return known(APP_ANSWERS[check.asks]);
        case "javascript":
            return check.library.startsWith(OLD_CLIENT_LIBRARY) || USUALLY_NO.has(check.functionName) ? "no" : "assumed";
        case "feature":
            return USUALLY_NO.has(check.name) ? known(!check.expected) : "assumed";
        case "privilege":
            return privilegeAnswer(check, situation, table);
        case "other":
        case "formula":
        case "unexplained":
            return "assumed";
    }
}

/** An unexplained rule might ask for it, so the tool must not claim the opposite. */
const mayAskForSelection = (check: Check): boolean =>
    check.kind === "selection" ||
    check.kind === "unexplained" ||
    check.kind === "formula" ||
    (check.kind === "anyOf" && check.groups.some((group) => group.some(mayAskForSelection)));

/** `answeredNo` holds the keys of the assumed conditions the user takes as not met. It never overrules what the tool knows. */
export function answerTo(condition: Condition, table: Table, situation: Situation, answeredNo: ReadonlySet<string>): Answer {
    const result = allOf(condition.checks.map((check) => answer(check, situation, table)));
    return result === "assumed" && answeredNo.has(conditionKey(condition)) ? "no" : result;
}

/**
 * Whether a control has a rule about the selection, met or not. With a selected row the app hides every one without. It keeps a menu
 * when one of its entries has such a rule.
 */
const mindsSelection = ({ command, conditions, menu }: Previewed): boolean =>
    command === EMAIL_A_LINK || conditions.some(({ checks }) => checks.some(mayAskForSelection)) || shownIn({ menu }).some(mindsSelection);

export type Previewed = Pick<BarControl, "command" | "conditions" | "menu" | "isHidden">;

export function visibilityOf(control: Previewed, table: Table, situation: Situation, answeredNo: ReadonlySet<string>): Visibility {
    if (control.isHidden) return { visible: false, reason: { kind: "hiddenForAll" } };
    const unmet = control.conditions.find((condition) => answerTo(condition, table, situation, answeredNo) === "no");
    if (unmet) return { visible: false, reason: { kind: "condition", condition: unmet } };
    const hasSelection = selectedIn(situation) > 0;
    if (control.menu?.length && !shownIn(control).length) return { visible: false, reason: { kind: "emptyMenu" } };
    if (hasSelection && !mindsSelection(control)) return { visible: false, reason: { kind: "ignoresSelection" } };
    return { visible: true };
}

/** Buttons of a bar, or entries of a menu, as the app would show them. */
export const previewOf = (controls: BarControl[], table: Table, situation: Situation, answeredNo: ReadonlySet<string>): PreviewButton[] =>
    controls.map((control) => ({ control, visibility: visibilityOf(control, table, situation, answeredNo) }));

/** Every button of the bar in the order of the app. The entries of the menus are not among them. */
export const previewBar = (bar: AppBar, table: Table, situation: Situation, answeredNo: ReadonlySet<string>): PreviewButton[] =>
    previewOf(
        bar.groups.flatMap(({ list }) => list.controls),
        table,
        situation,
        answeredNo,
    );
