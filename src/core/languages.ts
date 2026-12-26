/** The languages of an environment and of its users, by the codes a ribbon has for them, e.g. "1033". */
import { ProblemError } from "./errors";
import type { DataverseClient } from "./ports";
import { collectionUrl, getRows } from "./webApi";

export interface Languages {
    /** The one the environment was made in comes first. */
    installed: string[];
    /** The one the user has the app in. */
    own: string;
}

/** The one the environment was made in. */
async function loadBaseLanguage(client: DataverseClient): Promise<number> {
    const [organization] = await getRows<{ languagecode: number }>(client, collectionUrl("organizations", { select: ["languagecode"] }));
    if (!organization) throw new ProblemError("incomplete", "The answer of Dataverse is incomplete: organization");
    return organization.languagecode;
}

/** The installed languages. The one the environment was made in comes first. */
export async function loadLanguages(client: DataverseClient): Promise<string[]> {
    const [answer, base] = await Promise.all([
        client.getJson("RetrieveProvisionedLanguages()") as Promise<{ RetrieveProvisionedLanguages?: number[] }>,
        loadBaseLanguage(client),
    ]);
    const installed = answer.RetrieveProvisionedLanguages;
    if (!installed) throw new ProblemError("incomplete", "The answer of Dataverse is incomplete: languages");
    return [...new Set([base, ...installed])].map(String);
}

/** The language the user has the app in. */
export async function loadUserLanguage(client: DataverseClient): Promise<string> {
    const filter = "Microsoft.Dynamics.CRM.EqualUserId(PropertyName='systemuserid')";
    const settings = collectionUrl("usersettingscollection", { select: ["uilanguageid"], filter });
    const [[own], base] = await Promise.all([getRows<{ uilanguageid: number | null }>(client, settings), loadBaseLanguage(client)]);
    // Dataverse has 0 for somebody who has never chosen one.
    return String(own?.uilanguageid || base);
}
