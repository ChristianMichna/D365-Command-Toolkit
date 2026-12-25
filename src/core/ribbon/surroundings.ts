/**
 * What a ribbon can point to outside itself: the parts of Microsoft and of installed solutions, and web resources. All of
 * it comes from documented tables. Microsoft's parts for every table carry no table name, or a placeholder for it.
 */
import type { DataverseClient } from "../ports";
import { SCRIPT } from "../scripts";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import type { OwnRibbon } from "./ownRibbon";
import { referenceKey, referencesIn, TABLE_NAME, type Reference } from "./references";

const RULE_KINDS: Record<number, Array<Reference["what"]>> = { 1: ["enableRule"], 2: ["displayRule"] };
/** The two roots of the page, which no table lists. */
const ROOTS = ["Mscrm.Tabs", "Mscrm.Jewel"];

type Row = Record<string, string | number | null> & { entity: string | null; ismanaged: boolean };

/** The keys of everything that is defined around the ribbon. */
export type Surroundings = ReadonlySet<string>;

/** What every browser offers. Calling one of these is the usual way to load a script without doing anything else. */
export const BUILT_IN = ["isNaN", "isFinite", "parseInt", "parseFloat"];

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
    [...(dependencyxml ?? "").matchAll(/<Library\s[^>]*?\bname="([^"]+)"/g)].map(([, name = ""]) => name).filter((name) => !/\.resx$/i.test(name));

async function loadWebResources(client: DataverseClient, wanted: Reference[]): Promise<Reference[]> {
    const names = [...new Set(wanted.flatMap((reference) => (reference.what === "webResource" ? [reference.id] : [])))];
    const named = await readWebResources(client, names);
    const isScript = ({ webresourcetype }: WebResource) => webresourcetype === SCRIPT;
    const scripts = named.filter(isScript);
    const alongWith = await readWebResources(client, [...new Set(scripts.flatMap(dependenciesOf))]);
    // A function may come from any script of the ribbon, because the app keeps them all loaded. A script that does not
    // contain the name cannot offer it.
    const words = new Set([...BUILT_IN, ...[...scripts, ...alongWith.filter(isScript)].flatMap(({ content }) => atob(content ?? "").split(/[^\w$]+/))]);
    const functions = wanted.filter((each) => each.what === "function" && words.has(each.id.split(".").at(-1) ?? ""));
    return [...named.map(({ name }) => ({ what: "webResource" as const, id: name })), ...functions];
}

/** What a ribbon points to that is looked up by its name. The surroundings of another ribbon do not tell whether it is there. */
export const lookedUpFor = ({ parts }: OwnRibbon): string[] =>
    parts
        .flatMap(({ xml }) => referencesIn(xml))
        .filter(({ what }) => what === "webResource" || what === "function")
        .map(referenceKey);

export async function loadSurroundings(client: DataverseClient, { table, parts }: OwnRibbon): Promise<Surroundings> {
    const read = async (set: string, idColumn: string, kindsOf: (row: Row) => Array<Reference["what"]>, more: string[] = []) => {
        const filter = `entity eq null or entity eq ${textLiteral(table)}`;
        const rows = await getRows<Row>(client, collectionUrl(set, { select: [idColumn, ...more, "entity", "ismanaged"], filter }));
        // The own parts of the table are what gets checked, so they do not count as known.
        const others = rows.filter((row) => row.entity === null || row.ismanaged);
        return others.flatMap((row) => kindsOf(row).map((what) => ({ what, id: String(row[idColumn]).replaceAll(TABLE_NAME, table) })));
    };
    const wanted = parts.flatMap((part) => referencesIn(part.xml));
    const found = await Promise.all([
        read("ribboncommands", "command", () => ["command"]),
        read("ribbonrules", "ruleid", (row) => RULE_KINDS[Number(row.ruletype)] ?? [], ["ruletype"]),
        // The id does not tell whether it is a text or a template.
        read("ribbondiffs", "diffid", () => ["label", "template"]),
        read("ribbontabtocommandmaps", "controlid", () => ["place"]),
        loadWebResources(client, wanted),
    ]);
    return new Set([...found.flat(), ...ROOTS.map((id) => ({ what: "place" as const, id }))].map(referenceKey));
}
