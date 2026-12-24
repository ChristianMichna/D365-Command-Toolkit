/** The way to a ribbon: the user picks a solution, then one of its tables. */
import type { DataverseClient } from "./ports";
import { collectionUrl, getRows } from "./webApi";

export interface Solution {
    id: string;
    name: string;
    displayName: string;
}

export interface Table {
    /** The logical name, e.g. "contact". */
    name: string;
    displayName: string;
}

const byDisplayName = (a: { displayName: string }, b: { displayName: string }) => a.displayName.localeCompare(b.displayName);

/** The solutions a user can edit: visible and unmanaged. */
export async function loadSolutions(client: DataverseClient): Promise<Solution[]> {
    const rows = await getRows<{ solutionid: string; uniquename: string; friendlyname: string }>(
        client,
        collectionUrl("solutions", { select: ["solutionid", "uniquename", "friendlyname"], filter: "isvisible eq true and ismanaged eq false" }),
    );
    return rows.map((row) => ({ id: row.solutionid, name: row.uniquename, displayName: row.friendlyname })).sort(byDisplayName);
}

/** The component type of a table in a solution. */
const TABLE_COMPONENT = 1;

/**
 * The tables of a solution. The component list holds only ids. Reading the names of all tables at once takes about as
 * long as one filtered request, so that is what happens here instead of one filter per id.
 */
export async function loadTables(client: DataverseClient, solutionId: string): Promise<Table[]> {
    const [components, definitions] = await Promise.all([
        getRows<{ objectid: string }>(
            client,
            collectionUrl("solutioncomponents", {
                select: ["objectid"],
                filter: `_solutionid_value eq ${solutionId} and componenttype eq ${TABLE_COMPONENT}`,
            }),
        ),
        getRows<{ MetadataId: string; LogicalName: string; DisplayName: { UserLocalizedLabel: { Label: string } | null } }>(
            client,
            collectionUrl("EntityDefinitions", { select: ["MetadataId", "LogicalName", "DisplayName"] }),
        ),
    ]);
    const inSolution = new Set(components.map((component) => component.objectid));
    return definitions
        .filter((table) => inSolution.has(table.MetadataId))
        .map((table) => ({ name: table.LogicalName, displayName: table.DisplayName.UserLocalizedLabel?.Label ?? table.LogicalName }))
        .sort(byDisplayName);
}
