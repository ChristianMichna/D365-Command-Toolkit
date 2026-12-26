/**
 * Modern commands. The app draws them in the same bar as the buttons of the ribbon, but Dataverse keeps each as a row of its own. The tool
 * reads them as if the ribbon had them: a button with a command, whose rules stand beside it. So whatever explains or changes a ribbon does
 * the same for them. `modernRows.ts` is the way back. Everything about the rows was measured on a real environment.
 */
import type { DataverseClient } from "../ports";
import type { Table } from "../solutions";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import type { XmlElement } from "../xml/xml";
import { loadAppBar, type AppBar } from "./appBar";
import { libraryReference } from "./conditions";
import { draftBar } from "./draftBar";
import { webResourceImage } from "./icon";
import { APP_CONTEXT, modernPlace, ROW_CONTEXTS, type BarLocation } from "./location";
import { definitionId, rulesIn } from "./modernRules";
import { FORMULA } from "./ownChains";
import {
    APP,
    BUTTONS_IN_GROUP,
    BY,
    FONT_ICON,
    FORMULA_COLUMNS,
    KEPT_COLUMNS,
    MODERN,
    PARAMETERS,
    ROW_NAME,
    ROW_TYPES,
    rowNameOf,
    RULE_ROW_TYPES,
    RUNS,
    TEXT_COLUMNS,
    type TextColumn,
} from "./modernParts";
import { withLabels } from "./modernTexts";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { element } from "./ribbonEdits";
import { parametersIn } from "./storedJson";

interface RuleRow {
    uniquename: string;
    name?: string;
    type: number;
    /** A rule as the data of the app has it. */
    definition: string;
}

type Value = string | number | boolean | null;
type Kept = Record<TextColumn, string | null> &
    Record<keyof typeof KEPT_COLUMNS, Value> &
    Record<(typeof FORMULA_COLUMNS)[keyof typeof FORMULA_COLUMNS][number], string | null>;

interface CommandRow extends Kept {
    appactionid: string;
    uniquename: string;
    name?: string;
    type: number;
    location: number;
    /** All numbers in one: 100100057 is the button 57 in the group 10 of the tab 100. */
    sequence: number | null;
    fonticon: string | null;
    visibilitytype: number | null;
    onclickeventtype: number | null;
    onclickeventjavascriptfunctionname: string | null;
    onclickeventjavascriptparameters: string | null;
    ParentAppActionId: { uniquename: string } | null;
    IconWebResourceId: { name: string } | null;
    OnClickEventJavaScriptWebResourceId: { name: string } | null;
    AppModuleId: { appmoduleid: string; name: string } | null;
    appaction_appactionrule_classicrules: RuleRow[];
}

const COLUMNS = [
    "appactionid",
    "uniquename",
    "name",
    "type",
    "location",
    "sequence",
    "fonticon",
    "visibilitytype",
    "onclickeventtype",
    "onclickeventjavascriptfunctionname",
    PARAMETERS,
    ...Object.values(TEXT_COLUMNS),
    ...Object.keys(KEPT_COLUMNS),
    ...FORMULA_COLUMNS.click,
    ...FORMULA_COLUMNS.visibility,
];
const RULE_COLUMNS = ["uniquename", "name", "type", "definition"];
const EXPANDED = [
    "ParentAppActionId($select=uniquename)",
    "IconWebResourceId($select=name)",
    "OnClickEventJavaScriptWebResourceId($select=name)",
    "AppModuleId($select=appmoduleid,name)",
    `appaction_appactionrule_classicrules($select=${RULE_COLUMNS.join(",")})`,
];

/** Without the rows Dataverse has made from buttons of the ribbon. The ribbon has them already. */
const OF_NO_RIBBON = "origin eq 0";
export const ofTable = (table: string) => `context eq 1 and contextvalue eq ${textLiteral(table)}`;
/** What somebody has made for a table in this environment. */
export const ownCommands = (table: string) => `${OF_NO_RIBBON} and ismanaged eq false and ${ofTable(table)}`;
export const ownRules = (table: string) => `ismanaged eq false and ${ofTable(table)}`;

const loadCommands = (client: DataverseClient, filter: string) =>
    getRows<CommandRow>(client, collectionUrl("appactions", { select: COLUMNS, expand: EXPANDED, filter }));

const isGroup = ({ type }: CommandRow) => type === ROW_TYPES.MenuSection;
/** A group only is one when it has conditions or a click of its own. The app heeds its conditions. */
const isCommand = (row: CommandRow) => !isGroup(row) || Boolean(row.visibilitytype) || Boolean(row.onclickeventtype);

/** Leaves out what says nothing. */
const attributesFrom = (row: CommandRow, columns: readonly (keyof Kept)[]): XmlElement["attributes"] =>
    Object.fromEntries(columns.flatMap((column) => (row[column] ? [[column, String(row[column])]] : [])));

const formulaOf = (row: CommandRow, of: keyof typeof FORMULA_COLUMNS) => element(FORMULA, { Id: FORMULA, ...attributesFrom(row, FORMULA_COLUMNS[of]) });

function clickOf(row: CommandRow): XmlElement[] {
    if (row.onclickeventtype === RUNS.formula) return [formulaOf(row, "click")];
    if (row.onclickeventtype !== RUNS.script) return [];
    const { OnClickEventJavaScriptWebResourceId: library, onclickeventjavascriptfunctionname: name, [PARAMETERS]: parameters } = row;
    const says = { ...(library && { Library: libraryReference(library.name) }), FunctionName: name ?? "" };
    const known = parametersIn(parameters ?? "");
    return [known ? element("JavaScriptFunction", says, known) : element("JavaScriptFunction", { ...says, [PARAMETERS]: parameters ?? "" })];
}

/** Marks what stands for a row. No ribbon has this attribute. */
const MARK = { [MODERN]: "true" };

const nameIn = ({ uniquename, name }: Pick<RuleRow, "uniquename" | "name">): XmlElement["attributes"] =>
    name && name !== rowNameOf(uniquename) ? { [ROW_NAME]: name } : {};

function rulePart(row: RuleRow): RibbonPart[] {
    const { uniquename: id, type, definition } = row;
    const rules = rulesIn(definition);
    const kind = type === RULE_ROW_TYPES.DisplayRule ? "DisplayRule" : "EnableRule";
    // Nobody knows what another one asks for. The button goes on naming it.
    return rules ? [{ id, xml: element(kind, { Id: id, ...MARK, name: definitionId(definition), ...nameIn(row) }, rules) }] : [];
}

function commandPart(row: CommandRow): RibbonPart {
    const { uniquename: id, visibilitytype } = row;
    const rules = visibilitytype === BY.rules ? row.appaction_appactionrule_classicrules : [];
    const named = (name: keyof typeof RULE_ROW_TYPES) =>
        rules.filter(({ type }) => type === RULE_ROW_TYPES[name]).map((rule) => element(name, { Id: rule.uniquename }));
    const lists = [
        element("EnableRules", {}, visibilitytype === BY.formula ? [formulaOf(row, "visibility")] : named("EnableRule")),
        element("DisplayRules", {}, named("DisplayRule")),
        element("Actions", {}, clickOf(row)),
    ];
    return { id, xml: element("CommandDefinition", { Id: id, ...MARK }, lists) };
}

const textsOf = (row: CommandRow): XmlElement["attributes"] =>
    Object.fromEntries(Object.entries(TEXT_COLUMNS).flatMap(([attribute, column]) => (row[column] ? [[attribute, row[column]]] : [])));

const KEPT = Object.keys(KEPT_COLUMNS) as Array<keyof typeof KEPT_COLUMNS>;

/** @param sequence Its number among its neighbours. */
function controlOf(row: CommandRow, sequence: number | null, rows: CommandRow[]): XmlElement {
    const { uniquename: id, type, fonticon, IconWebResourceId: icon, AppModuleId: app } = row;
    const image = icon ? webResourceImage(icon.name) : fonticon;
    const says = {
        ...(isCommand(row) && { Command: id }),
        ...textsOf(row),
        ...(sequence !== null && { Sequence: String(sequence) }),
        ...attributesFrom(row, KEPT),
        ...nameIn(row),
        ...(image && { ModernImage: image }),
        ...(icon && fonticon && { [FONT_ICON]: fonticon }),
        ...(app && { [APP.name]: app.name, [APP.id]: app.appmoduleid }),
    };
    const inside = rows
        .filter((each) => each.ParentAppActionId?.uniquename === id)
        .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
        .map((each) => controlOf(each, each.sequence, rows));
    if (isGroup(row)) return element("MenuSection", { Id: `${id}.Section`, ...says }, [element("Controls", { Id: id }, inside)]);
    const attributes = { Id: id, ...says };
    if (type === ROW_TYPES.FlyoutAnchor || type === ROW_TYPES.SplitButton)
        return element(type === ROW_TYPES.FlyoutAnchor ? "FlyoutAnchor" : "SplitButton", attributes, [element("Menu", { Id: `${id}.Menu` }, inside)]);
    return element("Button", attributes);
}

function partsOf(rows: CommandRow[]): RibbonPart[] {
    const known = new Set(rows.map(({ uniquename }) => uniquename));
    const actions = rows
        .filter((row) => !known.has(row.ParentAppActionId?.uniquename ?? ""))
        .map((row) => {
            const { uniquename: id, sequence, location, ParentAppActionId: parent } = row;
            // Behind a menu of somebody else stands its group, and in the bar the one the number names.
            const place = parent ? parent.uniquename : modernPlace(location, Math.floor((sequence ?? 0) / BUTTONS_IN_GROUP));
            const control = controlOf(row, parent || sequence === null ? sequence : sequence % BUTTONS_IN_GROUP, rows);
            const attributes = { Id: id, Location: `${place}._children`, Sequence: "100", ...MARK, location: String(location) };
            return { id, xml: element("CustomAction", attributes, [element("CommandUIDefinition", {}, [control])]) };
        });
    return [...actions, ...rows.filter(isCommand).map(commandPart)];
}

/** What somebody has made for a table in this environment, in every bar, also what is off, and rules nothing uses. */
export async function loadOwnModern(client: DataverseClient, table: string): Promise<RibbonPart[]> {
    const [commands, rules] = await Promise.all([
        loadCommands(client, ownCommands(table)),
        getRows<RuleRow>(client, collectionUrl("appactionrules", { select: RULE_COLUMNS, filter: ownRules(table) })),
    ]);
    const { rows, labels } = await withLabels(client, commands);
    return [...partsOf(rows), ...rules.flatMap(rulePart), ...labels];
}

/** The bar of the app with its modern commands, also the ones that only one app shows. */
export async function loadBar(client: DataverseClient, table: Table, location: BarLocation): Promise<AppBar> {
    // Dataverse refuses modern commands there.
    if (location === "top") return loadAppBar(client, table, location);
    // Those of the table and those every table gets.
    const here = `${OF_NO_RIBBON} and location eq ${ROW_CONTEXTS.indexOf(APP_CONTEXT[location])}`;
    const [bar, all] = await Promise.all([
        loadAppBar(client, table, location),
        loadCommands(client, `${here} and ${ofTable(table.name)} or ${here} and context eq 0`),
    ]);
    // An inactive one still shows, as was measured in the real app.
    const rows = all.filter(({ hidden, isdisabled }) => !hidden && !isdisabled);
    const rules = new Map(rows.flatMap((row) => row.appaction_appactionrule_classicrules).map((rule) => [`${rule.type}|${rule.uniquename}`, rule]));
    const ribbonWith = (parts: RibbonPart[]): OwnRibbon => ({ table: table.name, parts });
    return draftBar(bar, ribbonWith([]), ribbonWith([...partsOf(rows), ...[...rules.values()].flatMap(rulePart)]));
}
