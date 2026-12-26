/**
 * The unmanaged ribbon of a table: everything somebody customized in this environment, and nothing from Microsoft.
 * It comes straight from the tables behind the ribbon, which takes a fraction of a second and shows the published state.
 */
import { messageOf, ProblemError } from "../errors";
import type { DataverseClient } from "../ports";
import { collectionUrl, getRows } from "../webApi";
import { parseXml, type XmlElement } from "../xml/xml";
import { loadOwnModern } from "./modernCommands";
import { TABLE_NAME } from "./references";
import { entityLiteral, isWholeApp, WHOLE_APP } from "./wholeApp";

/** One entry of a RibbonDiffXml, kept word for word. */
export interface RibbonPart {
    id: string;
    xml: XmlElement;
}

export interface OwnRibbon {
    table: string;
    parts: RibbonPart[];
}

/** The parts Dataverse stores and the attribute that names each. */
const ID_ATTRIBUTE: Record<string, string> = {
    CustomAction: "Id",
    HideCustomAction: "HideActionId",
    GroupTemplate: "Id",
    CommandDefinition: "Id",
    TabDisplayRule: "TabCommand",
    DisplayRule: "Id",
    EnableRule: "Id",
    LocLabel: "Id",
};

/** An element of a ribbon with its id. Throws when it is none the tool knows. */
export function partOf(xml: XmlElement): RibbonPart {
    const attribute = ID_ATTRIBUTE[xml.name];
    if (!attribute) throw new Error(`<${xml.name}> is not known.`);
    const id = xml.attributes[attribute];
    if (!id) throw new Error(`<${xml.name}> has no ${attribute}.`);
    return { id, xml };
}

/** Throws for a part the tool cannot keep safely: leaving it out would delete it with the next publish. */
function readPart(table: string, storedId: string, text: string): RibbonPart {
    try {
        return partOf(parseXml(text));
    } catch (error) {
        throw new ProblemError(
            "unreadable",
            `The ribbon part "${storedId}" of ${isWholeApp(table) ? "all tables" : table} cannot be read: ${messageOf(error)}`,
        );
    }
}

/** @param owner What a query asks of the column that names the table. */
async function loadPartsOf(client: DataverseClient, owner: string): Promise<Array<{ table: string; part: RibbonPart }>> {
    const read = async (set: string, idColumn: string, xmlColumn: string, ...others: string[]) => {
        const url = collectionUrl(set, { select: [idColumn, xmlColumn, "entity", ...others], filter: `ismanaged eq false and entity ${owner}` });
        const rows = await getRows<Record<string, string | null>>(client, url);
        return rows.map((row) => {
            const table = row.entity ?? WHOLE_APP.name;
            return { table, tab: row.tabid ?? null, part: readPart(table, row[idColumn] ?? "", row[xmlColumn] ?? "") };
        });
    };
    const parts = await Promise.all([
        read("ribbondiffs", "diffid", "rdx", "tabid"),
        read("ribboncommands", "command", "commanddefinition"),
        read("ribbonrules", "ruleid", "ruledefinition"),
    ]);
    return parts.flat().filter(isFirstSpelling());
}

/**
 * Dataverse may store a part twice, once for each spelling of its tab, with the name of the table and with a gap for it. The ribbon has it
 * once. The same part twice with the same spelling is something else, and the check names it.
 */
function isFirstSpelling() {
    const spelled = new Map<string, string | null>();
    return ({ table, tab, part }: { table: string; tab: string | null; part: RibbonPart }) => {
        const key = JSON.stringify([table, tab?.replaceAll(TABLE_NAME, table), part.xml]);
        const isAgain = spelled.has(key) && spelled.get(key) !== tab;
        if (!isAgain) spelled.set(key, tab);
        return !isAgain;
    };
}

const loadParts = async (client: DataverseClient, table: string): Promise<RibbonPart[]> =>
    (await loadPartsOf(client, `eq ${entityLiteral(table)}`)).map(({ part }) => part);

/** The own ribbons of all tables, without modern commands. */
export async function loadRibbonsOfTables(client: DataverseClient): Promise<OwnRibbon[]> {
    const ribbons = new Map<string, OwnRibbon>();
    for (const { table, part } of await loadPartsOf(client, "ne null")) {
        const { parts } = ribbons.get(table) ?? { parts: [] };
        ribbons.set(table, { table, parts: [...parts, part] });
    }
    return [...ribbons.values()];
}

/** With the modern commands of the table. The whole app has none: Dataverse refuses them there. */
export async function loadOwnRibbon(client: DataverseClient, table: string): Promise<OwnRibbon> {
    const parts = await Promise.all([loadParts(client, table), loadOwnModern(client, table)]);
    return { table, parts: parts.flat() };
}

/** What somebody customized for all tables, as far as it is no part of this ribbon itself. */
export const loadSharedParts = (client: DataverseClient, table: string): Promise<RibbonPart[]> =>
    isWholeApp(table) ? Promise.resolve([]) : loadParts(client, WHOLE_APP.name);
