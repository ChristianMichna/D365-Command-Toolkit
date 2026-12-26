/** The apps of the environment. */
import type { DataverseClient } from "./ports";
import { isWholeApp } from "./ribbon/wholeApp";
import type { Table } from "./solutions";
import { collectionUrl, getRows, textLiteral } from "./webApi";

export interface App {
    id: string;
    name: string;
}

export interface AppsOfTable {
    /** The apps that hold the table, or all of them when none does or no table is meant. */
    apps: App[];
    isTableInApp: boolean;
}

/** Apps in the current look, the only ones with this command bar. */
const UNIFIED_CLIENT = 4;
const TABLE_COMPONENT = 1;

export async function loadApps(client: DataverseClient, table: Pick<Table, "name">): Promise<AppsOfTable> {
    const isAnyOfUse = isWholeApp(table.name);
    const holdersOf = async () => {
        if (isAnyOfUse) return [];
        const [definition] = await getRows<{ MetadataId: string }>(
            client,
            collectionUrl("EntityDefinitions", { select: ["MetadataId"], filter: `LogicalName eq ${textLiteral(table.name)}` }),
        );
        if (!definition) return [];
        const filter = `objectid eq ${definition.MetadataId} and componenttype eq ${TABLE_COMPONENT}`;
        return getRows<{ _appmoduleidunique_value: string }>(client, collectionUrl("appmodulecomponents", { select: ["_appmoduleidunique_value"], filter }));
    };
    const [rows, components] = await Promise.all([
        getRows<{ appmoduleid: string; appmoduleidunique: string; name: string }>(
            client,
            collectionUrl("appmodules", { select: ["appmoduleid", "appmoduleidunique", "name"], filter: `clienttype eq ${UNIFIED_CLIENT} and statecode eq 0` }),
        ),
        holdersOf(),
    ]);
    const holders = new Set(components.map((component) => component._appmoduleidunique_value));
    const holding = rows.filter((app) => holders.has(app.appmoduleidunique));
    return {
        apps: (holding.length ? holding : rows).map((app) => ({ id: app.appmoduleid, name: app.name })).sort((a, b) => a.name.localeCompare(b.name)),
        isTableInApp: isAnyOfUse || holding.length > 0,
    };
}
