/**
 * The unmanaged ribbon of a table: everything somebody customized in this environment, and nothing from Microsoft.
 * It comes straight from the tables behind the ribbon, which takes a fraction of a second and shows the published state.
 */
import { messageOf, ProblemError } from "../errors";
import type { DataverseClient } from "../ports";
import { collectionUrl, getRows } from "../webApi";
import { parseXml, type XmlElement } from "../xml/xml";
import { loadOwnModern } from "./modernCommands";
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

async function loadParts(client: DataverseClient, table: string): Promise<RibbonPart[]> {
    const read = async (set: string, idColumn: string, xmlColumn: string) => {
        const url = collectionUrl(set, { select: [idColumn, xmlColumn], filter: `ismanaged eq false and entity eq ${entityLiteral(table)}` });
        const rows = await getRows<Record<string, string>>(client, url);
        return rows.map((row) => readPart(table, row[idColumn] ?? "", row[xmlColumn] ?? ""));
    };
    const parts = await Promise.all([
        read("ribbondiffs", "diffid", "rdx"),
        read("ribboncommands", "command", "commanddefinition"),
        read("ribbonrules", "ruleid", "ruledefinition"),
    ]);
    return parts.flat();
}

/** With the modern commands of the table. The whole app has none: Dataverse refuses them there. */
export async function loadOwnRibbon(client: DataverseClient, table: string): Promise<OwnRibbon> {
    const parts = await Promise.all([loadParts(client, table), loadOwnModern(client, table)]);
    return { table, parts: parts.flat() };
}

/** What somebody customized for all tables, as far as it is no part of this ribbon itself. */
export const loadSharedParts = (client: DataverseClient, table: string): Promise<RibbonPart[]> =>
    isWholeApp(table) ? Promise.resolve([]) : loadParts(client, WHOLE_APP.name);
