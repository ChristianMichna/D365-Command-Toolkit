/** Pictures that are stored in the environment as web resources. */
import { strFromU8 } from "fflate";
import { SaxesParser } from "saxes";
import { messageOf, ProblemError } from "./errors";
import type { DataverseWriter, DataverseClient } from "./ports";
import type { Solution } from "./solutions";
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

/** Fails for what the app cannot draw. Dataverse takes any content without a word. */
function checkSvg(content: Uint8Array): void {
    let root: { local: string; uri: string } | undefined;
    try {
        const parser = new SaxesParser({ xmlns: true });
        parser.on("opentag", (element) => (root ??= element));
        parser.write(new TextDecoder("utf-8", { fatal: true }).decode(content)).close();
    } catch (error) {
        throw new ProblemError("noSvg", messageOf(error));
    }
    if (root?.local !== "svg" || root.uri !== "http://www.w3.org/2000/svg")
        throw new ProblemError("noSvg", 'The first element is not <svg xmlns="http://www.w3.org/2000/svg">.');
}

/** Dataverse takes only these characters. Letters lose their accents. */
const webResourceNameOf = ({ prefix }: Solution, file: string) =>
    `${prefix}_/icons/${file
        .replace(/\.svg$/i, "")
        .replaceAll("ß", "ss")
        .normalize("NFD")
        .replace(/\p{M}/gu, "")
        .replace(/[^\w.-]+/g, "_")}.svg`;

const WEB_RESOURCE_COMPONENT = 61;

/**
 * Creates a picture in the environment and puts it into the solution. The app has it at once, without a publish.
 * @returns Its name.
 */
export async function uploadIcon(
    client: DataverseClient,
    actions: DataverseWriter,
    solution: Solution,
    file: { name: string; content: Uint8Array },
): Promise<string> {
    checkSvg(file.content);
    const name = webResourceNameOf(solution, file.name);
    const content = btoa(strFromU8(file.content, true));
    const url = collectionUrl("webresourceset", { select: ["webresourceid", "name", "content"], filter: `name eq ${textLiteral(name)}` });
    const [existing] = await getRows<{ webresourceid: string; name: string; content: string | null }>(client, url);
    if (existing && existing.content !== content) throw new ProblemError("nameTaken", existing.name);
    // The same picture is there when an earlier try broke off.
    const id = existing?.webresourceid ?? (await actions.create("webresource", { name, displayname: file.name, webresourcetype: SVG, content }));
    const component = { ComponentId: id, ComponentType: WEB_RESOURCE_COMPONENT, SolutionUniqueName: solution.name, AddRequiredComponents: false };
    await actions.execute("AddSolutionComponent", component).catch((error: unknown) => {
        throw new ProblemError("notInSolution", `${name}: ${messageOf(error)}`);
    });
    return existing?.name ?? name;
}

/** More names would make the address of the request too long. */
export const PICTURES_AT_ONCE = 25;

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
