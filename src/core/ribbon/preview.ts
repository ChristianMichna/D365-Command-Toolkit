/**
 * What the app would show of a bar in a given situation, and why a button is missing. Tested against the real app: see
 * tests/integration/preview.test.ts.
 */
import type { Table, TableTrait } from "../solutions";
import type { AppBar, BarControl } from "./appBar";
import { conditionKey, type Check, type Condition } from "./conditions";
import type { BarLocation } from "./location";

export type Situation =
    { location: Extract<BarLocation, "form">; record: "new" | "existing" | "inactive" } | { location: Exclude<BarLocation, "form">; selectedRows: number };

type HiddenReason =
    | { kind: "condition"; condition: Condition }
    /** With a selected row, the app hides every command that has no rule about the selection. */
    | { kind: "ignoresSelection" };

type Visibility = { visible: true; /** The conditions the tool cannot check. */ assumed: Condition[] } | { visible: false; reason: HiddenReason };

export interface PreviewButton {
    control: BarControl;
    visibility: Visibility;
}

/** "assumed": it depends on the user, the record or a script, so the tool takes it as met. */
type Answer = "yes" | "no" | "assumed";
const known = (holds: boolean): Answer => (holds ? "yes" : "no");

const FORM_STATE = { new: "Create", existing: "Existing", inactive: "Disabled" };

const APP_ANSWERS = {
    ...{ modernApp: true, browser: true, online: true, notTablet: true },
    ...{ oldClient: false, outlook: false, offline: false, phone: false, quickAction: false, oldPage: false },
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
    "USD.IsAssociatedWithConfiguration",
    "FCB.EnableFlowSubMenuUCI",
    "FCB.ShowAiBuilderCommandInUCI",
]);
/** Scripts of the old web client. The app does not load them. */
const OLD_CLIENT_LIBRARY = "/_static/";

/** Keeps its place next to a selection although it has no rule about it. */
const EMAIL_A_LINK = "Mscrm.SendShortcutSelected.AlwaysEnabled";

const allOf = (answers: Answer[]): Answer => (answers.includes("no") ? "no" : answers.includes("assumed") ? "assumed" : "yes");
const anyOf = (answers: Answer[]): Answer => (answers.includes("yes") ? "yes" : answers.includes("assumed") ? "assumed" : "no");

function answer(check: Check, situation: Situation, table: Table): Answer {
    const plain = plainAnswer(check, situation, table);
    if (!check.inverted || plain === "assumed") return plain;
    return plain === "yes" ? "no" : "yes";
}

function plainAnswer(check: Check, situation: Situation, table: Table): Answer {
    const aboutParent = situation.location === "subgrid" && "of" in check && check.of === "primary";
    switch (check.kind) {
        case "anyOf":
            return anyOf(check.groups.map((group) => allOf(group.map((each) => answer(each, situation, table)))));
        case "formState":
            if (situation.location === "subgrid") return "assumed";
            return known(situation.location === "form" && check.state === FORM_STATE[situation.record]);
        case "selection": {
            const count = situation.location === "form" ? 0 : situation.selectedRows;
            return known(count >= check.minimum && count <= (check.maximum ?? Infinity));
        }
        case "tableProperty": {
            const trait = TRAIT_OF_PROPERTY[check.property];
            return trait && !aboutParent ? known(table.traits.includes(trait) === check.expected) : "assumed";
        }
        case "tableName":
            return aboutParent ? "assumed" : known(check.name === table.name);
        case "relationship":
            if (situation.location === "subgrid" && check.type !== "NoRelationship") return "assumed";
            return known(situation.location !== "subgrid" && check.type === "NoRelationship");
        case "app":
            return known(APP_ANSWERS[check.asks]);
        case "javascript":
            return check.library.startsWith(OLD_CLIENT_LIBRARY) || USUALLY_NO.has(check.functionName) ? "no" : "assumed";
        case "feature":
            return USUALLY_NO.has(check.name) ? known(!check.expected) : "assumed";
        case "value":
        case "privilege":
        case "other":
            return "assumed";
    }
}

const asksForSelection = (check: Check): boolean =>
    check.kind === "selection" || (check.kind === "anyOf" && check.groups.some((group) => group.some(asksForSelection)));

function visibilityOf(control: BarControl, table: Table, situation: Situation, answeredNo: ReadonlySet<string>): Visibility {
    const assumed: Condition[] = [];
    for (const condition of control.conditions) {
        const result = allOf(condition.checks.map((check) => answer(check, situation, table)));
        if (result === "no" || (result === "assumed" && answeredNo.has(conditionKey(condition))))
            return { visible: false, reason: { kind: "condition", condition } };
        if (result === "assumed") assumed.push(condition);
    }
    const hasSelection = situation.location !== "form" && situation.selectedRows > 0;
    const minds = control.command === EMAIL_A_LINK || control.conditions.some((condition) => condition.checks.some(asksForSelection));
    return hasSelection && !minds ? { visible: false, reason: { kind: "ignoresSelection" } } : { visible: true, assumed };
}

/** Every button of the bar in the order of the app. `answeredNo` holds the keys of assumed conditions the user takes as not met. */
export function previewBar(bar: AppBar, table: Table, situation: Situation, answeredNo: ReadonlySet<string> = new Set()): PreviewButton[] {
    const controls = bar.groups.flatMap((group) => group.controls);
    return controls.map((control) => ({ control, visibility: visibilityOf(control, table, situation, answeredNo) }));
}
