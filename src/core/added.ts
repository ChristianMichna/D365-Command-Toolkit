/** What the tool itself has brought into an environment, and the way out again. */
import type { DataverseClient, DataverseRemover } from "./ports";
import { OWN_SOLUTIONS, removeSolution } from "./solutionPackage";
import { collectionUrl, getRows, textLiteral } from "./webApi";

export interface Added {
    id: string;
    what: keyof typeof OWN_SOLUTIONS;
}

/**
 * A managed solution takes along what it holds when it goes, any other leaves it. So the page goes with its solution, and the tables somebody has
 * published stay. The filter asks for exactly that: a managed copy of the second one would take the tables along.
 */
const FILTER = [
    `uniquename eq ${textLiteral(OWN_SOLUTIONS.page)} and ismanaged eq true`,
    `uniquename eq ${textLiteral(OWN_SOLUTIONS.transport)} and ismanaged eq false`,
].join(" or ");

export async function loadAdded(client: DataverseClient): Promise<Added[]> {
    const url = collectionUrl("solutions", { select: ["solutionid", "uniquename"], filter: FILTER });
    const rows = await getRows<{ solutionid: string; uniquename: string }>(client, url);
    return (["page", "transport"] as const).flatMap((what) =>
        rows.filter(({ uniquename }) => uniquename === OWN_SOLUTIONS[what]).map(({ solutionid }) => ({ id: solutionid, what })),
    );
}

/** Dataverse takes a good minute for the page, and a few seconds for the other one. */
export const removeAdded = (remover: DataverseRemover, { id }: Added): Promise<unknown> => removeSolution(remover, id);
