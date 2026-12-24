/**
 * The unmanaged ribbon of a table: everything somebody customized in this environment, and nothing from Microsoft.
 * It comes straight from the tables behind the ribbon, which takes a fraction of a second and shows the published state.
 */
import { messageOf } from "../errors";
import type { DataverseClient } from "../ports";
import { collectionUrl, getRows, textLiteral } from "../webApi";
import { parseXml, type XmlElement } from "../xml/xml";

/** One entry of a RibbonDiffXml, kept word for word. */
interface RibbonPart {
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

/** Throws for a part the tool cannot keep safely: leaving it out would delete it with the next publish. */
function readPart(table: string, storedId: string, text: string): RibbonPart {
    const fail = (reason: string) => new Error(`The ribbon part "${storedId}" of ${table} cannot be read: ${reason}`);
    let xml: XmlElement;
    try {
        xml = parseXml(text);
    } catch (error) {
        throw fail(messageOf(error));
    }
    const attribute = ID_ATTRIBUTE[xml.name];
    if (!attribute) throw fail(`<${xml.name}> is not known.`);
    const id = xml.attributes[attribute];
    if (!id) throw fail(`<${xml.name}> has no ${attribute}.`);
    return { id, xml };
}

export async function loadOwnRibbon(client: DataverseClient, table: string): Promise<OwnRibbon> {
    const read = async (set: string, idColumn: string, xmlColumn: string) => {
        const url = collectionUrl(set, { select: [idColumn, xmlColumn], filter: `ismanaged eq false and entity eq ${textLiteral(table)}` });
        const rows = await getRows<Record<string, string>>(client, url);
        return rows.map((row) => readPart(table, row[idColumn] ?? "", row[xmlColumn] ?? ""));
    };
    const parts = await Promise.all([
        read("ribbondiffs", "diffid", "rdx"),
        read("ribboncommands", "command", "commanddefinition"),
        read("ribbonrules", "ruleid", "ruledefinition"),
    ]);
    return { table, parts: parts.flat() };
}

/**
 * Changes whenever anybody publishes the ribbon of the table or installs a solution that brings one. The rows without
 * a table belong to the ribbon of the whole app, which every table inherits.
 */
export async function loadRibbonStamp(client: DataverseClient, table: string): Promise<string> {
    const url = collectionUrl("ribboncustomizations", {
        select: ["ribboncustomizationid", "versionnumber"],
        filter: `entity eq ${textLiteral(table)} or entity eq null`,
    });
    const rows = await getRows<{ ribboncustomizationid: string; versionnumber: number }>(client, url);
    return rows
        .map((row) => `${row.ribboncustomizationid}:${row.versionnumber}`)
        .sort()
        .join();
}
