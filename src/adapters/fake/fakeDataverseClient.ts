/**
 * An in-memory Dataverse for the tests and the dev server. It understands exactly the kind of query the core
 * sends and rejects every other one. The demo world was recorded from a real environment (fixtures/commandLab.json,
 * cut down to the columns the tool reads, plus a few installed parts); the contract suite runs the same assertions
 * against both.
 */
import type { DataverseClient } from "../../core/ports";
import { redrawBar, untouched } from "./fakeApp";
import recorded from "./fixtures/commandLab.json";

/** The one table whose ribbon was recorded. */
export const LAB_TABLE = "cmdkit_lab";

type Row = Record<string, unknown>;

export interface FakeWorld {
    /** Rows by entity set, the way the Web API returns them. */
    tables: Record<string, Row[]>;
    /** What the app gets for the lab table, by ribbon context. */
    bars: Record<string, unknown>;
    /** The same by table, for those with a published ribbon. All the others have only the buttons of Microsoft. */
    otherBars: Record<string, Record<string, unknown>>;
    /** The code of the language the environment was made in. */
    baseLanguage: number;
    /** The codes of all installed languages. */
    languages: number[];
    /** 0 for a user who has never chosen one. */
    userLanguage: number;
    /** A small number makes the fake cut answers into pages like Dataverse does after 5,000 rows. */
    pageSize: number;
    /** False for an app that keeps its old copy of the ribbon whatever happens. */
    appRefreshes: boolean;
}

/** A fresh copy, so a test can change it. */
export const demoWorld = (): FakeWorld => ({
    ...structuredClone(recorded),
    otherBars: {},
    baseLanguage: 1033,
    languages: [1031, 1033],
    userLanguage: 1033,
    pageSize: 5000,
    appRefreshes: true,
});

const OWN_SETTINGS = `usersettingscollection?$select=uilanguageid&$filter=${encodeURIComponent("Microsoft.Dynamics.CRM.EqualUserId(PropertyName='systemuserid')")}`;

/** Reads a filter of the form `a eq 1 and b eq 'x'`, `a eq null or a eq 'y'` or `contains(a,'x')`. */
function rowFilter(filter: string): (row: Row) => boolean {
    const either = filter.split(" or ");
    if (either.length > 1) return (row) => either.some((part) => rowFilter(part)(row));
    const [isPart, name = "", part = ""] = /^contains\((\w+),'(.*)'\)$/.exec(filter) ?? [];
    if (isPart) return (row) => String(row[name]).toLowerCase().includes(part.replaceAll("''", "'").toLowerCase());
    const conditions = filter.split(" and ").map((condition) => {
        const [, column = "", literal = ""] = /^([\w/]+) eq (true|false|null|\d+|'[^']*'|[0-9a-f-]{36})$/.exec(condition) ?? [];
        if (!column) throw new Error(`The fake does not understand the filter: ${condition}`);
        return { column, value: literal.replaceAll("'", "").toLowerCase() };
    });
    // Dataverse compares texts without their case.
    const valueAt = (row: Row, path: string) => path.split("/").reduce<unknown>((value, key) => (value as Row | undefined)?.[key], row);
    return (row) => conditions.every(({ column, value }) => String(valueAt(row, column)).toLowerCase() === value);
}

const newestFirst = (rows: Row[]) => [...rows].sort((a, b) => String(b.modifiedon).localeCompare(String(a.modifiedon)));

export function createFakeDataverseClient(world: FakeWorld = demoWorld()): DataverseClient {
    const barOf = (table: string, context: string) => {
        if (table === LAB_TABLE) return world.bars[context] ?? {};
        const recording = untouched(context, table);
        return world.otherBars[table]?.[context] ?? redrawBar(recording, recording.ribbon, world.userLanguage);
    };
    const appData = ({ EntityLogicalName, MetadataNames: [context = ""] }: { EntityLogicalName: string; MetadataNames: string[] }) => ({
        Metadata: JSON.stringify(barOf(EntityLogicalName, context)),
    });

    const answer = (url: string): unknown => {
        const [path = "", search = ""] = url.split("?");
        const parameters = new URLSearchParams(search);
        if (path === "GetClientMetadata(ClientMetadataQuery=@q)") return appData(JSON.parse(parameters.get("@q") ?? "{}") as Parameters<typeof appData>[0]);
        if (path === "RetrieveProvisionedLanguages()") return { RetrieveProvisionedLanguages: world.languages };
        if (path === "organizations") return { value: [{ languagecode: world.baseLanguage }] };
        if (url === OWN_SETTINGS) return { value: [{ uilanguageid: world.userLanguage }] };
        const [, set = "", id] = /^(\w+)\(([0-9a-f-]{36})\)$/.exec(path) ?? [];
        if (id) {
            const record = world.tables[set]?.find((row) => Object.values(row).includes(id));
            if (!record) throw new Error(`The fake has no record ${path}`);
            return record;
        }
        // Every table has the columns of the lab table.
        const table = world.tables[path.replace(/^EntityDefinitions\(LogicalName='\w+'\)/, "EntityDefinitions(LogicalName='cmdkit_lab')")];
        if (!table) throw new Error(`The fake does not know: ${url}`);
        const filter = parameters.get("$filter");
        const found = filter === null ? table : table.filter(rowFilter(filter));
        const top = parameters.get("$top");
        const rows = top ? newestFirst(found).slice(0, Number(top)) : found;
        const columns = `${parameters.get("$select") ?? ""},${parameters.get("$expand") ?? ""}`.split(",").filter(Boolean);
        const start = Number(parameters.get("$skiptoken") ?? 0);
        const value = rows.slice(start, start + world.pageSize).map((row) => Object.fromEntries(columns.map((column) => [column, row[column]])));
        const next = start + world.pageSize;
        const following = `${url.replace(/&\$skiptoken=.*/, "")}&$skiptoken=${next}`;
        return next < rows.length ? { value, "@odata.nextLink": `https://fake.example/api/data/v9.2/${following}` } : { value };
    };

    return { getJson: (url) => Promise.resolve().then(() => answer(url)) };
}
