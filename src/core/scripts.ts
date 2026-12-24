/** The scripts of an environment and what a button can call in them. */
import { strFromU8, strToU8 } from "fflate";
import type { DataverseClient } from "./ports";
import { functionsIn } from "./scriptFunctions";
import { collectionUrl, getRows, textLiteral } from "./webApi";

/** The type of a web resource that holds a script. */
export const SCRIPT = 3;

/** The names of all scripts. */
export async function loadScripts(client: DataverseClient): Promise<string[]> {
    const rows = await getRows<{ name: string }>(client, collectionUrl("webresourceset", { select: ["name"], filter: `webresourcetype eq ${SCRIPT}` }));
    return rows.map(({ name }) => name).sort((a, b) => a.localeCompare(b));
}

/** The functions of a script as it is published. */
export async function loadFunctions(client: DataverseClient, script: string): Promise<string[]> {
    const url = collectionUrl("webresourceset", { select: ["content"], filter: `name eq ${textLiteral(script)}` });
    const [row] = await getRows<{ content: string | null }>(client, url);
    const text = strFromU8(strToU8(atob(row?.content ?? ""), true));
    // Editors on Windows like to begin a file with this invisible character.
    return functionsIn(text.replace(/^\uFEFF/, ""));
}
