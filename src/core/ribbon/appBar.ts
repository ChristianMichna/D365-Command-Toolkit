/**
 * A command bar as the app draws it. The tool reads it from the same place as the app: `GetClientMetadata`, a function
 * Microsoft does not document. It answers in about a second, while the documented RetrieveEntityRibbon took up to 53
 * seconds, and it alone shows whether a published change has reached the app. Nothing else may depend on it, so the
 * tool keeps working with the own ribbon when Microsoft changes it.
 *
 * Modern commands are missing here, because the app only gets them for a named app. `modernCommands.ts` adds them.
 */
import { ProblemError } from "../errors";
import { loadUserLanguage } from "../languages";
import type { DataverseClient } from "../ports";
import type { Table } from "../solutions";
import { collectionUrl, getRows } from "../webApi";
import { element, type XmlElement } from "../xml/xml";
import { checksOfApp, unknownRule, type Condition, type RawRule } from "./conditions";
import { iconOf, type ButtonIcon } from "./icon";
import { APP_CONTEXT, modernGroupOf, type BarLocation } from "./location";
import { isKnownParameter, parameterFrom } from "./parameters";
import { idIn, isWholeApp } from "./wholeApp";

export interface AppBar {
    table: string;
    location: BarLocation;
    /** The code of the language its texts are in, the one of the user. */
    language: string;
    groups: BarGroup[];
    /** What the references to texts of Microsoft and of installed solutions say, by the text the ribbon has instead. */
    texts: Record<string, string>;
    /** What the commands of Microsoft and of installed solutions are made of, by their ids, as far as the app tells all of it. */
    commands: Record<string, XmlElement>;
}

/** The buttons of a bar, wherever they come from. */
export type BarContent = Pick<AppBar, "groups">;

/** Controls that stand next to each other: the buttons of a group or the entries of a menu. An own button names the id to get there. */
export interface BarList {
    id: string;
    controls: BarControl[];
    /** What a modern command names to get there, see `modernGroup`. Missing where none can. */
    modern?: string;
}

export interface BarGroup {
    id: string;
    label: string;
    list: BarList;
}

/** What only a modern command can say about itself. */
export interface ModernFacts {
    /** The name of the only app that shows it, or null when all do. */
    app: string | null;
}

export interface BarControl {
    id: string;
    label: string;
    icon: ButtonIcon;
    /** Null for a control that runs nothing itself. */
    command: string | null;
    /** Its number among its neighbours, see barOrder.ts. Null when it has none. */
    sequence: number | null;
    /** What must hold for the app to offer it, display rules first. */
    conditions: Condition[];
    /** The lists of a menu, or null for a plain button. The app fills a menu without any by itself. */
    menu: BarList[] | null;
    /**
     * How Microsoft or an installed solution writes it, a menu without its entries. Missing for own ones, for kinds the tool cannot write, and
     * where the look comes from another table.
     */
    written?: XmlElement;
    /** The own ribbon hides it for everybody. The app does not have it; the user may show it again. */
    isHidden?: true;
    /** Missing for a button of the ribbon. */
    modern?: ModernFacts;
}

/** The buttons of a bar and the entries of their menus, each with the menus around it, the outermost first. */
export function everyPlace(bar: BarContent): Array<{ control: BarControl; menus: BarControl[] }> {
    const inside =
        (menus: BarControl[]) =>
        (control: BarControl): Array<{ control: BarControl; menus: BarControl[] }> => [
            { control, menus },
            ...entriesIn(control).flatMap(inside([...menus, control])),
        ];
    return bar.groups.flatMap(({ list }) => list.controls).flatMap(inside([]));
}

export const entriesIn = ({ menu }: Pick<BarControl, "menu">): BarControl[] => menu?.flatMap(({ controls }) => controls) ?? [];

/** The entries of a menu the app has. */
export const shownIn = (control: Pick<BarControl, "menu">): BarControl[] => entriesIn(control).filter(({ isHidden }) => !isHidden);

/** The groups of a bar and the lists of its menus. */
export const everyList = (bar: BarContent): BarList[] => [...bar.groups.map(({ list }) => list), ...everyControl(bar).flatMap(({ menu }) => menu ?? [])];

export const everyControl = (bar: BarContent): BarControl[] => everyPlace(bar).map((place) => place.control);

/** The part of the answer the tool reads. */
export interface RawControl {
    Id: string;
    /** The element it was written as, e.g. "Button". */
    ControlType?: string;
    Command?: string;
    LabelText?: string;
    ModernImage?: string;
    ToolTipTitle?: string;
    ToolTipDescription?: string;
    Alt?: string;
    Sequence?: string;
    /** Missing for most buttons. */
    ModernCommandType?: number;
    /** Only a menu has these four. */
    PopulateDynamically?: boolean;
    PopulateQueryCommand?: string;
    PopulateOnlyOnce?: boolean;
    CacheMenuVersions?: boolean;
    /** "Active" for what somebody customized in this environment, like in everything else that has it. */
    SolutionUniqueName?: string;
    Menu?: { Id?: string; MenuSection?: Array<{ Id?: string; Sequence?: string; Item?: RawControls }> };
}
export interface RawControls {
    Id?: string;
    Items?: RawControl[];
}
interface RawTabs {
    Tab?: Array<{ Groups?: { Group?: Array<{ Id: string; Title?: string; Sequence?: string; Controls?: RawControls }> } }>;
}
export interface RawParameter {
    ParameterType: number;
    /** Null for one Dataverse fills in. */
    Value: string | number | boolean | null;
}
type ByTable<T> = Record<string, Record<string, T & { SolutionUniqueName?: string }>>;
type RawRules = ByTable<{ Rules: RawRule[] }>;
export interface RawCommand {
    DisplayRules: string[];
    EnableRules: string[];
    Actions: Array<{ Attributes: Record<string, unknown>; Parameters: RawParameter[] }>;
}
interface RawRibbon {
    Layout?: { Tabs?: RawTabs; ContextualTabs?: RawTabs };
    /** Commands and rules by table and id. */
    Commands?: ByTable<RawCommand>;
    DisplayRules?: RawRules;
    EnableRules?: RawRules;
    HideCustomActions?: ByTable<{ Location: string }>;
}
export interface AppMetadata {
    Ribbons?: RawRibbon[];
    Labels?: Array<{ LabelColumnName: string; Value: string }>;
    ResourceStrings?: Array<Array<{ Key: string; Value: string }>>;
}

/** Whether somebody has added or changed it in this environment. */
const isCustomized = ({ SolutionUniqueName }: { SolutionUniqueName?: string }) => SolutionUniqueName === "Active";

/** Ids come as "contact|NoRelationship|Form|Mscrm.SavePrimary"; only the last piece is the ribbon id. */
export const ribbonId = (id: string) => id.slice(id.lastIndexOf("|") + 1);

/** Texts are plain, or point to a label of a solution or to a text of the app, which may have a gap for the table's name. */
function textReader(metadata: AppMetadata, table: Table): (text: string) => string {
    const labels = new Map(metadata.Labels?.map((label) => [label.LabelColumnName, label.Value]));
    const resources = new Map(metadata.ResourceStrings?.flat().map((resource) => [resource.Key, resource.Value]));
    return (text) => {
        const [, source, key = ""] = /^\$(LocLabels|Resources)(?:\([^)]*\))?:(.*)$/.exec(text) ?? [];
        const found = source === "LocLabels" ? labels.get(key) : resources.get(key);
        return (found ?? text).replaceAll("{0}", () => table.displayName);
    };
}

/** The conditions of a command. A rule the data does not explain stays visible by its name. */
function conditionReader(ribbon: RawRibbon, table: string): (command: string) => Condition[] {
    const read = (type: Condition["type"], rules: RawRules | undefined) => (id: string) => {
        const rule = rules?.[table]?.[id];
        return { type, id, checks: rule ? checksOfApp(rule.Rules) : [unknownRule(id)] };
    };
    return (command) => {
        const found = ribbon.Commands?.[table]?.[command];
        // Not the same as a command without rules: nobody knows what it asks for.
        if (!found) return [{ type: "enable", id: command, checks: [unknownRule(command)] }];
        return [...found.DisplayRules.map(read("display", ribbon.DisplayRules)), ...found.EnableRules.map(read("enable", ribbon.EnableRules))];
    };
}

/** What the app gets for one bar, as it is. */
export async function loadAppData(client: DataverseClient, table: string, location: BarLocation): Promise<AppMetadata> {
    const context = APP_CONTEXT[location];
    const query = JSON.stringify({ MetadataType: "ribbon", EntityLogicalName: table, MetadataNames: [context], GetDefault: false });
    const answer = (await client.getJson(`GetClientMetadata(ClientMetadataQuery=@q)?@q=${encodeURIComponent(query)}`)) as { Metadata?: string };
    if (!answer.Metadata) throw new ProblemError("incomplete", `The answer holds no app data for ${table}.`);
    return JSON.parse(answer.Metadata) as AppMetadata;
}

/** The app fills a subgrid from the contextual tabs. A view has some too, but those belong to its chart area. */
const tabsOf = ({ Ribbons }: AppMetadata, location: BarLocation) =>
    location === "subgrid" ? Ribbons?.[0]?.Layout?.ContextualTabs?.Tab : Ribbons?.[0]?.Layout?.Tabs?.Tab;

/** Every control of a bar, also those inside of menus, with the id of the list it stands in. */
export function rawControls(metadata: AppMetadata, location: BarLocation): Array<{ control: RawControl; list: string }> {
    const inside = ({ Id = "", Items = [] }: RawControls = {}): Array<{ control: RawControl; list: string }> =>
        Items.flatMap((control) => [{ control, list: ribbonId(Id) }, ...(control.Menu?.MenuSection ?? []).flatMap((section) => inside(section.Item))]);
    const tabs = tabsOf(metadata, location);
    if (!tabs) throw new ProblemError("noBar", `The app data holds no ${location} command bar.`);
    return tabs.flatMap((tab) => tab.Groups?.Group ?? []).flatMap((group) => inside(group.Controls));
}

/** The ids of the groups of a bar, and of everything a ribbon can hide or replace in it, each with the places around it and itself. */
export function placesOf(metadata: AppMetadata, location: BarLocation): { groups: string[]; all: Map<string, string[]> } {
    const inside = ({ Id = "", Items = [] }: RawControls = {}, around: string[]): string[][] => {
        const list = [...around, ribbonId(Id)];
        return [list, ...Items.flatMap((control) => inControl(control, [...list, ribbonId(control.Id)]))];
    };
    const inControl = ({ Menu }: RawControl, path: string[]) => [path, ...(Menu?.MenuSection ?? []).flatMap((section) => inside(section.Item, path))];
    const groups = (tabsOf(metadata, location) ?? []).flatMap((tab) => tab.Groups?.Group ?? []);
    const paths = groups.flatMap((group) => [[ribbonId(group.Id)], ...inside(group.Controls, [ribbonId(group.Id)])]);
    return { groups: groups.map((group) => ribbonId(group.Id)), all: new Map(paths.map((path) => [path.at(-1) ?? "", path])) };
}

/** The group for own buttons at the very top. It stands before the one of Microsoft. */
export const GROUP_AT_TOP = "Mscrm.GlobalTab.New";

export async function loadAppBar(client: DataverseClient, table: Table, location: BarLocation): Promise<AppBar> {
    const [data, language] = await Promise.all([loadAppData(client, table.name, location), loadUserLanguage(client)]);
    const groups = groupsFrom(data, table, location);
    // The app leaves out a group without buttons, and new ones need it.
    const isNeeded = location === "top" && !groups.some(({ id }) => id === GROUP_AT_TOP);
    if (isNeeded) groups.unshift({ id: GROUP_AT_TOP, label: "New", list: { id: `${GROUP_AT_TOP}.Controls`, controls: [] } });
    return { table: table.name, location, language, groups, texts: textsIn(data, table, location), commands: commandsIn(data, table.name) };
}

const TEXTS = ["LabelText", "ToolTipTitle", "ToolTipDescription"] as const;
const OF_BUTTONS = [...TEXTS, "Alt", "Sequence", "ModernImage"] as const;
const OF_MENUS = [...OF_BUTTONS, "PopulateDynamically", "PopulateOnlyOnce", "CacheMenuVersions"] as const;
/** The names of commands. The app puts the table in front of them. */
const COMMANDS = ["Command", "PopulateQueryCommand"] as const;
/** By their numbers in the data of the app. Only "Refresh" of Microsoft was seen with one. */
export const MODERN_COMMAND_TYPES = ["ControlCommand", "System"];
const WRITABLE: Record<string, typeof OF_BUTTONS | typeof OF_MENUS> = { Button: OF_BUTTONS, FlyoutAnchor: OF_MENUS, SplitButton: OF_MENUS };

/** Everything the app tells about a control. Measured on a real environment: written like this, the app gets the same again. */
function writtenAs(raw: RawControl): XmlElement | undefined {
    const { ControlType = "", Menu } = raw;
    const names = WRITABLE[ControlType];
    if (!names || (ControlType === "Button" && Menu)) return undefined;
    const attributes: XmlElement["attributes"] = { Id: ribbonId(raw.Id) };
    for (const name of COMMANDS) if (raw[name]) attributes[name] = ribbonId(raw[name]);
    for (const name of names) if (raw[name] !== undefined) attributes[name] = String(raw[name]);
    const modernType = MODERN_COMMAND_TYPES[raw.ModernCommandType ?? -1];
    if (modernType && ControlType === "Button") attributes.ModernCommandType = modernType;
    const sections = (Menu?.MenuSection ?? []).map(({ Id = "", Sequence, Item }) =>
        element("MenuSection", { Id: ribbonId(Id), ...(Sequence && { Sequence }) }, [element("Controls", { Id: ribbonId(Item?.Id ?? "") })]),
    );
    return element(ControlType, attributes, sections.length ? [element("Menu", { Id: ribbonId(Menu?.Id ?? "") }, sections)] : []);
}

/** Dataverse adds these conditions to every command, so nobody has to write them. */
export const IN_EVERY_COMMAND = ["Mscrm.OutlookRenderTypeWeb", "Mscrm.GlobalTab"];

/**
 * A command the way a ribbon writes it. Null when the app says something about a click that the tool cannot write.
 * @param defined The rules there are. Some of Microsoft's commands name one that belongs to another table, and nothing asks for it.
 */
function commandAs(id: string, { DisplayRules, EnableRules, Actions }: RawCommand, defined: Record<"display" | "enable", object>): XmlElement | null {
    const named = (name: string, rules: string[], there: object) =>
        rules.filter((rule) => Object.hasOwn(there, rule) && !IN_EVERY_COMMAND.includes(rule)).map((Id) => element(name, { Id }));
    const actions = Actions.map(({ Attributes: { FunctionName, Library, ...others }, Parameters }) => {
        const isCall = typeof FunctionName === "string" && typeof Library === "string" && Object.keys(others).every((name) => name === "__type");
        if (!isCall || !Parameters.every(isKnownParameter)) return null;
        const parameters = Parameters.map(parameterFrom).map(({ element: name, value }) => element(name, { Value: value }));
        return element("JavaScriptFunction", { FunctionName, Library }, parameters);
    });
    const known = actions.filter((action) => action !== null);
    if (known.length < actions.length) return null;
    const lists = [
        element("EnableRules", {}, named("EnableRule", EnableRules, defined.enable)),
        element("DisplayRules", {}, named("DisplayRule", DisplayRules, defined.display)),
        element("Actions", {}, known),
    ];
    return element("CommandDefinition", { Id: id }, lists);
}

function commandsIn({ Ribbons }: AppMetadata, table: string): AppBar["commands"] {
    const ribbon = Ribbons?.[0];
    const commands = Object.entries(ribbon?.Commands?.[table] ?? {});
    const defined = { display: ribbon?.DisplayRules?.[table] ?? {}, enable: ribbon?.EnableRules?.[table] ?? {} };
    return Object.fromEntries(
        commands.flatMap(([id, command]) => {
            const written = isCustomized(command) ? null : commandAs(id, command, defined);
            return written ? [[id, written]] : [];
        }),
    );
}

function textsIn(metadata: AppMetadata, table: Table, location: BarLocation): AppBar["texts"] {
    const readable = textReader(metadata, table);
    const texts = rawControls(metadata, location).flatMap(({ control }) => TEXTS.flatMap((name) => control[name] ?? []));
    return Object.fromEntries(texts.flatMap((text) => (readable(text) === text ? [] : [[text, readable(text)]])));
}

function groupsFrom(metadata: AppMetadata, table: Table, location: BarLocation): BarGroup[] {
    const ribbon = metadata.Ribbons?.[0] ?? {};
    const tabs = tabsOf(metadata, location);
    if (!tabs) throw new ProblemError("noBar", `The app data holds no ${location} command bar for ${table.name}.`);

    const readable = textReader(metadata, table);
    const conditionsOf = conditionReader(ribbon, table.name);
    const list = ({ Id = "", Items = [] }: RawControls = {}): BarList => ({ id: ribbonId(Id), controls: Items.map(control) });
    const control = (raw: RawControl): BarControl => {
        const command = raw.Command === undefined ? null : ribbonId(raw.Command);
        return {
            id: ribbonId(raw.Id),
            label: readable(raw.LabelText ?? ribbonId(raw.Id)),
            icon: iconOf(raw.ModernImage, { isAtTop: location === "top" }),
            command,
            sequence: raw.Sequence === undefined ? null : Number(raw.Sequence),
            conditions: command === null ? [] : conditionsOf(command),
            menu: raw.Menu || raw.ControlType === "FlyoutAnchor" ? (raw.Menu?.MenuSection ?? []).map((section) => list(section.Item)) : null,
            ...(!isCustomized(raw) && { written: writtenAs(raw) }),
        };
    };
    const taken = new Set<string>();
    return tabs
        .flatMap((tab) => tab.Groups?.Group ?? [])
        .map((group) => {
            const id = ribbonId(group.Id);
            const modern = modernGroupOf(id, Number(group.Sequence), location);
            // Should two have the same number, the modern commands must not be there twice.
            const isFirst = modern !== null && !taken.has(modern);
            if (isFirst) taken.add(modern);
            return { id, label: readable(group.Title ?? ""), list: { ...list(group.Controls), ...(isFirst && { modern }) } };
        });
}

/** Without the commands and rules somebody has changed. What Microsoft's ones ask for is not known then. */
function withoutCustomized(data: AppMetadata, table: string): AppMetadata {
    const left = <T extends object>(definitions: ByTable<T> | undefined): ByTable<T> => ({
        [table]: Object.fromEntries(Object.entries(definitions?.[table] ?? {}).filter(([, definition]) => !isCustomized(definition))),
    });
    const clean = (ribbon: RawRibbon): RawRibbon => ({
        ...ribbon,
        Commands: left(ribbon.Commands),
        DisplayRules: left(ribbon.DisplayRules),
        EnableRules: left(ribbon.EnableRules),
    });
    return { ...data, Ribbons: data.Ribbons?.map(clean) };
}

/**
 * The same bar of another table, with the ids it would have here. The data of the app only names the buttons a table hides. How the ones
 * look that Microsoft gives to every table, a table that does not hide them knows. Every environment has these two. What somebody has added
 * to that table or changed in it stays out. There is no other whole app to look at.
 */
export async function loadOriginals(client: DataverseClient, table: Table, location: BarLocation): Promise<BarContent> {
    if (isWholeApp(table.name)) return { groups: [] };
    const other = table.name === "contact" ? "account" : "contact";
    const ofEveryTable = collectionUrl("ribbontabtocommandmaps", { select: ["controlid"], filter: "entity eq null" });
    const [data, rows] = await Promise.all([loadAppData(client, other, location), getRows<{ controlid: string }>(client, ofEveryTable)]);
    const originals = new Set(rows.map(({ controlid }) => idIn(table.name, controlid)));
    const customized = new Set(rawControls(data, location).flatMap(({ control }) => (isCustomized(control) ? [ribbonId(control.Id)] : [])));

    const groups = groupsFrom(withoutCustomized(data, other), { ...table, name: other }, location);
    const idHere = (id: string) => id.replaceAll(`.${other}.`, `.${table.name}.`);
    const listHere = ({ id, controls, ...list }: BarList): BarList => ({
        ...list,
        id: idHere(id),
        controls: controls
            .filter((control) => !customized.has(control.id) && originals.has(idHere(control.id)))
            // The attributes may differ from the ones here, so nobody may write them.
            .map((control) => ({ ...control, written: undefined, id: idHere(control.id), menu: control.menu?.map(listHere) ?? null })),
    });
    return { groups: groups.map((group) => ({ ...group, id: idHere(group.id), list: listHere(group.list) })) };
}
