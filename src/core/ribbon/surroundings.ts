/**
 * What a ribbon can point to outside itself: the parts of Microsoft and of installed solutions, and web resources. All of
 * it comes from documented tables. Microsoft's parts for every table carry no table name, or a placeholder for it.
 */
import type { DataverseClient } from "../ports";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import type { OwnRibbon } from "./ownRibbon";
import { referenceKey, referencesIn, type Reference } from "./references";

const TABLE_NAME = "{!EntityLogicalName}";
const RULE_KINDS: Record<number, "enableRule" | "displayRule"> = { 1: "enableRule", 2: "displayRule" };
/** The two roots of the page, which no table lists. */
const ROOTS = ["Mscrm.Tabs", "Mscrm.Jewel"];

type Row = Record<string, string | number | null> & { entity: string | null; ismanaged: boolean };

/** The keys of everything that is defined around the ribbon. */
export type Surroundings = ReadonlySet<string>;

async function loadWebResources(client: DataverseClient, wanted: Reference[]): Promise<Reference[]> {
    const names = [...new Set(wanted.flatMap((reference) => (reference.what === "webResource" ? [reference.id] : [])))];
    if (!names.length) return [];
    const filter = names.map((name) => `name eq ${textLiteral(name)}`).join(" or ");
    const rows = await getRows<{ name: string; content: string | null }>(client, collectionUrl("webresourceset", { select: ["name", "content"], filter }));
    return rows.flatMap(({ name, content }): Reference[] => {
        // A script cannot offer a function whose name it does not contain.
        const words = new Set(atob(content ?? "").split(/[^\w$]+/));
        const functions = wanted.filter((each) => each.what === "function" && each.library === name && words.has(each.id.split(".").at(-1) ?? ""));
        return [{ what: "webResource", id: name }, ...functions];
    });
}

export async function loadSurroundings(client: DataverseClient, { table, parts }: OwnRibbon): Promise<Surroundings> {
    const read = async (set: string, columns: string[], referencesOf: (row: Row) => Reference[]) => {
        const filter = `entity eq null or entity eq ${textLiteral(table)}`;
        const rows = await getRows<Row>(client, collectionUrl(set, { select: [...columns, "entity", "ismanaged"], filter }));
        // The own parts of the table are what gets checked, so they do not count as known.
        return rows.filter((row) => row.entity === null || row.ismanaged).flatMap(referencesOf);
    };
    const found = await Promise.all([
        read("ribboncommands", ["command"], (row) => [{ what: "command", id: String(row.command) }]),
        read("ribbonrules", ["ruleid", "ruletype"], (row) => {
            const what = RULE_KINDS[Number(row.ruletype)];
            return what ? [{ what, id: String(row.ruleid) }] : [];
        }),
        read("ribbondiffs", ["diffid"], (row) => [
            { what: "label", id: String(row.diffid) },
            { what: "template", id: String(row.diffid) },
        ]),
        read("ribbontabtocommandmaps", ["controlid"], (row) => [{ what: "place", id: String(row.controlid).replaceAll(TABLE_NAME, table) }]),
        loadWebResources(
            client,
            parts.flatMap((part) => referencesIn(part.xml)),
        ),
    ]);
    return new Set([...found.flat(), ...ROOTS.map((id) => ({ what: "place" as const, id }))].map(referenceKey));
}
