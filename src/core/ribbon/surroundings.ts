/**
 * What a ribbon can point to outside itself: the parts of Microsoft and of installed solutions, and web resources. All of
 * it comes from documented tables. Microsoft's parts for every table carry no table name, or a placeholder for it.
 */
import type { DataverseClient } from "../ports";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import type { OwnRibbon } from "./ownRibbon";
import { referenceKey, referencesIn, type Reference } from "./references";

const TABLE_NAME = "{!EntityLogicalName}";
const RULE_KINDS: Record<number, Array<Reference["what"]>> = { 1: ["enableRule"], 2: ["displayRule"] };
/** The two roots of the page, which no table lists. */
const ROOTS = ["Mscrm.Tabs", "Mscrm.Jewel"];

type Row = Record<string, string | number | null> & { entity: string | null; ismanaged: boolean };

/** The keys of everything that is defined around the ribbon. */
export type Surroundings = ReadonlySet<string>;

/** What every browser offers. Calling one of these is the usual way to load a script without doing anything else. */
const BUILT_IN = ["isNaN", "isFinite", "parseInt", "parseFloat"];

async function loadWebResources(client: DataverseClient, wanted: Reference[]): Promise<Reference[]> {
    const names = [...new Set(wanted.flatMap((reference) => (reference.what === "webResource" ? [reference.id] : [])))];
    if (!names.length) return [];
    const filter = names.map((name) => `name eq ${textLiteral(name)}`).join(" or ");
    const rows = await getRows<{ name: string; content: string | null }>(client, collectionUrl("webresourceset", { select: ["name", "content"], filter }));
    // A function may come from any script of the ribbon, because the app keeps them all loaded. A script that does not
    // contain the name cannot offer it.
    const words = new Set([...BUILT_IN, ...rows.flatMap(({ content }) => atob(content ?? "").split(/[^\w$]+/))]);
    const functions = wanted.filter((each) => each.what === "function" && words.has(each.id.split(".").at(-1) ?? ""));
    return [...rows.map(({ name }) => ({ what: "webResource" as const, id: name })), ...functions];
}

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
