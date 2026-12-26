/**
 * What has to be sent to get from one state of modern commands to another. Dataverse takes all of it in one transaction: everything or
 * nothing. Tried on a real environment.
 */
import { loadLanguages } from "../languages";
import type { DataverseClient, RowRequest } from "../ports";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import { ownCommands } from "./modernCommands";
import { BY, HAS_RULE, TEXT_COLUMNS, type TextColumn } from "./modernParts";
import { differencesOf, LINKS, rowsOf, textFor, type Link, type ModernRow, type Value } from "./modernRows";
import { titlesRequest } from "./modernTexts";
import type { OwnRibbon } from "./ownRibbon";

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

type Changes = ReturnType<typeof differencesOf> & {
    /** What the solution has to hold afterwards. */
    forSolution: ModernRow[];
};
/** What the environment knows of the rows and of what they point to. */
interface Known {
    /** By set and name. Whatever is not in here is named by its id already. */
    ids: Record<string, Map<string, string>>;
    /** The rules Dataverse has for a command, by its unique name. They may be more than those that count. */
    linked: Map<string, Array<{ id: string; name: string }>>;
    types: Record<ModernRow["set"], number>;
    /** The id of the definition of the table. */
    tableId: string | undefined;
    /** Those of the environment. */
    languages: string[];
}

async function loadKnown(client: DataverseClient, table: string, { changed, gone, forSolution }: Changes): Promise<Known> {
    const rows = changed.map(({ row }) => row);
    const linksTo = (set: string) => [
        ...new Set(rows.flatMap(({ links }) => Object.entries(links).flatMap(([link, to]) => (to !== null && LINKS[link as Link] === set ? [to] : [])))),
    ];
    const idsIn = async (set: string, id: string, name: string, names: string[]) => {
        const found = names.length ? await getRows<Record<string, string>>(client, collectionUrl(set, { select: [id, name], filter: named(name, names) })) : [];
        return found.map((row): [string, string] => [row[name] ?? "", row[id] ?? ""]);
    };
    const rules = [
        ...new Set([...[...forSolution, ...rows].flatMap((row) => (row.set === "appactionrules" ? [row.id] : row.rules)), ...gone.map(({ id }) => id)]),
    ];
    const parents = linksTo("appactions").filter((id) => !rows.some((row) => row.id === id));
    interface Stored {
        appactionid: string;
        uniquename: string;
        [HAS_RULE]: Array<{ appactionruleid: string; uniquename: string }>;
    }
    const expand = [`${HAS_RULE}($select=appactionruleid,uniquename)`];
    const [stored, parentIds, ruleIds, webResourceIds, types, [entity], languages] = await Promise.all([
        getRows<Stored>(client, collectionUrl("appactions", { select: ["appactionid", "uniquename"], expand, filter: ownCommands(table) })),
        idsIn("appactions", "appactionid", "uniquename", parents),
        idsIn("appactionrules", "appactionruleid", "uniquename", rules),
        idsIn("webresourceset", "webresourceid", "name", linksTo("webresourceset")),
        loadComponentTypes(client),
        getRows<{ MetadataId: string }>(client, collectionUrl("EntityDefinitions", { select: ["MetadataId"], filter: named("LogicalName", [table]) })),
        loadLanguages(client),
    ]);
    return {
        ids: {
            appactions: new Map([...parentIds, ...stored.map((row): [string, string] => [row.uniquename, row.appactionid])]),
            appactionrules: new Map(ruleIds),
            webresourceset: new Map(webResourceIds.map(([name, id]) => [name.toLowerCase(), id])),
        },
        linked: new Map(
            stored.map((row) => [row.uniquename, row[HAS_RULE].map(({ appactionruleid, uniquename }) => ({ id: appactionruleid, name: uniquename }))]),
        ),
        types,
        tableId: entity?.MetadataId,
        languages,
    };
}

/** The requests in the order Dataverse needs. */
function requestsOf({ changed, gone, again, forSolution }: Changes, { ids, linked, types, tableId, languages }: Known, solution: string): RowRequest[] {
    const madeAnew = new Set(again.map(({ id }) => id));
    // A new row gets its id here, so that the others can point to it. One that is made anew keeps its id.
    const added = new Map(changed.flatMap(({ old, row }) => (old || madeAnew.has(row.id) ? [] : [[`${row.set}|${row.id}`, crypto.randomUUID()]])));
    const idOf = (set: string, name: string) => {
        const known = ids[set];
        const id = added.get(`${set}|${name}`) ?? (known ? known.get(set === "webresourceset" ? name.toLowerCase() : name) : name);
        if (id === undefined) throw new Error(`The environment does not have ${name}.`);
        return id;
    };
    const addressOf = (set: string, name: string) => `${set}(${idOf(set, name)})`;

    const says = (row: ModernRow, old: ModernRow | null): Record<string, unknown> => {
        const columns = Object.entries(row.columns).filter(([column, value]) => (old ? old.columns[column] !== value : value !== null));
        const links = Object.entries(row.links).flatMap(([link, to]): Array<[string, Value]> => {
            if (to === (old?.links[link as Link] ?? null)) return [];
            return [[`${link}@odata.bind`, to === null ? null : `/${addressOf(LINKS[link as Link], to)}`]];
        });
        return Object.fromEntries([...columns, ...links]);
    };
    /** The columns only bring the texts into the language of the user. */
    const inEveryLanguage = (row: ModernRow, old: ModernRow | null): RowRequest[] => {
        if (row.set !== "appactions" || languages.length < 2) return [];
        const titlesIn = (each: ModernRow, column: TextColumn) => languages.map((language): [string, string] => [language, textFor(each, column, language)]);
        return Object.values(TEXT_COLUMNS).flatMap((column) => {
            const titles = titlesIn(row, column);
            const isNew = row.columns[column] !== null && (!old || JSON.stringify(titles) !== JSON.stringify(titlesIn(old, column)));
            return isNew ? [titlesRequest(idOf(row.set, row.id), column, titles)] : [];
        });
    };
    const create = (row: ModernRow): RowRequest => ({
        method: "POST",
        url: row.set,
        body: {
            [KEYS[row.set]]: idOf(row.set, row.id),
            ...row.fixed,
            ...says(row, null),
            ...(tableId && { "ContextEntity@odata.bind": `/entities(${tableId})` }),
            ...(row.rules.length && { [`${HAS_RULE}@odata.bind`]: row.rules.map((rule) => `/${addressOf("appactionrules", rule)}`) }),
        },
    });
    const update = (row: ModernRow, old: ModernRow): RowRequest[] => {
        const address = addressOf(row.set, row.id);
        const body = says(row, old);
        const missing = row.rules.filter((rule) => !linked.get(row.id)?.some(({ name }) => name === rule));
        return [
            ...(Object.keys(body).length ? [{ method: "PATCH" as const, url: address, body }] : []),
            ...missing.map((rule) => ({
                method: "POST" as const,
                url: `${address}/${HAS_RULE}/$ref`,
                body: { "@odata.id": addressOf("appactionrules", rule) },
            })),
        ];
    };

    const goneIds = new Set(gone.map(({ id }) => id));
    const unlink = (command: string, id: string): RowRequest => ({ method: "DELETE", url: `${addressOf("appactions", command)}/${HAS_RULE}(${id})/$ref` });
    const unlinked = [...linked].flatMap(([command, rules]) => {
        if (madeAnew.has(command)) return [];
        const change = changed.find(({ row }) => row.id === command);
        // One that went by a formula or by nothing may still have rules from before. They would count again now.
        const isCounting = change?.row.columns.visibilitytype === BY.rules;
        const isLeft = ({ name }: { name: string }) =>
            goneIds.has(name) || goneIds.has(command) || (change && !change.row.rules.includes(name) && (isCounting || change.old?.rules.includes(name)));
        return rules.filter(isLeft).map(({ id }) => unlink(command, id));
    });
    const inSet = (set: ModernRow["set"]) => changed.filter(({ row }) => row.set === set);
    const left = gone.filter(({ id }) => !madeAnew.has(id));
    const removed = [...left.filter(({ set }) => set === "appactions").reverse(), ...left.filter(({ set }) => set === "appactionrules")];
    const remove = (row: ModernRow): RowRequest => ({ method: "DELETE", url: addressOf(row.set, row.id) });
    return [
        ...[...again].reverse().flatMap((row) => [...(linked.get(row.id) ?? []).map(({ id }) => unlink(row.id, id)), remove(row)]),
        ...[...inSet("appactionrules"), ...inSet("appactions")].flatMap(({ old, row }) => [
            ...(old ? update(row, old) : [create(row)]),
            ...inEveryLanguage(row, old),
        ]),
        ...unlinked,
        ...removed.map(remove),
        ...forSolution.map((row): RowRequest => ({
            method: "POST",
            url: "AddSolutionComponent",
            body: { ComponentId: idOf(row.set, row.id), ComponentType: types[row.set], SolutionUniqueName: solution, AddRequiredComponents: false },
        })),
    ];
}

/**
 * The requests that turn the modern commands of the environment into those of a draft. Whatever the draft has changed also goes into the
 * solution, even when an earlier publish has already brought it into the environment.
 * @param solution The unique name.
 */
export async function requestsFor(
    client: DataverseClient,
    { base, current, draft }: Record<"base" | "current" | "draft", OwnRibbon>,
    solution: string,
): Promise<RowRequest[]> {
    const { changed, gone, again } = differencesOf(current, draft);
    const inUse = new Set([...rowsOf(draft).values()].flatMap(({ rules }) => rules));
    const needed = gone.find(({ id }) => inUse.has(id));
    // Without it, the button would show for everybody.
    if (needed) throw new Error(`The draft has deleted the rule ${needed.id}, but one of its buttons still goes by it.`);
    const forSolution = [...new Map([...differencesOf(base, draft).changed, ...changed].map(({ row }) => [row.id, row])).values()];
    if (!forSolution.length && !gone.length) return [];
    const changes = { changed, gone, again, forSolution };
    return requestsOf(changes, await loadKnown(client, draft.table, changes), solution);
}
