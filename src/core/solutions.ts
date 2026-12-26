/** The way to a ribbon: the user picks a solution, then one of its tables. */
import { messageOf } from "./errors";
import type { DataverseActions, DataverseClient } from "./ports";
import { entityLiteral, WHOLE_APP } from "./ribbon/wholeApp";
import { OWN_SOLUTIONS } from "./solutionPackage";
import { collectionUrl, getRows, textLiteral } from "./webApi";

export interface Solution {
    id: string;
    name: string;
    displayName: string;
    /** What the names of new things in this solution start with, e.g. "contoso". */
    prefix: string;
}

export interface Table {
    /** The logical name, e.g. "contact". */
    name: string;
    displayName: string;
    /** What the table can do, as far as the rules of buttons ask for it. */
    traits: TableTrait[];
}

/** The yes/no columns of a table definition. Some are wrapped, because a solution can lock them. */
const TRAITS = ["HasActivities", "IsActivity", "IsBPFEntity", "IsBusinessProcessEnabled", "IsConnectionsEnabled", "IsValidForQueue"] as const;
export type TableTrait = (typeof TRAITS)[number];
type TableRow = Record<TableTrait, boolean | { Value: boolean } | null> & {
    MetadataId: string;
    LogicalName: string;
    IsCustomizable: { Value: boolean };
    IsIntersect: boolean;
    IsPrivate: boolean;
    DisplayName: { UserLocalizedLabel: { Label: string } | null };
};
const hasTrait = (row: TableRow) => (trait: TableTrait) => {
    const value = row[trait];
    return typeof value === "object" ? (value?.Value ?? false) : value;
};

const byDisplayName = (a: { displayName: string }, b: { displayName: string }) => a.displayName.localeCompare(b.displayName);

/** The solutions a user can edit: visible and unmanaged, but for the one the tool publishes with. */
export async function loadSolutions(client: DataverseClient): Promise<Solution[]> {
    const [rows, publishers] = await Promise.all([
        getRows<{ solutionid: string; uniquename: string; friendlyname: string; _publisherid_value: string }>(
            client,
            collectionUrl("solutions", {
                select: ["solutionid", "uniquename", "friendlyname", "_publisherid_value"],
                filter: "isvisible eq true and ismanaged eq false",
            }),
        ),
        getRows<{ publisherid: string; customizationprefix: string | null }>(
            client,
            collectionUrl("publishers", { select: ["publisherid", "customizationprefix"] }),
        ),
    ]);
    const prefixes = new Map(publishers.map((publisher) => [publisher.publisherid, publisher.customizationprefix]));
    return rows
        .filter((row) => row.uniquename !== OWN_SOLUTIONS.transport)
        .map((row) => ({ id: row.solutionid, name: row.uniquename, displayName: row.friendlyname, prefix: prefixes.get(row._publisherid_value) ?? "" }))
        .sort(byDisplayName);
}

/** The component type of a table in a solution. */
const TABLE_COMPONENT = 1;

/**
 * Every table, and the ids of those in a solution. The component list holds only ids. Reading the names of all tables at once takes about
 * as long as one filtered request, so that is what happens here instead of one filter per id.
 */
async function loadDefinitions(client: DataverseClient, solutionId: string) {
    const select = ["MetadataId", "LogicalName", "DisplayName", "IsCustomizable", "IsIntersect", "IsPrivate", ...TRAITS];
    const [components, definitions] = await Promise.all([
        getRows<{ objectid: string }>(
            client,
            collectionUrl("solutioncomponents", {
                select: ["objectid"],
                filter: `_solutionid_value eq ${solutionId} and componenttype eq ${TABLE_COMPONENT}`,
            }),
        ),
        getRows<TableRow>(client, collectionUrl("EntityDefinitions", { select })),
    ]);
    return { definitions, inSolution: new Set(components.map((component) => component.objectid)) };
}

const tablesFrom = (rows: TableRow[]): Table[] =>
    rows
        .map((row) => ({
            name: row.LogicalName,
            displayName: row.DisplayName.UserLocalizedLabel?.Label ?? row.LogicalName,
            traits: TRAITS.filter(hasTrait(row)),
        }))
        .sort(byDisplayName);

export async function loadTables(client: DataverseClient, solutionId: string): Promise<Table[]> {
    const { definitions, inSolution } = await loadDefinitions(client, solutionId);
    return tablesFrom(definitions.filter((table) => inSolution.has(table.MetadataId)));
}

/** A table by its name, or null when the environment has no such table. */
export async function findTable(client: DataverseClient, name: string): Promise<Table | null> {
    const select = ["LogicalName", "DisplayName", ...TRAITS];
    const rows = await getRows<TableRow>(client, collectionUrl("EntityDefinitions", { select, filter: `LogicalName eq ${textLiteral(name)}` }));
    return tablesFrom(rows)[0] ?? null;
}

/** The tables a solution does not have, without those nobody can customize and those that only connect others or belong to the system. */
export async function loadMissingTables(client: DataverseClient, solutionId: string): Promise<Table[]> {
    const { definitions, inSolution } = await loadDefinitions(client, solutionId);
    const canHaveButtons = ({ IsCustomizable, IsIntersect, IsPrivate }: TableRow) => IsCustomizable.Value && !IsIntersect && !IsPrivate;
    return tablesFrom(definitions.filter((table) => !inSolution.has(table.MetadataId) && canHaveButtons(table)));
}

/**
 * Puts a table into a solution, without its columns, forms and views. Its buttons travel with it all the same, which was tried in a real
 * environment.
 * @returns The tables of the solution, with the new one.
 */
export async function addTable(client: DataverseClient, actions: DataverseActions, solution: Solution, table: Pick<Table, "name">): Promise<Table[]> {
    const filter = `LogicalName eq ${textLiteral(table.name)}`;
    const [row] = await getRows<{ MetadataId: string }>(client, collectionUrl("EntityDefinitions", { select: ["MetadataId"], filter }));
    if (!row) throw new Error(`The environment has no table ${table.name}.`);
    // It may have worked even when the answer is an error or never comes, so the solution has the last word.
    const failure = await actions
        .execute("AddSolutionComponent", {
            ComponentId: row.MetadataId,
            ComponentType: TABLE_COMPONENT,
            SolutionUniqueName: solution.name,
            AddRequiredComponents: false,
            DoNotIncludeSubcomponents: true,
            // An empty list leaves out what the definition of the table says, too.
            IncludedComponentSettingsValues: [],
        })
        .then(
            () => null,
            (error: unknown) => (error instanceof Error ? error : new Error(String(error))),
        );
    const tables = await loadTables(client, solution.id).catch((error: unknown) => {
        if (failure === null) throw error;
        throw new Error(`${failure.message} ${messageOf(error)}`, { cause: failure });
    });
    if (!tables.some(({ name }) => name === table.name)) throw failure ?? new Error(`${solution.name} still lacks ${table.name}.`);
    return tables;
}

/** The component type of an own ribbon, here the one of the whole app. That of a table comes along with the table. */
const RIBBON_COMPONENT = 50;

/** Puts the ribbon of the whole app into a solution, unless it is in there. Every environment has one, even when nobody has customized it. */
export async function addWholeApp(client: DataverseClient, actions: DataverseActions, solution: Solution): Promise<void> {
    const filter = `entity eq ${entityLiteral(WHOLE_APP.name)} and ismanaged eq false`;
    const [ribbon] = await getRows<{ ribboncustomizationid: string }>(
        client,
        collectionUrl("ribboncustomizations", { select: ["ribboncustomizationid"], filter }),
    );
    if (!ribbon) throw new Error("The environment has no ribbon for the whole app.");
    const ComponentId = ribbon.ribboncustomizationid;
    const inSolution = `_solutionid_value eq ${solution.id} and componenttype eq ${RIBBON_COMPONENT} and objectid eq ${ComponentId}`;
    const isThere = async () => (await getRows(client, collectionUrl("solutioncomponents", { select: ["objectid"], filter: inSolution }))).length > 0;
    if (await isThere()) return;
    // It may have worked even when the answer is an error or never comes, so the solution has the last word.
    const failure = await actions
        .execute("AddSolutionComponent", {
            ComponentId,
            ComponentType: RIBBON_COMPONENT,
            SolutionUniqueName: solution.name,
            AddRequiredComponents: false,
        })
        .then(
            () => null,
            (error: unknown) => (error instanceof Error ? error : new Error(String(error))),
        );
    if (!(await isThere())) throw failure ?? new Error(`${solution.name} still lacks the ribbon of the whole app.`);
}
