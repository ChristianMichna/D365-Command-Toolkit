/** Building Web API URLs and reading their answers. */
import { ProblemError } from "./errors";
import type { DataverseClient } from "./ports";

/** A text value inside an OData filter. */
export const textLiteral = (value: string): string => `'${value.replaceAll("'", "''")}'`;

/**
 * The URL of a collection. Every query names its columns, so an answer holds only what the tool reads.
 * `newest`: only so many rows, those somebody has changed last.
 */
export function collectionUrl(set: string, query: { select: string[]; expand?: string[]; filter?: string; newest?: number }): string {
    const parts = [`$select=${query.select.join(",")}`];
    if (query.expand) parts.push(`$expand=${query.expand.join(",")}`);
    if (query.filter) parts.push(`$filter=${encodeURIComponent(query.filter)}`);
    if (query.newest) parts.push(`$orderby=modifiedon desc&$top=${query.newest}`);
    return `${set}?${parts.join("&")}`;
}

/** One answer. PPTB turns what it cannot read into an empty object, so an answer without the field the tool needs is an error. */
export async function getWith<T>(client: DataverseClient, url: string, field: keyof T): Promise<T> {
    const answer = (await client.getJson(url)) as T;
    if (answer[field] === undefined) throw new ProblemError("incomplete", `The answer of Dataverse is incomplete: ${url}`);
    return answer;
}

/** Asks for every item, but only for so many at the same time. The answers have the order of the items. */
export async function atOnce<Item, Answer>(limit: number, items: Item[], ask: (item: Item) => Promise<Answer>): Promise<Answer[]> {
    const answers: Answer[] = [];
    const waiting = items.entries();
    const work = async () => {
        for (const [index, item] of waiting) answers[index] = await ask(item);
    };
    await Promise.all(Array.from({ length: limit }, work));
    return answers;
}

/**
 * All rows of a collection. Dataverse sends at most 5,000 at once and names the address of the next ones. Working with a
 * part of a ribbon could destroy the rest, so an answer without rows is an error.
 */
export async function getRows<T>(client: DataverseClient, url: string): Promise<T[]> {
    const rows: T[] = [];
    for (let next: string | undefined = url; next;) {
        const answer: { value: T[]; "@odata.nextLink"?: string } = await getWith(client, next, "value");
        rows.push(...answer.value);
        next = answer["@odata.nextLink"]?.replace(/^.*?\/api\/data\/v[\d.]+\//, "");
    }
    return rows;
}
