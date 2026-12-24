/**
 * What must be true for a command to be offered. Dataverse calls these rules: a display rule and an enable rule both
 * hide the button in today's app. The own ribbon stores them as XML, the data of the app as JSON; both end up here.
 */
import { elementsOf, type XmlElement } from "../xml/xml";

export interface Condition {
    type: "display" | "enable";
    id: string;
    /** All of them must hold. */
    checks: Check[];
}

/** A display and an enable rule may have the same id. */
export const conditionKey = ({ type, id }: Pick<Condition, "type" | "id">) => `${type}:${id}`;

/** Stands in for a rule that is named but not explained, so it never disappears silently. */
export const unknownRule = (name: string): Check => ({ kind: "other", name, inverted: false });

/** What a rule asks about the app itself. The answer is the same for everybody who works in a browser. */
type AppQuestion = "modernApp" | "oldClient" | "browser" | "outlook" | "online" | "offline" | "phone" | "notTablet" | "quickAction" | "oldPage";

/** In a subgrid the primary table is the one of the form around it, the selected table the one of the rows. */
type WhichTable = "primary" | "selected";

export type Check = { inverted: boolean } & (
    | { kind: "formState"; state: string }
    | { kind: "selection"; minimum: number; maximum: number | null }
    | { kind: "value"; column: string; value: string }
    | { kind: "javascript"; library: string; functionName: string }
    | { kind: "tableProperty"; of: WhichTable; property: string; expected: boolean }
    | { kind: "tableName"; of: WhichTable; name: string }
    | { kind: "privilege"; privilege: string; table: string | null }
    | { kind: "relationship"; type: string }
    | { kind: "app"; asks: AppQuestion }
    | { kind: "feature"; name: string; expected: boolean }
    | { kind: "anyOf"; groups: Check[][] }
    /** A rule the tool knows only by name. */
    | { kind: "other"; name: string }
);
type Question = Check extends infer Each ? (Each extends Check ? Omit<Each, "inverted"> : never) : never;

export const plainLibrary = (library: string) => library.replace(/^\$webresource:/i, "");

/** Rules about the client, by what they ask for. */
const CLIENTS: Record<string, AppQuestion> = { Modern: "modernApp", Refresh: "oldClient", Legacy: "oldClient", Web: "browser", Outlook: "outlook" };

function questionOfXml(rule: XmlElement): Question {
    const { name, attributes: a } = rule;
    const of = a.AppliesTo === "SelectedEntity" ? "selected" : "primary";
    const app = (asks: AppQuestion | undefined): Question => (asks ? { kind: "app", asks } : { kind: "other", name });
    switch (name) {
        case "OrRule":
            return { kind: "anyOf", groups: elementsOf(rule).map(checksOfXml) };
        case "FormStateRule":
            return { kind: "formState", state: a.State ?? "" };
        case "SelectionCountRule":
            return { kind: "selection", minimum: Number(a.Minimum ?? 0), maximum: a.Maximum === undefined ? null : Number(a.Maximum) };
        case "ValueRule":
            return { kind: "value", column: a.Field ?? "", value: a.Value ?? "" };
        case "CustomRule":
            return { kind: "javascript", library: plainLibrary(a.Library ?? ""), functionName: a.FunctionName ?? "" };
        case "EntityPropertyRule":
            return { kind: "tableProperty", of, property: a.PropertyName ?? "", expected: a.PropertyValue !== "false" };
        case "EntityRule":
            return a.EntityName ? { kind: "tableName", of, name: a.EntityName } : { kind: "other", name };
        case "EntityPrivilegeRule":
        case "RecordPrivilegeRule":
            return { kind: "privilege", privilege: a.PrivilegeType ?? "", table: a.EntityName ?? null };
        case "MiscellaneousPrivilegeRule":
            return { kind: "privilege", privilege: a.PrivilegeName ?? "", table: null };
        case "RelationshipTypeRule":
            return { kind: "relationship", type: a.RelationshipType ?? "" };
        case "CommandClientTypeRule":
        case "CrmClientTypeRule":
        case "OutlookRenderTypeRule":
            return app(CLIENTS[a.Type ?? ""]);
        case "CrmOfflineAccessStateRule":
            return app(a.State === "Offline" ? "offline" : "online");
        case "HideForTabletExperienceRule":
            return app("notTablet");
        case "FeatureControlRule":
            return { kind: "feature", name: a.FeatureControlBit ?? "", expected: a.ExpectedValue !== "false" };
        case "PageRule":
            return app("oldPage");
        default:
            return { kind: "other", name };
    }
}

/** The rules inside a DisplayRule, an EnableRule or a branch of an OrRule. */
export const checksOfXml = (element: XmlElement): Check[] =>
    elementsOf(element).map((rule) => ({ ...questionOfXml(rule), inverted: rule.attributes.InvertResult === "true" }));

/** A rule in the data of the app. Which fields it has depends on its type. */
export interface RawRule {
    /** Missing for the rule that hides a button on tablets. */
    __type?: string;
    InvertResult: boolean;
    OrGroups?: Array<{ Rules: RawRule[] }>;
    [field: string]: unknown;
}

/** The only rule without a type name. */
const HIDE_ON_TABLETS = 27;

/** The app data has numbers where the ribbon has names. The meanings were read off Microsoft's own rules. */
const FORM_STATES = ["", "Create", "Existing", "ReadOnly", "Disabled"];
const PRIVILEGES: Record<number, string> = { 1: "Create", 2: "Read", 4: "Write", 8: "Delete", 16: "Assign", 32: "Share", 64: "Append", 128: "AppendTo" };
const RELATIONSHIPS = ["NoRelationship", "OneToMany", "ManyToMany"];
const TABLE_PROPERTIES: Record<number, string> = {
    2: "WorksWithQueue",
    4: "HasStateCode",
    5: "GridFiltersEnabled",
    6: "IsConnectionsEnabled",
    8: "IsActivity",
    11: "HasActivities",
    16: "IsBusinessProcessEnabled",
    18: "IsBPFEntity",
};
/** By type and the one field that says what it asks. */
const APP_RULES: Record<string, { field: string; asks: Record<number, AppQuestion> }> = {
    CommandClientType: { field: "ClientType", asks: { 1: "modernApp", 2: "oldClient", 3: "oldClient" } },
    Client: { field: "ClientType", asks: { 1: "browser", 2: "outlook" } },
    OutlookRenderType: { field: "RenderType", asks: { 1: "browser", 2: "outlook" } },
    OfflineAccessState: { field: "OfflineAccessState", asks: { 1: "online", 2: "offline" } },
    DeviceType: { field: "Type", asks: { 1: "phone" } },
    ContextType: { field: "ContextType", asks: { 2: "quickAction" } },
};

function questionOfApp(rule: RawRule): Question {
    const name = /^(\w+)RulePart/.exec(rule.__type ?? "")?.[1] ?? "";
    const text = (field: string) => (typeof rule[field] === "string" ? rule[field] : "");
    const number = (field: string) => Number(rule[field]);
    const of = rule.AppliesTo === 2 ? "selected" : "primary";
    const other: Question = { kind: "other", name: name || `Rule ${String(rule.RuleType)}` };
    switch (name) {
        case "":
            return rule.RuleType === HIDE_ON_TABLETS ? { kind: "app", asks: "notTablet" } : other;
        case "OrBlock":
            return { kind: "anyOf", groups: (rule.OrGroups ?? []).map((group) => checksOfApp(group.Rules)) };
        case "FormState":
            return { kind: "formState", state: FORM_STATES[number("FormState")] ?? "" };
        case "SelectionCount":
            return { kind: "selection", minimum: number("Minimum"), maximum: number("Maximum") < 0 ? null : number("Maximum") };
        case "Value":
            return { kind: "value", column: text("Field"), value: text("Value") };
        case "JavaScript":
            return { kind: "javascript", library: plainLibrary(text("Library")), functionName: text("FunctionName") };
        case "EntityProperty": {
            const property = TABLE_PROPERTIES[number("PropertyName")];
            return property ? { kind: "tableProperty", of, property, expected: rule.PropertyValue !== false } : other;
        }
        case "Entity":
            return text("EntityLogicalName") ? { kind: "tableName", of, name: text("EntityLogicalName") } : other;
        case "Privilege":
            return { kind: "privilege", privilege: PRIVILEGES[number("PrivilegeType")] ?? "", table: text("EntityLogicalName") || null };
        case "MiscellaneousPrivilege":
            return { kind: "privilege", privilege: text("PrivilegeName"), table: null };
        case "RelationshipType":
            return typeof rule.RelationshipType === "number" ? { kind: "relationship", type: RELATIONSHIPS[rule.RelationshipType] ?? "" } : other;
        case "FeatureControl":
            return { kind: "feature", name: text("FeatureControlBit"), expected: rule.ExpectedValue !== false };
        case "Page":
            return { kind: "app", asks: "oldPage" };
        default: {
            const asks = APP_RULES[name]?.asks[number(APP_RULES[name].field)];
            return asks ? { kind: "app", asks } : other;
        }
    }
}

export const checksOfApp = (rules: RawRule[]): Check[] => rules.map((rule) => ({ ...questionOfApp(rule), inverted: rule.InvertResult }));
