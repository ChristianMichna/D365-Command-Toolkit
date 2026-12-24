/** Pictures that are stored in the environment as web resources. */
import type { DataverseClient } from "./ports";
import { collectionUrl, getRows, textLiteral } from "./webApi";

/** The kinds of web resources that hold a picture. */
const MEDIA_TYPES: Record<number, string> = { 5: "image/png", 6: "image/jpeg", 7: "image/gif", 10: "image/x-icon", 11: "image/svg+xml" };

/** The address of each picture as a data URI, or null when the environment has no such picture. */
export type Pictures = Record<string, string | null>;

export async function loadPictures(client: DataverseClient, names: string[]): Promise<Pictures> {
    const filter = names.map((name) => `name eq ${textLiteral(name)}`).join(" or ");
    const url = collectionUrl("webresourceset", { select: ["name", "webresourcetype", "content"], filter });
    const rows = await getRows<{ name: string; webresourcetype: number; content: string | null }>(client, url);
    return Object.fromEntries(
        names.map((name) => {
            const row = rows.find((each) => each.name.toLowerCase() === name.toLowerCase());
            const type = row && MEDIA_TYPES[row.webresourcetype];
            return [name, type && row.content ? `data:${type};base64,${row.content}` : null];
        }),
    );
}
