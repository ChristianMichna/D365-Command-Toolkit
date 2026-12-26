/**
 * Modern commands. The app draws them in the same bar as the buttons of the ribbon, but Dataverse keeps each as a row of its own. The tool
 * reads them as if the ribbon had them: a button with a command, whose rules stand beside it. So whatever explains a ribbon explains them
 * too. Everything about the rows was measured on a real environment.
 */
import type { DataverseClient } from "../ports";
import type { Table } from "../solutions";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import type { XmlElement } from "../xml/xml";
import { loadAppBar, type AppBar } from "./appBar";
import { draftBar } from "./draftBar";
import { APP_RULE, checksOfApp, type RawRule } from "./conditions";
import { webResourceImage } from "./icon";
import { modernGroup, type BarLocation } from "./location";
import { MODERN, ONLY_IN_APP } from "./ownButtons";
import { FORMULA } from "./ownChains";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { element } from "./ribbonEdits";

/** The kinds of rows. A menu holds groups, and those hold its entries. */
const [MENU, SPLIT_BUTTON, GROUP] = [1, 2, 3];
/** The bars a row can name. There is also 3 for the related tab, which the tool does not show. */
const ROW_LOCATION: Record<BarLocation, number> = { form: 0, view: 1, subgrid: 2 };
/** What decides whether the button appears. */
const [BY_FORMULA, BY_RULES] = [1, 2];
/** Without the rows Dataverse has made from buttons of the ribbon. The ribbon has them already. */
const OF_NO_RIBBON = "origin eq 0";

interface RuleRow {
    uniquename: string;
    /** 0 for an enable rule, 1 for a display rule. */
    type: number;
    /** A rule as the data of the app has it. */
    definition: string;
}

interface CommandRow {
    uniquename: string;
    type: number;
    /** All numbers in one: 100100057 is the button 57 in the group 10 of the tab 100. */
    sequence: number | null;
    buttonlabeltext: string | null;
    fonticon: string | null;
    hidden: boolean | null;
    isdisabled: boolean | null;
    visibilitytype: number | null;
    ParentAppActionId: { uniquename: string } | null;
    IconWebResourceId: { name: string } | null;
    AppModuleId: { name: string } | null;
    appaction_appactionrule_classicrules: RuleRow[];
}

const COLUMNS = ["uniquename", "type", "sequence", "buttonlabeltext", "fonticon", "hidden", "isdisabled", "visibilitytype"];
const EXPANDED = [
    "ParentAppActionId($select=uniquename)",
    "IconWebResourceId($select=name)",
    "AppModuleId($select=name)",
    "appaction_appactionrule_classicrules($select=uniquename,type,definition)",
];

/** The commands of one bar: those of the table and those every table gets. */
function loadCommands(client: DataverseClient, table: string, location: BarLocation): Promise<CommandRow[]> {
    const here = `${OF_NO_RIBBON} and location eq ${ROW_LOCATION[location]}`;
    const filter = `${here} and context eq 1 and contextvalue eq ${textLiteral(table)} or ${here} and context eq 0`;
    return getRows(client, collectionUrl("appactions", { select: COLUMNS, expand: EXPANDED, filter }));
}

const isGroup = ({ type }: CommandRow) => type === GROUP;

/** The checks of a rule. Null when Dataverse holds something nobody can read, so that this rule alone is unknown and not the whole bar. */
function checksIn({ definition }: RuleRow): XmlElement[] | null {
    try {
        const { Rules } = JSON.parse(definition) as { Rules: RawRule[] };
        // It throws when it cannot tell what they mean.
        checksOfApp(Rules);
        return Rules.map((each) => element(APP_RULE.name, { [APP_RULE.content]: JSON.stringify(each) }));
    } catch {
        return null;
    }
}

function commandParts(row: CommandRow): RibbonPart[] {
    const { uniquename: id, visibilitytype } = row;
    const rules = visibilitytype === BY_RULES ? row.appaction_appactionrule_classicrules : [];
    const named = (name: string, type: number) => rules.filter((rule) => rule.type === type).map((rule) => element(name, { Id: rule.uniquename }));
    const lists = [
        element("EnableRules", {}, visibilitytype === BY_FORMULA ? [element(FORMULA, {})] : named("EnableRule", 0)),
        element("DisplayRules", {}, named("DisplayRule", 1)),
    ];
    const command = { id, xml: element("CommandDefinition", { Id: id }, lists) };
    return [
        command,
        ...rules.flatMap((rule) => {
            const checks = checksIn(rule);
            return checks ? [{ id: rule.uniquename, xml: element(rule.type === 1 ? "DisplayRule" : "EnableRule", { Id: rule.uniquename }, checks) }] : [];
        }),
    ];
}

/** @param sequence Its number among its neighbours. */
function controlOf(row: CommandRow, sequence: number, rows: CommandRow[]): XmlElement {
    const { uniquename: id, type, buttonlabeltext, fonticon, IconWebResourceId: icon, AppModuleId: app } = row;
    const image = icon ? webResourceImage(icon.name) : fonticon?.replace("$clientsvg:", "");
    const attributes = {
        Id: id,
        Command: id,
        ...(buttonlabeltext && { LabelText: buttonlabeltext }),
        Sequence: String(sequence),
        ...(image && { ModernImage: image }),
        ...(app && { [ONLY_IN_APP]: app.name }),
    };
    if (type !== MENU && type !== SPLIT_BUTTON) return element("Button", attributes);
    const inside = (parent: CommandRow) =>
        rows.filter((each) => each.ParentAppActionId?.uniquename === parent.uniquename).sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
    const sections = inside(row)
        .filter(isGroup)
        .map((group) => {
            const entries = inside(group).map((entry) => controlOf(entry, entry.sequence ?? 0, rows));
            return element("MenuSection", { Id: `${group.uniquename}.Section` }, [element("Controls", { Id: group.uniquename }, entries)]);
        });
    return element(type === MENU ? "FlyoutAnchor" : "SplitButton", attributes, [element("Menu", { Id: `${id}.Menu` }, sections)]);
}

const BUTTONS_IN_GROUP = 10_000;

function partsOf(all: CommandRow[], location: BarLocation): RibbonPart[] {
    // An inactive one still shows, as was measured in the real app.
    const rows = all.filter(({ hidden, isdisabled }) => !hidden && !isdisabled);
    const actions = rows
        .filter((row) => row.ParentAppActionId === null && !isGroup(row))
        .map((row) => {
            const { uniquename: id, sequence } = row;
            const number = sequence ?? 0;
            const control = controlOf(row, number % BUTTONS_IN_GROUP, rows);
            const Location = `${modernGroup(location, Math.floor(number / BUTTONS_IN_GROUP))}._children`;
            return {
                id,
                xml: element("CustomAction", { Id: id, Location, Sequence: "100", [MODERN]: "true" }, [element("CommandUIDefinition", {}, [control])]),
            };
        });
    const definitions = rows.filter((row) => !isGroup(row)).flatMap(commandParts);
    return [...actions, ...new Map(definitions.map((part) => [`${part.xml.name}|${part.id}`, part])).values()];
}

/** The bar of the app with its modern commands, also the ones that only one app shows. */
export async function loadBar(client: DataverseClient, table: Table, location: BarLocation): Promise<AppBar> {
    const [bar, rows] = await Promise.all([loadAppBar(client, table, location), loadCommands(client, table.name, location)]);
    const ribbonWith = (parts: RibbonPart[]): OwnRibbon => ({ table: table.name, parts });
    return draftBar(bar, ribbonWith([]), ribbonWith(partsOf(rows, location)));
}
