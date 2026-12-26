/** The rows of modern commands in the in-memory Dataverse: what it takes, what it refuses and what the app gets. Measured on a real environment. */
import type { RowRequest } from "../../core/ports";
import { ROW_CONTEXTS } from "../../core/ribbon/location";
import { HAS_RULE, TEXT_COLUMNS } from "../../core/ribbon/modernParts";
import type { ModernMetadata, RawAppAction } from "../../core/ribbon/modernProof";
import type { FakeWorld } from "./fakeDataverseClient";

type Row = Record<string, unknown>;
const KEYS: Record<string, string> = {
    appactions: "appactionid",
    appactionrules: "appactionruleid",
    webresourceset: "webresourceid",
    appmodules: "appmoduleid",
    entities: "MetadataId",
};
const GROUP = 3;

const rulesOf = (row: Row) => (row[HAS_RULE] ?? []) as Row[];
const text = (value: unknown) => (typeof value === "string" ? value : "");
const nameOf = (row: unknown) => (row as { uniquename?: string } | null)?.uniquename;

/** A rule with the commands that go by it. The rows only have it the other way round. */
export const withUsers = ({ tables }: FakeWorld, rule: Row): Row => ({
    ...rule,
    [HAS_RULE]: (tables.appactions ?? []).filter((each) => rulesOf(each).some(({ uniquename }) => uniquename === rule.uniquename)),
});

/** Works off the requests on a copy, so that nothing of it stays when one is refused. */
export function transact(world: FakeWorld, requests: RowRequest[], act: (name: string, parameters: Row) => void) {
    const before = structuredClone(world.tables);
    try {
        for (const request of requests) apply(world, request, act);
        const rules = new Map((world.tables.appactionrules ?? []).map((rule) => [rule.uniquename, rule]));
        for (const row of world.tables.appactions ?? []) row[HAS_RULE] = rulesOf(row).map((rule) => rules.get(rule.uniquename) ?? rule);
    } catch (error) {
        world.tables = before;
        throw error;
    }
}

/** Where a row of the fake keeps its texts in all languages. Its columns have those of the user. */
const TEXTS = "texts by language";
const textsOf = (row: Row) => (row[TEXTS] ?? {}) as Record<string, Record<string, string>>;

/** What `RetrieveLocLabels` answers. A row that only has its columns was made in the language of the environment. */
export function locLabels({ tables, baseLanguage }: FakeWorld, id: string, column: string) {
    const row = tables.appactions?.find(({ appactionid }) => appactionid === id);
    if (!row || !(Object.values(TEXT_COLUMNS) as string[]).includes(column)) throw new Error(`The fake has no text ${column} of ${id}.`);
    const texts = textsOf(row)[column] ?? (row[column] ? { [baseLanguage]: text(row[column]) } : {});
    return { Label: { LocalizedLabels: Object.entries(texts).map(([language, Label]) => ({ Label, LanguageCode: Number(language) })) } };
}

/** The new texts stand beside those of the languages it does not name. */
function setLocLabels(world: FakeWorld, { EntityMoniker, AttributeName, Labels }: Row) {
    const { appactionid } = EntityMoniker as { appactionid: string };
    const column = String(AttributeName);
    const old = locLabels(world, appactionid, column).Label.LocalizedLabels;
    // A language that is not installed gets nothing, and nobody hears of it.
    const wanted = (Labels as typeof old).filter(({ LanguageCode }) => world.languages.includes(LanguageCode));
    const texts = Object.fromEntries([...old, ...wanted].map(({ LanguageCode, Label }) => [LanguageCode, Label]));
    if (!texts[world.baseLanguage]) throw new Error(`The label for base language code ${world.baseLanguage} is not set.`);
    const row = world.tables.appactions?.find((each) => each.appactionid === appactionid);
    if (row) Object.assign(row, { [TEXTS]: { ...textsOf(row), [column]: texts }, [column]: texts[world.userLanguage] ?? texts[world.baseLanguage] });
}

/** A column that is written changes the text in the language of the user. An empty one takes it away in all of them. */
function withWrittenTexts({ userLanguage }: FakeWorld, row: Row, written: string[]) {
    const texts = Object.entries(textsOf(row)).flatMap(([column, titles]) => {
        if (!written.includes(column)) return [[column, titles]];
        return row[column] ? [[column, { ...titles, [userLanguage]: text(row[column]) }]] : [];
    });
    if (row[TEXTS]) row[TEXTS] = Object.fromEntries(texts);
}

function apply(world: FakeWorld, { method, url, body = {} }: RowRequest, act: (name: string, parameters: Row) => void) {
    const { tables } = world;
    const rowAt = (address: string): Row => {
        const [, set = "", id] = /^\/?(\w+)\(([0-9a-f-]{36})\)$/.exec(address) ?? [];
        const rows = tables[set === "entities" ? "EntityDefinitions" : set];
        const row = rows?.find((each) => each[KEYS[set] ?? ""] === id);
        if (!row) throw new Error(`${address} does not exist.`);
        return row;
    };
    const [, command = "", rule] = /^(.*)\/appaction_appactionrule_classicrules(?:\((.*)\))?\/\$ref$/.exec(url) ?? [];
    if (command) {
        const row = rowAt(command);
        row[HAS_RULE] = rule ? rulesOf(row).filter((each) => each.appactionruleid !== rule) : [...rulesOf(row), rowAt(String(body["@odata.id"]))];
        return;
    }
    if (method === "DELETE") {
        const row = rowAt(url);
        const actions = tables.appactions ?? [];
        const isUsed =
            rulesOf(row).length ||
            actions.some((each) => nameOf(each.ParentAppActionId) === row.uniquename || rulesOf(each).some(({ uniquename }) => uniquename === row.uniquename));
        if (isUsed) throw new Error("Sql error: The DELETE statement conflicted with the REFERENCE constraint.");
        for (const set of ["appactions", "appactionrules"]) tables[set] = (tables[set] ?? []).filter((each) => each !== row);
        return;
    }
    if (url === "SetLocLabels") return setLocLabels(world, body);
    if (method === "POST" && !(url in KEYS)) return act(url, body);

    const columns = Object.entries(body).map(([name, value]): [string, unknown] => {
        const [, link] = /^(\w+)@odata\.bind$/.exec(name) ?? [];
        if (!link) return [name, value];
        return [link, Array.isArray(value) ? value.map((each) => rowAt(String(each))) : typeof value === "string" ? rowAt(value) : null];
    });
    const row: Row = method === "PATCH" ? rowAt(url) : {};
    // Dataverse says nothing about these when a row is there already, and leaves them as they are.
    const isTaken = ([name]: [string, unknown]) => method === "POST" || !["name", "AppModuleId"].includes(name);
    Object.assign(row, Object.fromEntries(columns.filter(isTaken)));
    if (method === "POST") {
        if (tables[url]?.some((each) => each.uniquename === row.uniquename)) throw new Error("A duplicate of the current record already exists.");
        tables[url] = [...(tables[url] ?? []), { ismanaged: false, ...(url === "appactions" && { ...NEW_COMMAND, [HAS_RULE]: [] }), ...row }];
    }
    withWrittenTexts(world, row, Object.keys(body));
    if (row.definition) JSON.parse(text(row.definition));
    const parent = tables.appactions?.find((each) => each.uniquename === nameOf(row.ParentAppActionId));
    if (parent && (row.type === GROUP) !== (parent.type !== GROUP)) throw new Error("Flyout and standard can only be child of group parent button.");
}
const NEW_COMMAND = {
    statecode: 0,
    hidden: false,
    isdisabled: false,
    ParentAppActionId: null,
    AppModuleId: null,
    IconWebResourceId: null,
    OnClickEventJavaScriptWebResourceId: null,
};

/** What the app gets besides the ribbon when its request names an app. */
export function modernMetadata(world: FakeWorld, table: string, context: string, app: string): ModernMetadata {
    const here = (world.tables.appactions ?? []).filter((row) => {
        const { appmoduleid = app } = (row.AppModuleId ?? {}) as { appmoduleid?: string };
        return row.contextvalue === table && row.location === ROW_CONTEXTS.indexOf(context) && !row.isdisabled && appmoduleid === app;
    });
    const definitions: Record<"DisplayRules" | "EnableRules", Record<string, string>> = { DisplayRules: {}, EnableRules: {} };
    const written = (row: Row): RawAppAction => {
        const rules = row.visibilitytype === 2 ? rulesOf(row) : [];
        const idsOf = (list: keyof typeof definitions, type: number) =>
            rules
                .filter((rule) => rule.type === type)
                .map(({ definition }) => {
                    const { Id } = JSON.parse(String(definition)) as { Id: string };
                    definitions[list][Id] = String(definition);
                    return Id;
                });
        return {
            UniqueName: text(row.uniquename),
            ButtonType: Number(row.type),
            ButtonLabelText: text(row.buttonlabeltext),
            ButtonTooltipTitle: text(row.buttontooltiptitle),
            ButtonTooltipDesc: text(row.buttontooltipdescription),
            ButtonAccessibilityText: text(row.buttonaccessibilitytext),
            GroupTitle: text(row.grouptitle),
            FontIcon: text(row.fonticon),
            IconWebresourceName: text((row.IconWebResourceId as Row | null)?.name),
            Sequence: Number(row.sequence ?? -1).toFixed(10),
            Hidden: Boolean(row.hidden),
            OnClickEventType: Number(row.onclickeventtype),
            OnClickEventJavaScriptWebResourceName: text((row.OnClickEventJavaScriptWebResourceId as Row | null)?.name),
            OnClickEventJavaScriptFunctionName: text(row.onclickeventjavascriptfunctionname),
            OnClickEventJavaScriptParameters: text(row.onclickeventjavascriptparameters),
            OnClickEventFormulaFunctionName: text(row.onclickeventformulafunctionname),
            VisibilityType: Number(row.visibilitytype),
            DisplayRules: idsOf("DisplayRules", 1),
            EnableRules: idsOf("EnableRules", 0),
            Children: here.filter((each) => nameOf(each.ParentAppActionId) === row.uniquename).map(written),
        };
    };
    const commands = here.filter((row) => row.ParentAppActionId === null).map(written);
    return {
        AppAction: [{ [table]: commands }],
        AppActionClassicRules: [{ DisplayRules: { [table]: definitions.DisplayRules }, EnableRules: { [table]: definitions.EnableRules } }],
    };
}
