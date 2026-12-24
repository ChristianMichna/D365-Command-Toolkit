/** Building Web API URLs and reading their answers. */
import { ProblemError } from "./errors";
import type { DataverseClient } from "./ports";

/** A text value inside an OData filter. */
export const textLiteral = (value: string): string => `'${value.replaceAll("'", "''")}'`;

/** The URL of a collection. Every query names its columns, so an answer holds only what the tool reads. */
export function collectionUrl(set: string, query: { select: string[]; filter?: string }): string {
    const parts = [`$select=${query.select.join(",")}`];
    if (query.filter) parts.push(`$filter=${encodeURIComponent(query.filter)}`);
    return `${set}?${parts.join("&")}`;
}

/**
 * All rows of a collection. Dataverse cuts an answer after 5,000 rows, which no query of this tool comes near.
 * Working with a part of a ribbon could destroy the rest, so a cut answer is an error.
 */
export async function getRows<T>(client: DataverseClient, url: string): Promise<T[]> {
    const answer = (await client.getJson(url)) as { value?: T[]; "@odata.nextLink"?: string };
    // PPTB turns an answer it cannot read into an empty object.
    if (!answer.value || answer["@odata.nextLink"]) throw new ProblemError("incomplete", `The answer of Dataverse is incomplete: ${url}`);
    return answer.value;
}
