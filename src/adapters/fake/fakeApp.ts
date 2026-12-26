/** Writes changes of a ribbon into the recorded data of the app, the way Dataverse does it. */
import {
    MODERN_COMMAND_TYPES,
    ribbonId,
    type AppMetadata,
    type RawCommand,
    type RawControl,
    type RawControls,
    type RawParameter,
} from "../../core/ribbon/appBar";
import { placeFor } from "../../core/ribbon/barOrder";
import { DEPTHS, FORM_STATES, labelIdOf, PRIVILEGES, type RawRule } from "../../core/ribbon/conditions";
import { APP_CONTEXT, locationOf } from "../../core/ribbon/location";
import { isWholeApp } from "../../core/ribbon/wholeApp";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { parameterInApp, parametersOf } from "../../core/ribbon/parameters";
import { changesBetween } from "../../core/ribbon/ribbonChanges";
import { elementsOf, withDescendants, type XmlElement } from "../../core/xml/xml";
import recorded from "./fixtures/commandLab.json";
import topBar from "./fixtures/topBar.json";

/** Marks what somebody customized in the environment. */
const OWN = { SolutionUniqueName: "Active" };

const childrenOf = (element: XmlElement, list: string) =>
    elementsOf(element)
        .filter((child) => child.name === list)
        .flatMap(elementsOf);

const rawParameters = (call: XmlElement, isClick: boolean): RawParameter[] =>
    parametersOf(call).map((parameter) => {
        const raw = parameterInApp(parameter, isClick);
        if (!raw) throw new Error(`The fake does not know the parameter ${parameter.element} ${parameter.value}.`);
        return raw;
    });

/** Dataverse adds it to nearly every command. */
const ADDED_RULE = "Mscrm.OutlookRenderTypeWeb";
/** The same at the very top. */
const ADDED_AT_TOP = "Mscrm.GlobalTab";

const rawCommand =
    (addedRule: string) =>
    (command: XmlElement): RawCommand => ({
        EnableRules: childrenOf(command, "EnableRules").map((rule) => rule.attributes.Id ?? ""),
        DisplayRules: [...childrenOf(command, "DisplayRules").map((rule) => rule.attributes.Id ?? ""), addedRule],
        Actions: childrenOf(command, "Actions").map((action) => ({ Attributes: action.attributes, Parameters: rawParameters(action, true) })),
    });

function rawRule(rule: XmlElement): RawRule {
    const { InvertResult, Field, Value, Default, FunctionName, Library, Minimum = -1, Maximum = -1, State = "" } = rule.attributes;
    const inverted = { InvertResult: InvertResult === "true" || InvertResult === "1" };
    const DefaultValue = Default !== "false" && Default !== "0";
    if (rule.name === "OrRule")
        return { __type: "OrBlockRulePart", ...inverted, OrGroups: elementsOf(rule).map((group) => ({ Rules: elementsOf(group).map(rawRule) })) };
    if (rule.name === "ValueRule") return { __type: "ValueRulePart", ...inverted, Field, Value, DefaultValue };
    if (rule.name === "CustomRule")
        return { __type: "JavaScriptRulePart", ...inverted, FunctionName, Library, DefaultValue, Parameters: rawParameters(rule, false) };
    if (rule.name === "SelectionCountRule") return { __type: "SelectionCountRulePart", ...inverted, Minimum: Number(Minimum), Maximum: Number(Maximum) };
    if (rule.name === "FormStateRule") return { __type: "FormStateRulePart", ...inverted, FormState: FORM_STATES.indexOf(State) + 1 };
    const PrivilegeDepth = DEPTHS.findIndex((depth) => depth === rule.attributes.PrivilegeDepth);
    if (rule.name === "EntityPrivilegeRule" || rule.name === "RecordPrivilegeRule") {
        const { PrivilegeType = "", EntityName = "" } = rule.attributes;
        const type = 2 ** PRIVILEGES.indexOf(PrivilegeType);
        return { __type: "PrivilegeRulePart", ...inverted, PrivilegeType: type, PrivilegeDepth, EntityLogicalName: EntityName };
    }
    if (rule.name === "MiscellaneousPrivilegeRule")
        return { __type: "MiscellaneousPrivilegeRulePart", ...inverted, PrivilegeName: rule.attributes.PrivilegeName, PrivilegeDepth };
    throw new Error(`The fake does not know how the app writes a ${rule.name}.`);
}

const isOwn = (entry: unknown) => (entry as { SolutionUniqueName?: string } | undefined)?.SolutionUniqueName === OWN.SolutionUniqueName;

const MENU_SWITCHES = ["PopulateDynamically", "PopulateOnlyOnce", "CacheMenuVersions"] as const;

function rawControl(element: XmlElement): RawControl {
    const { Id = "", ModernCommandType, ...attributes } = element.attributes;
    const [menu] = elementsOf(element).filter((child) => child.name === "Menu");
    const sections = childrenOf(element, "Menu").map((section) => {
        const [list] = elementsOf(section).filter((child) => child.name === "Controls");
        return {
            Id: section.attributes.Id,
            Sequence: section.attributes.Sequence,
            Item: { Id: list?.attributes.Id, Items: list ? elementsOf(list).map(rawControl) : [] },
        };
    });
    const isMenu = element.name === "FlyoutAnchor" || element.name === "SplitButton";
    const switches = isMenu && Object.fromEntries(MENU_SWITCHES.map((name) => [name, attributes[name] === "true"]));
    const modernType = ModernCommandType !== undefined && { ModernCommandType: MODERN_COMMAND_TYPES.indexOf(ModernCommandType) };
    return {
        ControlType: element.name,
        ...attributes,
        ...switches,
        ...modernType,
        Id,
        ...OWN,
        ...(menu && { Menu: { Id: menu.attributes.Id, MenuSection: sections } }),
    };
}

const tabsOf = (bar: AppMetadata) => {
    const layout = bar.Ribbons?.[0]?.Layout;
    return [layout?.Tabs, layout?.ContextualTabs].flatMap((tabs) => tabs?.Tab ?? []);
};
const groupsOf = (bar: AppMetadata) => tabsOf(bar).flatMap((tab) => tab.Groups?.Group ?? []);

const groupsAtTop = (bar: AppMetadata) => tabsOf(bar)[0]?.Groups?.Group ?? [];

const sectionsOf = (bar: AppMetadata, table: string) => {
    const ribbon = bar.Ribbons?.[0] ?? {};
    const entries = <T>(section: Record<string, Record<string, T>>) => (section[table] ??= {}) as Record<string, unknown>;
    return {
        CommandDefinition: entries((ribbon.Commands ??= {})),
        EnableRule: entries((ribbon.EnableRules ??= {})),
        DisplayRule: entries((ribbon.DisplayRules ??= {})),
        HideCustomAction: entries((ribbon.HideCustomActions ??= {})),
    };
};
/** Every list of controls in a bar, also those of the menus. */
const listsOf = (bar: AppMetadata) => {
    const inside = (list: RawControls | undefined): Array<{ id: string; items: RawControl[] }> =>
        list
            ? [
                  { id: ribbonId(list.Id ?? ""), items: (list.Items ??= []) },
                  ...list.Items.flatMap((control) => control.Menu?.MenuSection ?? []).flatMap((section) => inside(section.Item)),
              ]
            : [];
    return groupsOf(bar).flatMap((group) => inside(group.Controls));
};

/** Puts an element among the others by its sequence, or in the place of the one it names. */
function insert<T extends { Id: string; Sequence?: string }>(others: T[], element: T, isInside: boolean, location: string) {
    const replaced = others.findIndex((other) => ribbonId(other.Id) === location);
    if (replaced >= 0) others.splice(replaced, 1, element);
    else if (isInside)
        others.splice(
            placeFor(
                Number(element.Sequence),
                others.map(({ Sequence }) => (Sequence === undefined ? null : Number(Sequence))),
            ),
            0,
            element,
        );
}

/** Some entries have the same id in the view and in the subgrid. A ribbon only reaches the one of the bar the id is made for. */
const isAt = (name: string, location: string) => {
    const home = locationOf(location);
    return !home || APP_CONTEXT[home] === name;
};

/** Adds a group or a control where an action wants it. Nothing happens when the bar has no such place. */
function place(bar: AppMetadata, name: string, element: XmlElement, location: string) {
    if (!isAt(name, location)) return;
    if (element.name !== "Group") {
        for (const { id, items } of listsOf(bar)) insert(items, rawControl(element), `${id}._children` === location, location);
        return;
    }
    const { Id = "", Title, Sequence } = element.attributes;
    const [list] = elementsOf(element).filter((child) => child.name === "Controls");
    const Controls = { Id: list?.attributes.Id, Items: list ? elementsOf(list).map(rawControl) : [] };
    for (const groups of tabsOf(bar).map((tab) => tab.Groups?.Group ?? [])) {
        const isInside = groups.some((group) => ribbonId(group.Id).replace(/[^.]+$/, "Groups._children") === location);
        insert(groups, { Id, Title, Sequence, Controls }, isInside, location);
    }
}

/** The recorded data of a bar without anything the own ribbon brought. */
function withoutOwn(recorded: AppMetadata, own: OwnRibbon): AppMetadata {
    const bar = structuredClone(recorded);
    const ids = new Set(own.parts.map((part) => part.id));
    bar.Labels = bar.Labels?.filter((label) => !ids.has(label.LabelColumnName));
    for (const { items } of listsOf(bar)) items.splice(0, items.length, ...items.filter((control) => !isOwn(control)));
    for (const entries of Object.values(sectionsOf(bar, own.table)))
        for (const id of Object.keys(entries)) if (isOwn(entries[id])) Reflect.deleteProperty(entries, id);
    return bar;
}

/** Rules that keep a button from the app. Measured on a real environment. */
const NOT_FOR_THE_APP = ["Mscrm.HideOnModern", "Mscrm.HideOnCommandBar"];

/** What was recorded at the lab table, as another table has it. */
const forTable = <T>(recorded: T, table: string) => JSON.parse(JSON.stringify(recorded).replaceAll("cmdkit_lab", table)) as T;

/** Adds the button of Microsoft that the recorded ribbon hides. It was recorded at the bar of another table. */
function withHidden(bar: AppMetadata, context: string, table: string) {
    if (context !== "Form") return;
    const { list, control, ResourceStrings, ...definitions } = forTable(recorded.hidden.Form, table);
    const items = listsOf(bar).find(({ id }) => id === list)?.items;
    if (items) insert<RawControl>(items, control, true, list);
    const sections = sectionsOf(bar, table);
    Object.assign(sections.CommandDefinition, definitions.Commands);
    Object.assign(sections.EnableRule, definitions.EnableRules);
    Object.assign(sections.DisplayRule, definitions.DisplayRules);
    bar.ResourceStrings = [...(bar.ResourceStrings ?? []), ResourceStrings];
}

/** The data of a bar as it was recorded, and the ribbon it was recorded with. */
export interface Recording {
    /** What the app calls the bar. */
    name: string;
    bar: AppMetadata;
    ribbon: OwnRibbon;
}

/** A table without an own ribbon. Microsoft gives the same buttons to every table. Or the whole app, where nobody had made any own button. */
export function untouched(name: string, table: string): Recording {
    if (isWholeApp(table)) return { name, bar: structuredClone(topBar), ribbon: { table, parts: [] } };
    const lab = structuredClone(recorded.bars[name as keyof typeof recorded.bars]) as AppMetadata;
    for (const { items } of listsOf(lab)) items.splice(0, items.length, ...items.filter((control) => !isOwn(control)));
    return { name, bar: forTable(lab, table), ribbon: { table, parts: [] } };
}

/** The data of a bar once a ribbon has arrived. An own command, rule or text gets there only when a button of the bar needs it. */
export function redrawBar(recording: Recording, published: OwnRibbon, language: number): AppMetadata {
    const { table, parts } = published;
    const bar = withoutOwn(recording.bar, recording.ribbon);
    withHidden(bar, recording.name, table);
    if (isWholeApp(table))
        groupsAtTop(bar).unshift({ Id: "Mscrm.GlobalTab.New", Sequence: "10", Title: "New", Controls: { Id: "Mscrm.GlobalTab.New.Controls", Items: [] } });
    const sections = sectionsOf(bar, table);
    const recorded = sectionsOf(structuredClone(recording.bar), table);
    const changed = new Set(changesBetween(recording.ribbon, published).map(({ part }) => `${part.kind}|${part.id}`));
    /** What was recorded for a part stays as long as the part does. */
    const write = (kind: "CommandDefinition" | "EnableRule" | "DisplayRule", id: string, entryOf: (xml: XmlElement) => object) => {
        const xml = own(kind, id);
        if (xml) sections[kind][id] = (!changed.has(`${kind}|${id}`) && recorded[kind][id]) || { ...entryOf(xml), ...OWN };
    };
    const own = (kind: string, id: string) => parts.find((part) => part.xml.name === kind && part.id === id)?.xml;

    const actions = parts.map((part) => part.xml).filter((xml) => xml.name === "CustomAction");
    const inOrder = [...actions].sort((a, b) => Number(a.attributes.Sequence) - Number(b.attributes.Sequence));
    for (const action of inOrder)
        for (const element of elementsOf(action).flatMap(elementsOf)) place(bar, recording.name, element, action.attributes.Location ?? "");
    // One after the other: what stood in a menu that is hidden is not there any more. The app only names the places it has found in the bar.
    for (const { id, xml } of parts) {
        const { Location = "" } = xml.attributes;
        if (xml.name !== "HideCustomAction" || !isAt(recording.name, Location)) continue;
        const isIt = (each: { Id: string }) => ribbonId(each.Id) === Location && !isOwn(each);
        const lists = [...tabsOf(bar).map(({ Groups }) => Groups?.Group ?? []), ...listsOf(bar).map(({ items }) => items)] as Array<Array<{ Id: string }>>;
        const holding = lists.filter((each) => each.some(isIt));
        for (const each of holding) each.splice(0, each.length, ...each.filter((one) => !isIt(one)));
        if (holding.length) sections.HideCustomAction[id] = { Location, ...OWN };
    }

    const isLeftOut = (control: RawControl) => {
        const { Command = "" } = control;
        const command = own("CommandDefinition", ribbonId(Command));
        const rules = command ? childrenOf(command, "DisplayRules").map((rule) => rule.attributes.Id ?? "") : [];
        if (isOwn(control) && !Command) return true;
        return rules.some((rule) => NOT_FOR_THE_APP.includes(rule));
    };
    for (const { items } of listsOf(bar)) items.splice(0, items.length, ...items.filter((control) => !isLeftOut(control)));
    for (const { items } of listsOf(bar)) {
        for (const id of items.flatMap((control) =>
            [control.LabelText, control.ToolTipTitle, control.ToolTipDescription].map((text = "") => labelIdOf(text)),
        )) {
            if (id === null) continue;
            const label = own("LocLabel", id);
            const titles = label ? withDescendants(label).filter(({ attributes }) => attributes.languagecode === String(language)) : [];
            // Without a text in this language the app gets none, and shows the id. Measured on a real environment.
            const text = titles[0]?.attributes.description;
            const others = (bar.Labels ?? []).filter((each) => each.LabelColumnName !== id);
            if (label) bar.Labels = text ? [...others, { LabelColumnName: id, Value: text }] : others;
        }
        for (const id of items.map((control) => ribbonId(control.Command ?? ""))) {
            write("CommandDefinition", id, rawCommand(isWholeApp(table) ? ADDED_AT_TOP : ADDED_RULE));
            if (!isWholeApp(table))
                sections.DisplayRule[ADDED_RULE] ??= { Rules: [{ __type: "OutlookRenderTypeRulePart", InvertResult: false, RenderType: 1 }] };
            const { EnableRules = [], DisplayRules = [] } = (sections.CommandDefinition[id] ?? {}) as Partial<RawCommand>;
            const rawRules = (xml: XmlElement) => ({ Rules: elementsOf(xml).map(rawRule) });
            for (const rule of EnableRules) write("EnableRule", rule, rawRules);
            for (const rule of DisplayRules) write("DisplayRule", rule, rawRules);
        }
    }
    // The app has no group without buttons.
    if (isWholeApp(table)) groupsAtTop(bar).splice(0, Infinity, ...groupsAtTop(bar).filter(({ Controls }) => Controls?.Items?.length));
    return bar;
}
