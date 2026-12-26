/** The way back from the parts of a ribbon to the rows of modern commands, and what is different between two states of them. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { labelIdOf, webResourceName } from "./conditions";
import { isModernGroup, numberOfGroup } from "./location";
import {
    APP,
    BUTTONS_IN_GROUP,
    BY,
    FONT_ICON,
    FORMULA_COLUMNS,
    isModernPart,
    KEPT_COLUMNS,
    PARAMETERS,
    ROW_NAME,
    ROW_TYPES,
    rowNameOf,
    RULE_ROW_TYPES,
    RUNS,
    TEXT_COLUMNS,
    type TextColumn,
} from "./modernParts";
import { definitionOf } from "./modernRules";
import { FORMULA } from "./ownChains";
import type { OwnRibbon } from "./ownRibbon";
import { placeOf, WEB_RESOURCE } from "./references";
import { storedParameters } from "./storedJson";

export type Value = string | number | boolean | null;

/** What a command can point to, by the property that does, with the set of the other row. */
export const LINKS = {
    ParentAppActionId: "appactions",
    AppModuleId: "appmodules",
    IconWebResourceId: "webresourceset",
    OnClickEventJavaScriptWebResourceId: "webresourceset",
    OnClickEventFormulaComponentLibraryId: "canvasapps",
    VisibilityFormulaComponentLibraryId: "canvasapps",
} as const;
export type Link = keyof typeof LINKS;

export interface ModernRow {
    set: "appactions" | "appactionrules";
    /** The unique name. */
    id: string;
    /** What Dataverse only takes for a new row. */
    fixed: Record<string, Value>;
    columns: Record<string, Value>;
    /** What a text says in the languages that have another one than its column, by their codes. */
    texts: Partial<Record<TextColumn, Record<string, string>>>;
    /** Web resources and other commands by their names, everything else by its id. */
    links: Partial<Record<Link, string | null>>;
    /** The unique names of its rules. */
    rules: string[];
}

const childrenOf = (element: XmlElement | undefined, list: string) =>
    element
        ? elementsOf(element)
              .filter(({ name }) => name === list)
              .flatMap(elementsOf)
        : [];

/** The columns of a formula. All of them say nothing where there is none. */
const formulaColumns = (formula: XmlElement | undefined, of: keyof typeof FORMULA_COLUMNS) => {
    const [library, ...others] = FORMULA_COLUMNS[of];
    return { library: formula?.attributes[library] ?? null, columns: Object.fromEntries(others.map((name) => [name, formula?.attributes[name] ?? null])) };
};

/** What a row says about the click and the rules of a button. */
function rowOfCommand(command: XmlElement | undefined): Pick<ModernRow, "columns" | "links" | "rules"> {
    const [action, ...others] = childrenOf(command, "Actions");
    if (others.length) throw new Error(`The modern command ${command?.attributes.Id} can only do one thing.`);
    const isScript = action?.name === "JavaScriptFunction";
    if (action && !isScript && action.name !== FORMULA) throw new Error(`A modern command cannot have a <${action.name}>.`);
    const conditions = ["EnableRules", "DisplayRules"].flatMap((list) => childrenOf(command, list));
    const formula = conditions.find(({ name }) => name === FORMULA);
    // Dataverse gives them back in any order.
    const rules = conditions.flatMap(({ name, attributes }) => (name === FORMULA ? [] : (attributes.Id ?? []))).sort();
    const click = formulaColumns(isScript ? undefined : action, "click");
    const visibility = formulaColumns(formula, "visibility");
    return {
        columns: {
            onclickeventtype: !action ? RUNS.nothing : isScript ? RUNS.script : RUNS.formula,
            onclickeventjavascriptfunctionname: (isScript && action.attributes.FunctionName) || null,
            [PARAMETERS]: isScript ? (action.attributes[PARAMETERS] ?? storedParameters(action)) : null,
            visibilitytype: formula ? BY.formula : rules.length ? BY.rules : BY.nothing,
            ...click.columns,
            ...visibility.columns,
        },
        links: {
            OnClickEventJavaScriptWebResourceId: (isScript && webResourceName(action.attributes.Library ?? "")) || null,
            OnClickEventFormulaComponentLibraryId: click.library,
            VisibilityFormulaComponentLibraryId: visibility.library,
        },
        rules,
    };
}

const isRuleName = (name: string): name is keyof typeof RULE_ROW_TYPES => name in RULE_ROW_TYPES;

/** What a text says to somebody with this language. */
export const textFor = ({ columns, texts }: ModernRow, column: TextColumn, language: string): string =>
    texts[column]?.[language] ?? String(columns[column] ?? "");

/** Every row a ribbon stands for, by its unique name. A menu comes before its groups, and a group before its entries. */
export function rowsOf({ table, parts }: OwnRibbon): Map<string, ModernRow> {
    const modern = parts.filter(isModernPart);
    const commands = new Map(modern.flatMap(({ id, xml }) => (xml.name === "CommandDefinition" ? [[id, xml]] : [])));
    const labels = new Map(modern.flatMap(({ id, xml }) => (xml.name === "LocLabel" ? [[id, xml]] : [])));
    const base = (id: string, { [ROW_NAME]: name = rowNameOf(id) }: XmlElement["attributes"]) => ({ uniquename: id, name, context: 1, contextvalue: table });

    /** The first language of a label is the one the environment was made in, and counts for everybody who has no other text. */
    function textsIn(attributes: XmlElement["attributes"]): Pick<ModernRow, "columns" | "texts"> {
        const [columns, texts]: [ModernRow["columns"], ModernRow["texts"]] = [{}, {}];
        for (const [attribute, column] of Object.entries(TEXT_COLUMNS)) {
            const stored = attributes[attribute] || null;
            const label = labels.get(labelIdOf(stored ?? "") ?? "");
            const titles = label ? withDescendants(label).filter(({ name }) => name === "Title") : [];
            const [first, ...others] = titles.map(({ attributes: { languagecode = "", description = "" } }) => [languagecode, description] as const);
            columns[column] = first ? first[1] : stored;
            const different = others.filter(([, text]) => text !== first?.[1]);
            if (different.length) texts[column] = Object.fromEntries(different);
        }
        return { columns, texts };
    }

    function rowsIn(control: XmlElement, parent: string | null, group: number | null, location: number): ModernRow[] {
        const { attributes: a, name } = control;
        const isGroup = name === "MenuSection";
        const [list] = isGroup ? elementsOf(control) : [];
        const id = (isGroup ? list?.attributes.Id : a.Id) ?? "";
        const sequence = a.Sequence === undefined ? null : Number(a.Sequence);
        const isPicture = WEB_RESOURCE.test(a.ModernImage ?? "");
        const command = rowOfCommand(commands.get(id));
        const says = textsIn(a);
        const kept = Object.entries(KEPT_COLUMNS).map(([column, nothing]): [string, Value] => {
            const value = a[column];
            if (value === undefined) return [column, nothing];
            return [column, typeof nothing === "boolean" ? value === "true" : column === "buttonsequencepriority" ? Number(value) : value];
        });
        const row: ModernRow = {
            set: "appactions",
            id,
            fixed: { ...base(id, a), location, origin: 0 },
            columns: {
                type: ROW_TYPES[name as keyof typeof ROW_TYPES],
                sequence: group === null || sequence === null ? sequence : group * BUTTONS_IN_GROUP + sequence,
                fonticon: (!isPicture && a.ModernImage) || a[FONT_ICON] || null,
                ...says.columns,
                ...Object.fromEntries(kept),
                ...command.columns,
            },
            texts: says.texts,
            links: {
                ...command.links,
                ParentAppActionId: parent,
                AppModuleId: a[APP.id] ?? null,
                IconWebResourceId: isPicture ? webResourceName(a.ModernImage ?? "") : null,
            },
            rules: command.rules,
        };
        const inside = isGroup ? elementsOf(control).flatMap(elementsOf) : childrenOf(control, "Menu");
        return [row, ...inside.flatMap((each) => rowsIn(each, id, null, location))];
    }

    const rows = modern.flatMap(({ id, xml }): ModernRow[] => {
        if (xml.name === "CustomAction") {
            const place = placeOf(xml);
            const [parent, group] = isModernGroup(place) ? [null, numberOfGroup(place)] : [place, null];
            return childrenOf(xml, "CommandUIDefinition").flatMap((control) => rowsIn(control, parent, group, Number(xml.attributes.location)));
        }
        if (!isRuleName(xml.name)) return [];
        const type = RULE_ROW_TYPES[xml.name];
        const columns = { definition: definitionOf(xml.attributes.name ?? id, xml) };
        return [{ set: "appactionrules", id, fixed: { ...base(id, xml.attributes), type }, columns, texts: {}, links: {}, rules: [] }];
    });
    const byName = new Map(rows.map((row) => [row.id, row]));
    if (byName.size < rows.length) throw new Error("A modern command and one of its rules have the same name.");
    return byName;
}

/** Dataverse never changes the name of a row, and says nothing when somebody tries. It finds a web resource whatever the case of its name. */
const meaningOf = ({ fixed, links, ...row }: ModernRow) =>
    JSON.stringify([
        { ...row, fixed: { ...fixed, name: null } },
        Object.entries(links).map(([link, to]) => (LINKS[link as Link] === "webresourceset" ? to?.toLowerCase() : to)),
    ]);
const isSame = (a: ModernRow, b: ModernRow) => meaningOf(a) === meaningOf(b);

/** What is different between the rows of two states. A row is new where it has no old one. */
export function differencesOf(current: OwnRibbon, draft: OwnRibbon) {
    const [before, after] = [rowsOf(current), rowsOf(draft)];
    // Dataverse keeps the app of a row, so one for another app has to be made anew, with everything in its menu.
    const again = new Set<string>();
    for (const { id, links } of before.values()) {
        const row = after.get(id);
        if ((row && row.links.AppModuleId !== links.AppModuleId) || again.has(links.ParentAppActionId ?? "")) again.add(id);
    }
    const changed = [...after.values()].flatMap((row) => {
        const old = (!again.has(row.id) && before.get(row.id)) || null;
        return old && isSame(old, row) ? [] : [{ old, row }];
    });
    return {
        changed,
        gone: [...before.values()].filter(({ id }) => !after.has(id)),
        /** The old rows that go before anything else comes. A menu comes before its entries. */
        again: [...before.values()].filter(({ id }) => again.has(id)),
    };
}

/**
 * Which rows are new or different in a state, and which are gone. The same may be written in more than one way, so only the rows tell whether
 * two states of modern commands mean the same.
 */
export function changedRows(current: OwnRibbon, draft: OwnRibbon): { changed: string[]; gone: string[] } {
    const { changed, gone } = differencesOf(current, draft);
    return { changed: changed.map(({ row }) => row.id), gone: gone.map(({ id }) => id) };
}
