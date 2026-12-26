/**
 * The way back from the parts of a ribbon to the rows of modern commands, and what has to be sent to get from one state to another. Dataverse
 * takes all of it in one transaction: everything or nothing. Tried on a real environment.
 */
import type { DataverseClient, RowRequest } from "../ports";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import { elementsOf, type XmlElement } from "../xml/xml";
import { webResourceName } from "./conditions";
import { isModernGroup, numberOfGroup } from "./location";
import { ownCommands } from "./modernCommands";
import {
    APP,
    BUTTONS_IN_GROUP,
    BY,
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
} from "./modernParts";
import { definitionOf, rawParameter } from "./modernRules";
import { FORMULA } from "./ownChains";
import type { OwnRibbon } from "./ownRibbon";
import { parametersOf } from "./parameters";
import { placeOf } from "./references";

type Value = string | number | boolean | null;

/** What a command can point to, by the property that does, with the set of the other row. */
const LINKS = {
    ParentAppActionId: "appactions",
    AppModuleId: "appmodules",
    IconWebResourceId: "webresourceset",
    OnClickEventJavaScriptWebResourceId: "webresourceset",
    OnClickEventFormulaComponentLibraryId: "canvasapps",
    VisibilityFormulaComponentLibraryId: "canvasapps",
} as const;
type Link = keyof typeof LINKS;
/** The relationship of a command and its rules. */
const HAS_RULE = "appaction_appactionrule_classicrules";

export interface ModernRow {
    set: "appactions" | "appactionrules";
    /** The unique name. */
    id: string;
    /** What Dataverse only takes for a new row. */
    fixed: Record<string, Value>;
    columns: Record<string, Value>;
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
    const parameters = isScript && parametersOf(action).map((each) => rawParameter(each, true));
    return {
        columns: {
            onclickeventtype: !action ? RUNS.nothing : isScript ? RUNS.script : RUNS.formula,
            onclickeventjavascriptfunctionname: (isScript && action.attributes.FunctionName) || null,
            [PARAMETERS]: parameters
                ? (!parameters.length && action.attributes[PARAMETERS]) ||
                  JSON.stringify(parameters.map(({ ParameterType, Value }) => ({ type: ParameterType, value: Value })))
                : null,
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

const WEB_RESOURCE = /^\$webresource:/i;

const isRuleName = (name: string): name is keyof typeof RULE_ROW_TYPES => name in RULE_ROW_TYPES;

/** Every row a ribbon stands for, by its unique name. A menu comes before its groups, and a group before its entries. */
export function rowsOf({ table, parts }: OwnRibbon): Map<string, ModernRow> {
    const modern = parts.filter(isModernPart);
    const commands = new Map(modern.flatMap(({ id, xml }) => (xml.name === "CommandDefinition" ? [[id, xml]] : [])));
    const base = (id: string, { [ROW_NAME]: name = rowNameOf(id) }: XmlElement["attributes"]) => ({ uniquename: id, name, context: 1, contextvalue: table });

    function rowsIn(control: XmlElement, parent: string | null, group: number | null, location: number): ModernRow[] {
        const { attributes: a, name } = control;
        const isGroup = name === "MenuSection";
        const [list] = isGroup ? elementsOf(control) : [];
        const id = (isGroup ? list?.attributes.Id : a.Id) ?? "";
        const sequence = a.Sequence === undefined ? null : Number(a.Sequence);
        const isPicture = WEB_RESOURCE.test(a.ModernImage ?? "");
        const command = rowOfCommand(isGroup ? undefined : commands.get(id));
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
                fonticon: (!isPicture && a.ModernImage) || null,
                ...Object.fromEntries(Object.entries(TEXT_COLUMNS).map(([attribute, column]) => [column, a[attribute] || null])),
                ...Object.fromEntries(kept),
                ...command.columns,
            },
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
        return [{ set: "appactionrules", id, fixed: { ...base(id, xml.attributes), type }, columns, links: {}, rules: [] }];
    });
    return new Map(rows.map((row) => [row.id, row]));
}

const isSame = (a: ModernRow, b: ModernRow) => JSON.stringify(a) === JSON.stringify(b);

/** What is different between the rows of two states. */
function differencesOf(current: OwnRibbon, draft: OwnRibbon) {
    const [before, after] = [rowsOf(current), rowsOf(draft)];
    const changed = [...after.values()].flatMap((row) => {
        const old = before.get(row.id) ?? null;
        return old && isSame(old, row) ? [] : [{ old, row }];
    });
    return { changed, gone: [...before.values()].filter(({ id }) => !after.has(id)) };
}

/**
 * Which rows are new or different in a state, and which are gone. The same may be written in more than one way, so only the rows tell whether
 * two states of modern commands mean the same.
 */
export function changedRows(current: OwnRibbon, draft: OwnRibbon): { changed: string[]; gone: string[] } {
    const { changed, gone } = differencesOf(current, draft);
    return { changed: changed.map(({ row }) => row.id), gone: gone.map(({ id }) => id) };
}

const COMPONENTS = { appactions: "appaction", appactionrules: "appactionrule" } as const;
const KEYS = { appactions: "appactionid", appactionrules: "appactionruleid" } as const;

const named = (column: string, names: string[]) => names.map((name) => `${column} eq ${textLiteral(name)}`).join(" or ");

/** The numbers Dataverse has given the two kinds of rows as parts of a solution. They differ between environments. */
export async function loadComponentTypes(client: DataverseClient): Promise<Record<ModernRow["set"], number>> {
    const url = collectionUrl("solutioncomponentdefinitions", { select: ["name", "solutioncomponenttype"], filter: named("name", Object.values(COMPONENTS)) });
    const rows = await getRows<{ name: string; solutioncomponenttype: number }>(client, url);
    const typeOf = (set: ModernRow["set"]) => {
        const type = rows.find(({ name }) => name === COMPONENTS[set])?.solutioncomponenttype;
        if (type === undefined) throw new Error(`The environment does not say which kind of component a ${COMPONENTS[set]} is.`);
        return type;
    };
    return { appactions: typeOf("appactions"), appactionrules: typeOf("appactionrules") };
}

/**
 * The requests that turn the modern commands of the environment into those of a draft, in the order Dataverse needs. Whatever the draft has
 * changed also goes into the solution, even when an earlier publish has already brought it into the environment.
 * @param solution The unique name.
 */
export async function requestsFor(
    client: DataverseClient,
    { base, current, draft }: Record<"base" | "current" | "draft", OwnRibbon>,
    solution: string,
): Promise<RowRequest[]> {
    const { changed, gone } = differencesOf(current, draft);
    const forSolution = [...new Map([...differencesOf(base, draft).changed, ...changed].map(({ row }) => [row.id, row])).values()];
    if (!forSolution.length && !gone.length) return [];
    const { table } = draft;
    const linksOf = (rows: ModernRow[], set: string) =>
        rows.flatMap(({ links }) => Object.entries(links).flatMap(([link, to]) => (to !== null && LINKS[link as Link] === set ? [to] : [])));
    const rows = changed.map(({ row }) => row);
    const neededRules = [
        ...new Set([...[...forSolution, ...rows].flatMap((row) => (row.set === "appactionrules" ? [row.id] : row.rules)), ...gone.map(({ id }) => id)]),
    ];
    const pictures = [...new Set(linksOf(rows, "webresourceset"))];
    const parents = linksOf(rows, "appactions").filter((id) => !rows.some((row) => row.id === id));

    interface Stored {
        appactionid: string;
        uniquename: string;
        [HAS_RULE]: Array<{ appactionruleid: string; uniquename: string }>;
    }
    const expand = [`${HAS_RULE}($select=appactionruleid,uniquename)`];
    const [stored, otherParents, rules, webResources, types, [entity]] = await Promise.all([
        getRows<Stored>(client, collectionUrl("appactions", { select: ["appactionid", "uniquename"], expand, filter: ownCommands(table) })),
        parents.length
            ? getRows<Stored>(client, collectionUrl("appactions", { select: ["appactionid", "uniquename"], filter: named("uniquename", parents) }))
            : [],
        neededRules.length
            ? getRows<{ appactionruleid: string; uniquename: string }>(
                  client,
                  collectionUrl("appactionrules", { select: ["appactionruleid", "uniquename"], filter: named("uniquename", neededRules) }),
              )
            : [],
        pictures.length
            ? getRows<{ webresourceid: string; name: string }>(
                  client,
                  collectionUrl("webresourceset", { select: ["webresourceid", "name"], filter: named("name", pictures) }),
              )
            : [],
        loadComponentTypes(client),
        getRows<{ MetadataId: string }>(client, collectionUrl("EntityDefinitions", { select: ["MetadataId"], filter: named("LogicalName", [table]) })),
    ]);
    const ids: Record<string, Map<string, string>> = {
        appactions: new Map([...otherParents, ...stored].map((row) => [row.uniquename, row.appactionid])),
        appactionrules: new Map(rules.map((row) => [row.uniquename, row.appactionruleid])),
        webresourceset: new Map(webResources.map((row) => [row.name.toLowerCase(), row.webresourceid])),
    };
    for (const { old, row } of changed) if (!old) ids[row.set]?.set(row.id, crypto.randomUUID());
    const idOf = (set: string, name: string) => {
        const known = ids[set];
        const id = known ? known.get(set === "webresourceset" ? name.toLowerCase() : name) : name;
        if (id === undefined) throw new Error(`The environment does not have ${name}.`);
        return id;
    };
    const addressOf = (set: string, name: string) => `${set}(${idOf(set, name)})`;
    const linked = new Map(stored.map((row) => [row.uniquename, row[HAS_RULE].map(({ uniquename }) => uniquename)]));

    const linksIn = (row: ModernRow, old: ModernRow | null) =>
        Object.entries(row.links).flatMap(([link, to]): Array<[string, Value]> => {
            if (to === (old?.links[link as Link] ?? null)) return [];
            return [[`${link}@odata.bind`, to === null ? null : `/${addressOf(LINKS[link as Link], to)}`]];
        });
    const columnsIn = (row: ModernRow, old: ModernRow | null) =>
        Object.entries(row.columns).filter(([column, value]) => (old ? old.columns[column] !== value : value !== null));

    const says = (row: ModernRow, old: ModernRow | null): Record<string, unknown> => Object.fromEntries([...columnsIn(row, old), ...linksIn(row, old)]);

    function create(row: ModernRow): RowRequest {
        const body = {
            [KEYS[row.set]]: idOf(row.set, row.id),
            ...row.fixed,
            ...says(row, null),
            ...(entity && { "ContextEntity@odata.bind": `/entities(${entity.MetadataId})` }),
            ...(row.rules.length && { [`${HAS_RULE}@odata.bind`]: row.rules.map((rule) => `/${addressOf("appactionrules", rule)}`) }),
        };
        return { method: "POST", url: row.set, body };
    }
    function update(row: ModernRow, old: ModernRow): RowRequest[] {
        const address = addressOf(row.set, row.id);
        const body = says(row, old);
        // A button may still have rules that no longer count, because it goes by a formula.
        const added = row.rules.filter((rule) => !linked.get(row.id)?.includes(rule));
        return [
            ...(Object.keys(body).length ? [{ method: "PATCH" as const, url: address, body }] : []),
            ...added.map((rule) => ({
                method: "POST" as const,
                url: `${address}/${HAS_RULE}/$ref`,
                body: { "@odata.id": addressOf("appactionrules", rule) },
            })),
        ];
    }

    const goneIds = new Set(gone.map(({ id }) => id));
    const unlinked = [...linked].flatMap(([command, itsRules]) => {
        const change = changed.find(({ row }) => row.id === command);
        const isLeft = (rule: string) => goneIds.has(rule) || goneIds.has(command) || (change?.old?.rules.includes(rule) && !change.row.rules.includes(rule));
        const ruleIds = stored.find(({ uniquename }) => uniquename === command)?.[HAS_RULE] ?? [];
        return itsRules.filter(isLeft).map((rule): RowRequest => {
            const id = ruleIds.find(({ uniquename }) => uniquename === rule)?.appactionruleid ?? "";
            return { method: "DELETE", url: `${addressOf("appactions", command)}/${HAS_RULE}(${id})/$ref` };
        });
    });
    const inSet = (set: ModernRow["set"]) => changed.filter(({ row }) => row.set === set);
    const written = [...inSet("appactionrules"), ...inSet("appactions")];
    const removed = [...gone.filter(({ set }) => set === "appactions").reverse(), ...gone.filter(({ set }) => set === "appactionrules")];
    return [
        ...written.flatMap(({ old, row }) => (old ? update(row, old) : [create(row)])),
        ...unlinked,
        ...removed.map((row): RowRequest => ({ method: "DELETE", url: addressOf(row.set, row.id) })),
        ...forSolution.map((row): RowRequest => ({
            method: "POST",
            url: "AddSolutionComponent",
            body: {
                ComponentId: idOf(row.set, row.id),
                ComponentType: types[row.set],
                SolutionUniqueName: solution,
                AddRequiredComponents: false,
            },
        })),
    ];
}
