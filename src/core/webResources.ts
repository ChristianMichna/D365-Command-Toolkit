/** Pictures that are stored in the environment as web resources. */
import type { DataverseClient } from "./ports";
import { collectionUrl, getRows, textLiteral } from "./webApi";

/** The kinds of web resources that hold a picture. */
const MEDIA_TYPES: Record<number, string> = { 5: "image/png", 6: "image/jpeg", 7: "image/gif", 10: "image/x-icon", 11: "image/svg+xml" };

/** The address of each picture as a data URI, or null when the environment has no such picture. */
export type Pictures = Record<string, string | null>;

/** The kind the app draws icons from. */
const SVG = 11;

/** The names of all pictures a button can use as its icon. Microsoft hides those that belong to the inside of its own solutions. */
export async function loadIconNames(client: DataverseClient): Promise<string[]> {
    const url = collectionUrl("webresourceset", { select: ["name"], filter: `webresourcetype eq ${SVG} and ishidden/Value eq false` });
    const rows = await getRows<{ name: string }>(client, url);
    return rows.map(({ name }) => name).sort((a, b) => a.localeCompare(b));
}

/** An address must not become too long. */
const AT_ONCE = 25;

export async function loadPictures(client: DataverseClient, names: string[]): Promise<Pictures> {
    if (names.length > AT_ONCE) {
        const [first, others] = await Promise.all([loadPictures(client, names.slice(0, AT_ONCE)), loadPictures(client, names.slice(AT_ONCE))]);
        return { ...first, ...others };
    }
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
