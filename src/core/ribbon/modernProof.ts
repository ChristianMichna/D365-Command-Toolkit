/**
 * The proof that modern commands have arrived. The app gets them with the rest of the bar as soon as a request names an app, and draws them
 * from there. So every row a publish has changed must look the same in that data, and be part of the solution.
 */
import { ProblemError } from "../errors";
import { loadUserLanguage } from "../languages";
import type { DataverseClient } from "../ports";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import type { AppProof } from "./appProof";
import { ROW_CONTEXTS } from "./location";
import { ownCommands, ownRules } from "./modernCommands";
import { BY, FORMULA_COLUMNS, PARAMETERS, ROW_TYPES, RUNS, TEXT_COLUMNS } from "./modernParts";
import { definitionId } from "./modernRules";
import { loadComponentTypes } from "./modernRequests";
import { changedRows, rowsOf, textFor, type ModernRow } from "./modernRows";
import type { OwnRibbon } from "./ownRibbon";
import type { PartName } from "./ribbonChanges";
import { meaningOfJson, meaningOfParameters } from "./storedJson";

/** A command in the data of the app. An empty text stands for none. */
export interface RawAppAction {
    UniqueName: string;
    ButtonType: number;
    ButtonLabelText: string;
    ButtonTooltipTitle: string;
    ButtonTooltipDesc: string;
    ButtonAccessibilityText: string;
    GroupTitle: string;
    FontIcon: string;
    IconWebresourceName: string;
    /** e.g. "100100057.0000000000" */
    Sequence: string;
    Hidden: boolean;
    OnClickEventType: number;
    OnClickEventJavaScriptWebResourceName: string;
    OnClickEventJavaScriptFunctionName: string;
    OnClickEventJavaScriptParameters: string;
    OnClickEventFormulaFunctionName: string;
    VisibilityType: number;
    /** They name a rule by the id in its definition. */
    DisplayRules: string[];
    EnableRules: string[];
    Children: RawAppAction[];
}
type ByTable<T> = Array<Record<string, T>>;
export interface ModernMetadata {
    /** Those of the table, and under "null" those of every table. */
    AppAction?: ByTable<RawAppAction[]>;
    /** The definitions by their ids. */
    AppActionClassicRules?: Array<Record<"DisplayRules" | "EnableRules", Record<string, Record<string, string>>>>;
}

/** Names what a button says to somebody with another language than the user. */
export const TRANSLATION = "Translation";

/** The rows of both states, in the words of the proof. A group is part of its menu. */
const partOfRow = ({ set, id, fixed, columns }: ModernRow): PartName => {
    if (set === "appactionrules") return { kind: fixed.type ? "DisplayRule" : "EnableRule", id };
    return { kind: columns.type === ROW_TYPES.MenuSection ? "CustomAction" : "CommandDefinition", id };
};

/** What is different between two states of modern commands. */
export function modernChanges(before: OwnRibbon, after: OwnRibbon): PartName[] {
    const [old, current] = [rowsOf(before), rowsOf(after)];
    const { changed, gone } = changedRows(before, after);
    return [...changed, ...gone].flatMap((id) => {
        const row = current.get(id) ?? old.get(id);
        return row ? [partOfRow(row)] : [];
    });
}

interface InApp {
    commands: Map<string, { command: RawAppAction; parent: string | null }>;
    rules: Map<string, string>;
}

async function loadInApp(client: DataverseClient, table: string, context: string, app: string): Promise<InApp> {
    const query = JSON.stringify({ MetadataType: "ribbon", EntityLogicalName: table, MetadataNames: [context], GetDefault: false, AppId: app });
    const answer = (await client.getJson(`GetClientMetadata(ClientMetadataQuery=@q)?@q=${encodeURIComponent(query)}`)) as { Metadata?: string };
    const { AppAction, AppActionClassicRules = [] } = JSON.parse(answer.Metadata ?? "{}") as ModernMetadata;
    if (!AppAction) throw new ProblemError("incomplete", `The answer holds no modern commands for ${table}.`);
    const inside = (commands: RawAppAction[], parent: string | null): Array<[string, { command: RawAppAction; parent: string | null }]> =>
        commands.flatMap((command) => [[command.UniqueName, { command, parent }], ...inside(command.Children, command.UniqueName)]);
    const rules = AppActionClassicRules.flatMap((types) =>
        Object.entries(types).flatMap(([type, tables]) =>
            Object.values(tables).flatMap((byId) => Object.entries(byId).map(([id, definition]): [string, string] => [`${type}|${id}`, definition])),
        ),
    );
    return { commands: new Map(AppAction.flatMap((tables) => Object.values(tables).flatMap((commands) => inside(commands, null)))), rules: new Map(rules) };
}

const nothing = <T>(value: T | null | undefined) => value || null;
const inAnyCase = (webResource: string | null | undefined) => webResource?.toLowerCase() || null;

/** Everything a user would notice, the same way for the app and for a row. */
const lookInApp = ({ command, parent }: { command: RawAppAction; parent: string | null }) => {
    const isScript = command.OnClickEventType === RUNS.script;
    const { VisibilityType, DisplayRules, EnableRules } = command;
    return JSON.stringify([
        parent,
        command.ButtonType,
        nothing(command.ButtonLabelText),
        nothing(command.ButtonTooltipTitle),
        nothing(command.ButtonTooltipDesc),
        nothing(command.ButtonAccessibilityText),
        nothing(command.GroupTitle),
        nothing(command.FontIcon),
        inAnyCase(command.IconWebresourceName),
        Number(command.Sequence),
        command.Hidden,
        command.OnClickEventType,
        isScript && inAnyCase(command.OnClickEventJavaScriptWebResourceName),
        isScript && nothing(command.OnClickEventJavaScriptFunctionName),
        isScript && meaningOfParameters(command.OnClickEventJavaScriptParameters),
        // One that goes by rules and has none always shows.
        VisibilityType === BY.rules && !DisplayRules.length && !EnableRules.length ? BY.nothing : VisibilityType,
    ]);
};
const NO_SEQUENCE = -1;
/** @param language The one of the user. The app only gets the texts in this one. */
const lookOf = (row: ModernRow, language: string) => {
    const { columns, links } = row;
    return JSON.stringify([
        links.ParentAppActionId ?? null,
        columns.type,
        ...Object.values(TEXT_COLUMNS).map((column) => nothing(textFor(row, column, language))),
        nothing(columns.fonticon),
        inAnyCase(links.IconWebResourceId),
        columns.sequence ?? NO_SEQUENCE,
        columns.hidden,
        columns.onclickeventtype,
        columns.onclickeventtype === RUNS.script && inAnyCase(links.OnClickEventJavaScriptWebResourceId),
        columns.onclickeventtype === RUNS.script && nothing(columns.onclickeventjavascriptfunctionname),
        columns.onclickeventtype === RUNS.script && meaningOfParameters(String(columns[PARAMETERS] ?? "")),
        columns.visibilitytype,
    ]);
};

const formulasOf = (row: ModernRow | undefined) =>
    JSON.stringify(Object.values(FORMULA_COLUMNS).map((names) => names.map((name) => row?.columns[name] ?? null)));
const NO_FORMULA = formulasOf(undefined);

/** What a menu or group decides for its entries. */
type Around = Pick<ModernRow, "id" | "links" | "columns">;

/** Menus and groups by their unique names, with everything around them. */
export async function loadMenus(client: DataverseClient, names: string[]): Promise<Around[]> {
    interface Stored {
        uniquename: string;
        isdisabled: boolean;
        ParentAppActionId: { uniquename: string } | null;
        AppModuleId: { appmoduleid: string } | null;
    }
    if (!names.length) return [];
    const url = collectionUrl("appactions", {
        select: ["uniquename", "isdisabled"],
        expand: ["ParentAppActionId($select=uniquename)", "AppModuleId($select=appmoduleid)"],
        filter: names.map((name) => `uniquename eq ${textLiteral(name)}`).join(" or "),
    });
    const found = (await getRows<Stored>(client, url)).map(({ uniquename: id, isdisabled, ParentAppActionId: parent, AppModuleId: app }) => ({
        id,
        columns: { isdisabled },
        links: { ParentAppActionId: parent?.uniquename ?? null, AppModuleId: app?.appmoduleid ?? null },
    }));
    return [...found, ...(await loadMenus(client, parentsOf(found)))];
}
const parentsOf = (rows: Around[]) => [...new Set(rows.flatMap(({ links }) => links.ParentAppActionId ?? []))];

/** A command with the menus and groups around it. */
function withMenus(row: Around, among: Map<string, Around>): Around[] {
    const around = [row];
    for (let next = among.get(row.links.ParentAppActionId ?? ""); next && !around.includes(next); next = among.get(next.links.ParentAppActionId ?? ""))
        around.push(next);
    return around;
}
/** The apps that a command or one around it is only for. With more than one, no app shows it. Measured on a real environment. */
const appsOf = (row: Around, among: Map<string, Around>) => [...new Set(withMenus(row, among).flatMap(({ links }) => links.AppModuleId ?? []))];

/** @param mayShow The states the app may have shown until now. */
export async function proveModernInApp(client: DataverseClient, draft: OwnRibbon, mayShow: OwnRibbon[]): Promise<AppProof> {
    const after = rowsOf(draft);
    const states = mayShow.map((state) => ({ rows: rowsOf(state), ...changedRows(state, draft) }));
    const wanted = new Map(states.flatMap(({ changed }) => changed.map((id) => [id, after.get(id)])));
    const gone = new Map(states.flatMap(({ rows, gone: ids }) => ids.map((id) => [id, { row: rows.get(id), among: rows }])));
    const rows = [...wanted.values(), ...[...gone.values()].map(({ row }) => row)].filter((row) => row !== undefined);
    if (!rows.length) return { missing: [], unseen: [], isRepeat: true };

    const own = [after, ...states.map((state) => state.rows)];
    const foreign = parentsOf(own.flatMap((state) => [...state.values()].filter(({ links }) => !state.has(links.ParentAppActionId ?? ""))));
    const [apps, menus, language] = await Promise.all([
        getRows<{ appmoduleid: string }>(client, collectionUrl("appmodules", { select: ["appmoduleid"], filter: "statecode eq 0" })),
        loadMenus(client, foreign),
        loadUserLanguage(client),
    ]);
    const ofOthers = menus.map((menu): [string, Around] => [menu.id, menu]);
    /** The menus around the own commands of a state. */
    const menusIn = (state: Map<string, ModernRow>) => new Map<string, Around>([...ofOthers, ...state]);
    const around = menusIn(after);
    const [anyApp] = apps;
    // Without an app nobody sees them.
    if (!anyApp) return { missing: [], unseen: rows.map(partOfRow), isRepeat: false };
    const loads = new Map<string, Promise<InApp>>();
    const barOf = (row: ModernRow, among: Map<string, Around>) => {
        const [context, app] = [ROW_CONTEXTS[Number(row.fixed.location)] ?? "", appsOf(row, among)[0] ?? anyApp.appmoduleid];
        const key = `${context}|${app}`;
        const load = loads.get(key) ?? loadInApp(client, draft.table, context, app);
        loads.set(key, load);
        return load;
    };

    const isCommand = ({ set }: ModernRow) => set === "appactions";
    const isForNoApp = (row: ModernRow) => appsOf(row, around).length > 1;
    const isOff = (row: ModernRow) => withMenus(row, around).some(({ columns }) => columns.isdisabled);
    const isRuleOf = (rule: ModernRow) => (row: ModernRow) => row.rules.includes(rule.id) && !isForNoApp(row) && !isOff(row);
    const definitionsOf = (names: string[], type: 0 | 1) =>
        names.flatMap((name) => {
            const rule = after.get(name);
            return rule?.fixed.type === type ? [definitionId(String(rule.columns.definition))] : [];
        });

    // The data of the app does not tell what is in a formula.
    const hasNewFormula = (row: ModernRow) =>
        formulasOf(row) !== NO_FORMULA && states.some(({ rows: before }) => formulasOf(before.get(row.id)) !== formulasOf(row));

    // Nor what somebody with another language reads.
    const hasNewTranslation = (row: ModernRow) =>
        states.some(({ rows: before }) => {
            const old = before.get(row.id);
            return Object.values(TEXT_COLUMNS).some((column) => {
                const others = Object.keys({ ...row.texts[column], ...old?.texts[column] }).filter((each) => each !== language);
                const readsAnother = [row, old].some((each) => each?.texts[column]?.[language] !== undefined);
                return (
                    (readsAnother && row.columns[column] !== old?.columns[column]) ||
                    others.some((each) => !old || textFor(row, column, each) !== textFor(old, column, each))
                );
            });
        });

    /** Null when no app shows it, or its data does not tell all of it. */
    async function commandArrived(row: ModernRow): Promise<boolean | null> {
        const inApp = (await barOf(row, around)).commands.get(row.id);
        if (isOff(row)) return inApp === undefined;
        if (isForNoApp(row)) return inApp ? false : null;
        if (!inApp || lookInApp(inApp) !== lookOf(row, language)) return false;
        const { DisplayRules, EnableRules } = inApp.command;
        const isUnseen = hasNewFormula(row) || hasNewTranslation(row);
        if (row.columns.visibilitytype !== BY.rules) return isUnseen ? null : true;
        // Of a rule that somebody else has made only the number tells.
        const named = [
            ...definitionsOf(row.rules, 1).map((id) => DisplayRules.includes(id)),
            ...definitionsOf(row.rules, 0).map((id) => EnableRules.includes(id)),
        ];
        const hasRules = named.every(Boolean) && DisplayRules.length + EnableRules.length === row.rules.length;
        return hasRules && isUnseen ? null : hasRules;
    }
    /** Null when no button brings the rule into the app. */
    async function ruleArrived(rule: ModernRow): Promise<boolean | null> {
        const users = [...after.values()].filter(isRuleOf(rule));
        const definition = String(rule.columns.definition);
        const key = `${rule.fixed.type ? "DisplayRules" : "EnableRules"}|${definitionId(definition)}`;
        const bars = await Promise.all(users.map((user) => barOf(user, around)));
        return bars.length ? bars.every(({ rules }) => meaningOfJson(rules.get(key) ?? "") === meaningOfJson(definition)) : null;
    }
    const evidence = await Promise.all([
        ...[...wanted.values()].map(async (row) => row && { row, isThere: await (isCommand(row) ? commandArrived(row) : ruleArrived(row)) }),
        // Nothing else in the data names a deleted rule than the button it is gone from.
        ...[...gone.values()].map(
            async ({ row, among }) => row && isCommand(row) && { row, isThere: !(await barOf(row, menusIn(among))).commands.has(row.id) },
        ),
    ]);
    const having = (isThere: boolean | null) => evidence.flatMap((each) => (each && each.isThere === isThere ? [each.row] : []));
    /** Names the texts where nothing else of the button is in doubt. */
    const doubtIn = (row: ModernRow): PartName =>
        isCommand(row) && !isForNoApp(row) && !hasNewFormula(row) ? { kind: TRANSLATION, id: row.id } : partOfRow(row);
    const missing = having(false).map(partOfRow);
    return { missing, unseen: missing.length ? [] : having(null).map(doubtIn), isRepeat: false };
}

/** What a publish has changed and the solution does not hold. */
export async function missingInSolution(client: DataverseClient, changes: { before: OwnRibbon; after: OwnRibbon }, solutionId: string): Promise<PartName[]> {
    const { table } = changes.after;
    const [rows, { changed }] = [rowsOf(changes.after), changedRows(changes.before, changes.after)];
    if (!changed.length) return [];
    const types = await loadComponentTypes(client);
    const ofType = (type: number) => `_solutionid_value eq ${solutionId} and componenttype eq ${type}`;
    const [commands, rules, components] = await Promise.all([
        getRows<{ appactionid: string; uniquename: string }>(
            client,
            collectionUrl("appactions", { select: ["appactionid", "uniquename"], filter: ownCommands(table) }),
        ),
        getRows<{ appactionruleid: string; uniquename: string }>(
            client,
            collectionUrl("appactionrules", { select: ["appactionruleid", "uniquename"], filter: ownRules(table) }),
        ),
        getRows<{ objectid: string }>(
            client,
            collectionUrl("solutioncomponents", { select: ["objectid"], filter: `${ofType(types.appactions)} or ${ofType(types.appactionrules)}` }),
        ),
    ]);
    const held = new Set(components.map(({ objectid }) => objectid));
    const ids = new Map([
        ...commands.map((row) => [row.uniquename, row.appactionid] as const),
        ...rules.map((row) => [row.uniquename, row.appactionruleid] as const),
    ]);
    return changed.flatMap((id) => {
        const row = rows.get(id);
        return row && !held.has(ids.get(id) ?? "") ? [partOfRow(row)] : [];
    });
}
