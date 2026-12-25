/** The languages people can use an environment in. */
import { ProblemError } from "./errors";
import type { DataverseClient } from "./ports";
import { collectionUrl, getRows } from "./webApi";

/** The codes of the installed languages the way a ribbon writes them, e.g. "1033". The one the environment was made in comes first. */
export async function loadLanguages(client: DataverseClient): Promise<string[]> {
    const [answer, [organization]] = await Promise.all([
        client.getJson("RetrieveProvisionedLanguages()") as Promise<{ RetrieveProvisionedLanguages?: number[] }>,
        getRows<{ languagecode: number }>(client, collectionUrl("organizations", { select: ["languagecode"] })),
    ]);
    const installed = answer.RetrieveProvisionedLanguages;
    if (!installed || !organization) throw new ProblemError("incomplete", "The answer of Dataverse is incomplete: languages");
    return [...new Set([organization.languagecode, ...installed])].map(String);
}
