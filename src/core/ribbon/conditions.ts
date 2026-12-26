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

/** Rules of the old client. Dataverse keeps every button with one of them from the app; an own rule that asks for the same does not. */
const OLD_CLIENT_RULES = new Set(["Mscrm.HideOnModern", "Mscrm.HideOnCommandBar"]);
export const isOldClientRule = ({ type, id }: Pick<Condition, "type" | "id">) => type === "display" && OLD_CLIENT_RULES.has(id);

/** Stands in for a rule that is named but not explained, so it never disappears silently. */
export const unknownRule = (name: string): Check => ({ kind: "unexplained", name, inverted: false });

/** What a rule asks about the app itself. The answer is the same for everybody who works in a browser. */
type AppQuestion = "modernApp" | "oldClient" | "browser" | "outlook" | "online" | "offline" | "phone" | "notTablet" | "quickAction" | "oldPage";

/** In a subgrid the primary table is the one of the form around it, the selected table the one of the rows. */
type WhichTable = "primary" | "selected";

export type Check = { inverted: boolean } & (
    | { kind: "formState"; state: string }
    | { kind: "selection"; minimum: number; maximum: number | null }
    /**
     * `orUnknown`: it also holds while the app does not know the answer. A column may be empty or not on the form, and a function may fail
     * or return nothing.
     */
    | { kind: "value"; column: string; value: string; orUnknown: boolean }
    | { kind: "javascript"; library: string; functionName: string; orUnknown: boolean }
    | { kind: "tableProperty"; of: WhichTable; property: string; expected: boolean }
    | { kind: "tableName"; of: WhichTable; name: string }
    /**
     * `depth`: how far it has to go, where the own records of the user are not enough. `ofRecord`: the user must have it on the very record,
     * and not just on some of the table.
     */
    | { kind: "privilege"; privilege: string; table: string | null; depth?: Depth; ofRecord?: true }
    | { kind: "relationship"; type: string }
    | { kind: "app"; asks: AppQuestion }
    | { kind: "feature"; name: string; expected: boolean }
    | { kind: "anyOf"; groups: Check[][] }
    /** A kind of rule the tool cannot judge. */
    | { kind: "other"; name: string }
    /** The formula of a modern command. */
    | { kind: "formula" }
    /** A rule that is only named; what it asks for is not known here. */
    | { kind: "unexplained"; name: string }
);
export type Question = Check extends infer Each ? (Each extends Check ? Omit<Each, "inverted"> : never) : never;

/** The name behind "$webresource:". */
export const webResourceName = (reference: string) => reference.replace(/^\$webresource:/i, "");

/** How a rule or click names its file. One that starts with a slash is a file of the old client; no web resource has such a name. */
export const libraryReference = (library: string) => (library.startsWith("/") ? library : `$webresource:${library}`);

/** The functions behind some checks, also those inside an either-or. */
export const scriptsIn = (checks: Check[]): Array<Extract<Check, { kind: "javascript" }>> =>
    checks.flatMap((check) => (check.kind === "javascript" ? [check] : check.kind === "anyOf" ? check.groups.flatMap(scriptsIn) : []));

/** The id behind "$LocLabels:", or null for any other text. The app takes this prefix in any case. */
export const labelIdOf = (text: string) => /^\$LocLabels:(.*)$/is.exec(text)?.[1] ?? null;

/** Rules about the client, by what they ask for. */
const CLIENTS: Record<string, AppQuestion> = { Modern: "modernApp", Refresh: "oldClient", Legacy: "oldClient", Web: "browser", Outlook: "outlook" };

/** XML writes a yes as "true" or "1". */
export const isOn = (value: string | undefined, otherwise: boolean) => (value === undefined ? otherwise : value === "true" || value === "1");

export const isInverted = ({ InvertResult }: XmlElement["attributes"]) => isOn(InvertResult, false);
/** Whether a rule without an answer is met. The app takes `Default` for the answer, yes where it is missing, and then inverts it like any other. */
export const isMetUnknown = (attributes: XmlElement["attributes"]) => isOn(attributes.Default, true) !== isInverted(attributes);

const reaching = (depth: Depth | undefined) => (depth && depth !== "Basic" ? { depth } : {});
/** The app gets a rule about the record and one about its table without a depth as the same, so for the tool they are the same too. */
const privilegeQuestion = (privilege: string, table: string | undefined, depth: Depth | undefined): Question =>
    !table && !depth
        ? { kind: "privilege", privilege, table: null, ofRecord: true }
        : { kind: "privilege", privilege, table: table || null, ...reaching(depth) };

function questionOfXml(rule: XmlElement): Question {
    const { name, attributes: a } = rule;
    const of = a.AppliesTo === "SelectedEntity" ? "selected" : "primary";
    const other: Question = { kind: "other", name };
    const app = (asks: AppQuestion | undefined): Question => (asks ? { kind: "app", asks } : other);
    const orUnknown = isMetUnknown(a);
    const depth = DEPTHS.find((each) => each === a.PrivilegeDepth);
    switch (name) {
        case "OrRule":
            return { kind: "anyOf", groups: elementsOf(rule).map(checksOfXml) };
        case "FormStateRule":
            return a.State && FORM_STATES.includes(a.State) ? { kind: "formState", state: a.State } : other;
        case "SelectionCountRule":
            return { kind: "selection", minimum: Number(a.Minimum ?? 0), maximum: a.Maximum === undefined ? null : Number(a.Maximum) };
        case "ValueRule":
            return { kind: "value", column: a.Field ?? "", value: a.Value ?? "", orUnknown };
        case "CustomRule":
            return { kind: "javascript", library: webResourceName(a.Library ?? ""), functionName: a.FunctionName ?? "", orUnknown };
        case "EntityPropertyRule":
            return { kind: "tableProperty", of, property: a.PropertyName ?? "", expected: isOn(a.PropertyValue, true) };
        case "EntityRule":
            // With a context it asks for more than the table.
            return a.EntityName && !a.Context ? { kind: "tableName", of, name: a.EntityName } : other;
        case "EntityPrivilegeRule":
        case "RecordPrivilegeRule":
            return a.PrivilegeType ? privilegeQuestion(a.PrivilegeType, a.EntityName, depth) : other;
        case "MiscellaneousPrivilegeRule":
            return { kind: "privilege", privilege: a.PrivilegeName ?? "", table: null, ...reaching(depth) };
        case "RelationshipTypeRule":
            return a.RelationshipType ? { kind: "relationship", type: a.RelationshipType } : other;
        case "CommandClientTypeRule":
        case "CrmClientTypeRule":
        case "OutlookRenderTypeRule":
            return app(CLIENTS[a.Type ?? ""]);
        case "CrmOfflineAccessStateRule":
            return app(a.State === "Offline" ? "offline" : "online");
        case "HideForTabletExperienceRule":
            return app("notTablet");
        case "FeatureControlRule":
            return { kind: "feature", name: a.FeatureControlBit ?? "", expected: isOn(a.ExpectedValue, true) };
        case "PageRule":
            return app("oldPage");
        default:
            return other;
    }
}

/** Holds a rule of a modern command the way Dataverse keeps it: as in the data of the app. No ribbon has this element. */
export const APP_RULE = { name: "AppRule", content: "json" };

/** The rules inside a DisplayRule, an EnableRule or a branch of an OrRule. */
export const checksOfXml = (element: XmlElement): Check[] =>
    elementsOf(element).flatMap((rule) => {
        if (rule.name === APP_RULE.name) return checksOfApp([JSON.parse(rule.attributes[APP_RULE.content] ?? "") as RawRule]);
        return { ...questionOfXml(rule), inverted: isInverted(rule.attributes) };
    });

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
export const FORM_STATES = ["Create", "Existing", "ReadOnly", "Disabled"];
/** Each has the number 2 to the power of its place. */
export const PRIVILEGES = ["Create", "Read", "Write", "Delete", "Assign", "Share", "Append", "AppendTo"];
/** How far a privilege goes: to the records of the user, those of the business unit, also of the ones below, or to all. */
export const DEPTHS = ["Basic", "Local", "Deep", "Global"] as const;
export type Depth = (typeof DEPTHS)[number];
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
    /** Null means that the rule does not ask for it, which is not the same as 0. */
    const number = (field: string) => (typeof rule[field] === "number" ? rule[field] : NaN);
    const of = rule.AppliesTo === 2 ? "selected" : "primary";
    const orUnknown = (rule.DefaultValue !== false) !== rule.InvertResult;
    const other: Question = { kind: "other", name: name || `Rule ${String(rule.RuleType)}` };
    switch (name) {
        case "":
            return rule.RuleType === HIDE_ON_TABLETS ? { kind: "app", asks: "notTablet" } : other;
        case "OrBlock":
            return { kind: "anyOf", groups: (rule.OrGroups ?? []).map((group) => checksOfApp(group.Rules)) };
        case "FormState": {
            const state = FORM_STATES[number("FormState") - 1];
            return state ? { kind: "formState", state } : other;
        }
        case "SelectionCount":
            return { kind: "selection", minimum: number("Minimum"), maximum: number("Maximum") < 0 ? null : number("Maximum") };
        case "Value":
            return { kind: "value", column: text("Field"), value: text("Value"), orUnknown };
        case "JavaScript":
            return { kind: "javascript", library: webResourceName(text("Library")), functionName: text("FunctionName"), orUnknown };
        case "EntityProperty": {
            const property = TABLE_PROPERTIES[number("PropertyName")];
            return property ? { kind: "tableProperty", of, property, expected: rule.PropertyValue !== false } : other;
        }
        case "Entity":
            return text("EntityLogicalName") && !text("EntityContextName") ? { kind: "tableName", of, name: text("EntityLogicalName") } : other;
        case "Privilege": {
            const privilege = PRIVILEGES[Math.log2(number("PrivilegeType"))];
            return privilege ? privilegeQuestion(privilege, text("EntityLogicalName"), DEPTHS[number("PrivilegeDepth")]) : other;
        }
        case "MiscellaneousPrivilege":
            return { kind: "privilege", privilege: text("PrivilegeName"), table: null, ...reaching(DEPTHS[number("PrivilegeDepth")]) };
        case "RelationshipType": {
            const type = RELATIONSHIPS[number("RelationshipType")];
            return type ? { kind: "relationship", type } : other;
        }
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
