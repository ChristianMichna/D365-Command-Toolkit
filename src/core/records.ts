/** Real records of a table, so that the preview can answer what depends on their values. The tool only reads them. */
import type { Column } from "./columns";
import type { DataverseClient } from "./ports";
import type { Table } from "./solutions";
import { collectionUrl, getRows, getWith, textLiteral } from "./webApi";

export interface RecordName {
    id: string;
    name: string;
}

/** A row the way the Web API returns it. */
export type RecordRow = Record<string, unknown>;

export interface RecordValue {
    /** Written the way a rule writes it. Null for an empty column. */
    value: string | null;
    /** What the column can hold. Null for a text. */
    choices: string[] | null;
}
/** What the app compares, by column. */
export type RecordValues = ReadonlyMap<string, RecordValue>;

/** Who does not find a record among these searches for another part of its name. */
const MOST = 20;

interface TableNames {
    EntitySetName: string;
    PrimaryIdAttribute: string;
    PrimaryNameAttribute: string | null;
}

async function namesOf(client: DataverseClient, { name }: Pick<Table, "name">): Promise<TableNames> {
    const url = collectionUrl("EntityDefinitions", {
        select: ["EntitySetName", "PrimaryIdAttribute", "PrimaryNameAttribute"],
        filter: `LogicalName eq ${textLiteral(name)}`,
    });
    const [names] = await getRows<TableNames>(client, url);
    if (!names) throw new Error(`The environment has no table ${name}.`);
    return names;
}

/** The rows of a set with this text in their name, those changed last first. */
export async function searchNames(
    client: DataverseClient,
    set: string,
    { id, name }: { id: string; name: string | null },
    text: string,
    among?: string,
): Promise<RecordName[]> {
    const wanted = text.trim();
    const filters = [among, name && wanted ? `contains(${name},${textLiteral(wanted)})` : undefined].filter((each) => each !== undefined);
    const url = collectionUrl(set, { select: name ? [id, name] : [id], filter: filters.join(" and "), newest: MOST });
    const rows = await getRows<Record<string, string | null>>(client, url);
    return rows.map((row) => ({ id: row[id] ?? "", name: (name && row[name]) || (row[id] ?? "") }));
}

export async function findRecords(client: DataverseClient, table: Pick<Table, "name">, text: string): Promise<RecordName[]> {
    const { EntitySetName, PrimaryIdAttribute: id, PrimaryNameAttribute: name } = await namesOf(client, table);
    return searchNames(client, EntitySetName, { id, name }, text);
}

export async function loadRecord(client: DataverseClient, table: Pick<Table, "name">, id: string): Promise<RecordRow> {
    const { EntitySetName, PrimaryIdAttribute } = await namesOf(client, table);
    return getWith<RecordRow>(client, `${EntitySetName}(${id})`, PrimaryIdAttribute);
}

/** The values of the columns the tool can compare like the app. A column that is not among them has no known answer. */
export const valuesIn = (row: RecordRow, columns: Column[]): RecordValues =>
    new Map(
        columns.flatMap(({ name, values }): Array<[string, RecordValue]> => {
            const found = row[name];
            const choices = values && values.map(({ value }) => value);
            if (found === null || found === "") return [[name, { value: null, choices }]];
            if (typeof found === "boolean") return [[name, { value: found ? "1" : "0", choices }]];
            return typeof found === "string" || typeof found === "number" ? [[name, { value: String(found), choices }]] : [];
        }),
    );
