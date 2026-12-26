/**
 * What a ribbon can point to outside itself: the parts of Microsoft and of installed solutions, and web resources. All of
 * it comes from documented tables. Microsoft's parts for every table carry no table name, or a placeholder for it.
 */
import type { DataverseClient } from "../ports";
import { SCRIPT } from "../scripts";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import { ofTable } from "./modernCommands";
import { HAS_RULE, RULE_ROW_TYPES } from "./modernParts";
import { loadRibbonsOfTables, type OwnRibbon } from "./ownRibbon";
import { definitionsIn, referenceKey, referencesIn, TABLE_NAME, type Reference } from "./references";
import { entityLiteral, idIn, isWholeApp } from "./wholeApp";

const RULE_KINDS: Record<number, Array<Reference["what"]>> = { 1: ["enableRule"], 2: ["displayRule"] };
/** The two roots of the page, which no table lists. */
const ROOTS = ["Mscrm.Tabs", "Mscrm.Jewel"];

type Row = Record<string, string | number | null> & { entity: string | null; ismanaged: boolean };

/** The keys of everything that is defined around the ribbon, and of what the ribbons of tables need from the one of no table. */
export type Surroundings = ReadonlySet<string>;

const neededKey = (key: string) => `needed|${key}`;
/** Whether a table uses a part that neither it nor anybody else defines, so that it must come from the ribbon of no table. */
export const isNeededByTables = (surroundings: Surroundings, key: string): boolean => surroundings.has(neededKey(key)) && !surroundings.has(key);
/** Whether something outside of this ribbon defines a part too, or uses this one. */
export const isOfOthersToo = (surroundings: Surroundings, key: string): boolean => surroundings.has(key) || isNeededByTables(surroundings, key);

/** What every browser offers. Calling one of these is the usual way to load a script without doing anything else. */
export const BUILT_IN: readonly string[] = ["isNaN", "isFinite", "parseInt", "parseFloat"];

interface WebResource {
    name: string;
    webresourcetype: number;
    content: string | null;
    dependencyxml: string | null;
}

async function readWebResources(client: DataverseClient, names: string[]): Promise<WebResource[]> {
    if (!names.length) return [];
    const select = ["name", "webresourcetype", "content", "dependencyxml"];
    return getRows(client, collectionUrl("webresourceset", { select, filter: names.map((name) => `name eq ${textLiteral(name)}`).join(" or ") }));
}

/** The web resources a script names as its dependencies. The app loads its scripts along with it. Translated texts (.resx) are none, so there is no need to fetch them. */
const dependenciesOf = ({ dependencyxml }: WebResource) =>
    [...(dependencyxml ?? "").matchAll(/<Library\s[^>]*?\bname="([^"]+)"/g)]
        .map(([, name = ""]) => name.toLowerCase())
        .filter((name) => !/\.resx$/i.test(name));

const webResourcesIn = (references: Reference[]) => [...new Set(references.flatMap(({ what, id }) => (what === "webResource" ? [id] : [])))];

/** Tells which web resources and functions of a ribbon are there. It must not name any that is not wanted. */
async function loadWebResources(client: DataverseClient, wanted: Reference[]): Promise<(references: Reference[]) => Reference[]> {
    const names = webResourcesIn(wanted);
    const named = await readWebResources(client, names);
    const isScript = ({ webresourcetype }: WebResource) => webresourcetype === SCRIPT;
    const scripts = named.filter(isScript);
    const alongWith = await readWebResources(client, [...new Set(scripts.flatMap(dependenciesOf))]);
    // The app finds a script whatever the case of its name.
    const wordsOf = new Map(
        [...alongWith.filter(isScript), ...scripts].map(({ name, content }) => [name.toLowerCase(), new Set(atob(content ?? "").split(/[^\w$]+/))]),
    );
    const found = named.map(({ name }) => ({ what: "webResource" as const, id: name }));
    return (references) => {
        // A function may come from any script of the ribbon, because the app keeps them all loaded. A script that does not
        // contain the name cannot offer it.
        const inRibbon = new Set(webResourcesIn(references).map((name) => name.toLowerCase()));
        const loaded = scripts
            .filter(({ name }) => inRibbon.has(name.toLowerCase()))
            .flatMap((script) => [script.name.toLowerCase(), ...dependenciesOf(script)]);
        const isOffered = (name: string) => BUILT_IN.includes(name) || loaded.some((script) => wordsOf.get(script)?.has(name));
        return [...found, ...references.filter(({ what, id }) => what === "function" && isOffered(id.split(".").at(-1) ?? ""))];
    };
}

/**
 * The modern commands and rules of others for a table, and the own rules that a command of somebody else goes by as well. Those stay when no
 * own button needs them any more, and no new one can have the name of any of them.
 */
async function loadModernOfOthers(client: DataverseClient, table: string): Promise<Reference[]> {
    type Row = Record<"ismanaged" | "origin" | "context" | "contextvalue", unknown>;
    const columns = ["ismanaged", "origin", "context", "contextvalue"];
    const [commands, rules] = await Promise.all([
        getRows<Row & { uniquename: string }>(client, collectionUrl("appactions", { select: ["uniquename", ...columns], filter: ofTable(table) })),
        getRows<{ uniquename: string; type: number; ismanaged: boolean; [HAS_RULE]: Row[] }>(
            client,
            collectionUrl("appactionrules", {
                select: ["uniquename", "type", "ismanaged"],
                expand: [`${HAS_RULE}($select=${columns.join(",")})`],
                filter: ofTable(table),
            }),
        ),
    ]);
    const isOwn = (row: Row) => !row.ismanaged && row.origin === 0 && row.context === 1 && row.contextvalue === table;
    return [
        ...commands.filter((row) => !isOwn(row)).map(({ uniquename: id }) => ({ what: "place" as const, id })),
        ...rules
            .filter((rule) => rule.ismanaged || !rule[HAS_RULE].every(isOwn))
            .map(({ uniquename: id, type }) => ({ what: type === RULE_ROW_TYPES.DisplayRule ? ("displayRule" as const) : ("enableRule" as const), id })),
    ];
}

/** The keys of what the ribbons of tables use and do not define. The ribbon of no table writes the places of tables with the placeholder. */
async function loadNeededByTables(client: DataverseClient): Promise<string[]> {
    const ribbons = await loadRibbonsOfTables(client);
    return ribbons.flatMap(({ table, parts }) => {
        const own = new Set(parts.flatMap(({ id, xml }) => definitionsIn(id, xml).map(referenceKey)));
        return (
            parts
                // Hiding something that is not there changes nothing.
                .filter(({ xml }) => xml.name !== "HideCustomAction")
                .flatMap(({ xml }) => referencesIn(xml))
                .filter((reference) => !own.has(referenceKey(reference)))
                .flatMap(({ what, id }) => [id, id.replaceAll(table, TABLE_NAME)].map((each) => referenceKey({ what, id: each })))
        );
    });
}

const referencesOf = ({ parts }: OwnRibbon) => parts.flatMap(({ xml }) => referencesIn(xml));

/** What a ribbon points to that is looked up by its name. The surroundings of another ribbon do not tell whether it is there. */
export const lookedUpFor = (ribbon: OwnRibbon): string[] =>
    referencesOf(ribbon)
        .filter(({ what }) => what === "webResource" || what === "function")
        .map(referenceKey);

/** For several states of the ribbon of one table at once. The answer tells what is around one of them. */
export async function loadSurroundingsOfAll(client: DataverseClient, table: string, ribbons: OwnRibbon[]): Promise<(ribbon: OwnRibbon) => Surroundings> {
    const read = async (set: string, idColumn: string, kindsOf: (row: Row) => Array<Reference["what"]>, more: string[] = []) => {
        const filter = ["null", entityLiteral(table)].map((entity) => `entity eq ${entity}`).join(" or ");
        const rows = await getRows<Row>(client, collectionUrl(set, { select: [idColumn, ...more, "entity", "ismanaged"], filter }));
        // The own parts of the ribbon are what gets checked, so they do not count as known.
        const others = rows.filter((row) => row.ismanaged || (row.entity === null && !isWholeApp(table)));
        return others.flatMap((row) => kindsOf(row).map((what) => ({ what, id: idIn(table, String(row[idColumn])) })));
    };
    const parts = [...new Set(ribbons.flatMap((ribbon) => ribbon.parts))];
    const [needed, webResources, ...found] = await Promise.all([
        isWholeApp(table) ? loadNeededByTables(client) : [],
        loadWebResources(client, referencesOf({ table, parts })),
        read("ribboncommands", "command", () => ["command"]),
        read("ribbonrules", "ruleid", (row) => RULE_KINDS[Number(row.ruletype)] ?? [], ["ruletype"]),
        // The id does not tell whether it is a text or a template.
        read("ribbondiffs", "diffid", () => ["label", "template"]),
        read("ribbontabtocommandmaps", "controlid", () => ["place"]),
        loadModernOfOthers(client, table),
    ]);
    const always = [...[...found.flat(), ...ROOTS.map((id) => ({ what: "place" as const, id }))].map(referenceKey), ...needed.map(neededKey)];
    return (ribbon) => new Set([...always, ...webResources(referencesOf(ribbon)).map(referenceKey)]);
}

export const loadSurroundings = async (client: DataverseClient, ribbon: OwnRibbon): Promise<Surroundings> =>
    (await loadSurroundingsOfAll(client, ribbon.table, [ribbon]))(ribbon);
