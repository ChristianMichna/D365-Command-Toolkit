/**
 * An in-memory Dataverse for the tests and, later, the dev server. It answers exactly the queries the core sends and
 * rejects every other one. The demo world was recorded from a real environment (fixtures/commandLab.json, cut down to
 * the columns the tool reads); the contract suite runs the same assertions against both.
 */
import type { DataverseClient } from "../../core/ports";
import recorded from "./fixtures/commandLab.json";

type Row = Record<string, unknown>;
/** Rows of a ribbon table belong to one table; only unmanaged ones are kept here. */
type RibbonRow<T> = T & { entity: string };

export interface FakeWorld {
    solutions: Array<{ solutionid: string; uniquename: string; friendlyname: string }>;
    /** Which table is part of which solution, both by unique name. */
    components: Array<{ solution: string; table: string }>;
    definitions: Array<{ MetadataId: string; LogicalName: string; DisplayName: { UserLocalizedLabel: { Label: string; LanguageCode: number } | null } }>;
    customizations: Array<RibbonRow<{ ribboncustomizationid: string; versionnumber: number }>>;
    diffs: Array<RibbonRow<{ diffid: string; rdx: string }>>;
    commands: Array<RibbonRow<{ command: string; commanddefinition: string }>>;
    rules: Array<RibbonRow<{ ruleid: string; ruledefinition: string }>>;
    /** What the app gets for the lab table, by ribbon context. Every table answers with it. */
    bars: Record<string, unknown>;
    /** A small number makes the fake cut answers into pages like Dataverse does after 5,000 rows. */
    pageSize: number;
}

/** A fresh copy, so a test can change it. */
export const demoWorld = (): FakeWorld => ({ ...structuredClone(recorded), pageSize: 5000 });

const match = (text: string, pattern: RegExp): string => {
    const found = pattern.exec(text)?.[1];
    if (found === undefined) throw new Error(`The fake does not understand: ${text}`);
    return found;
};

export function createFakeDataverseClient(world: FakeWorld = demoWorld()): DataverseClient {
    const ofTable = <T>(rows: Array<RibbonRow<T>>, filter: string) => {
        const table = match(filter, /entity eq '([^']*)'/);
        return rows.filter((row) => row.entity === table);
    };
    const collections: Record<string, (filter: string) => Row[]> = {
        solutions: () => world.solutions,
        solutioncomponents: (filter) => {
            const id = match(filter, /_solutionid_value eq ([0-9a-f-]+)/);
            const solution = world.solutions.find((s) => s.solutionid === id)?.uniquename;
            const tables = world.components.filter((c) => c.solution === solution).map((c) => c.table);
            return world.definitions.filter((d) => tables.includes(d.LogicalName)).map((d) => ({ objectid: d.MetadataId }));
        },
        EntityDefinitions: () => world.definitions,
        ribboncustomizations: (filter) => ofTable(world.customizations, filter),
        ribbondiffs: (filter) => ofTable(world.diffs, filter),
        ribboncommands: (filter) => ofTable(world.commands, filter),
        ribbonrules: (filter) => ofTable(world.rules, filter),
    };

    const appData = (query: { MetadataNames: string[] }) => ({ Metadata: JSON.stringify(world.bars[query.MetadataNames[0] ?? ""] ?? {}) });

    const answer = (url: string): unknown => {
        const [path = "", search = ""] = url.split("?");
        const parameters = new URLSearchParams(search);
        if (path === "GetClientMetadata(ClientMetadataQuery=@q)") return appData(JSON.parse(parameters.get("@q") ?? "{}") as { MetadataNames: string[] });
        const rows = collections[path]?.(parameters.get("$filter") ?? "");
        if (!rows) throw new Error(`The fake does not know: ${url}`);
        const columns = (parameters.get("$select") ?? "").split(",");
        const value = rows.slice(0, world.pageSize).map((row) => Object.fromEntries(columns.map((column) => [column, row[column]])));
        return rows.length > world.pageSize ? { value, "@odata.nextLink": `https://fake.example/api/data/v9.2/${url}&$skiptoken=2` } : { value };
    };

    return { getJson: (url) => Promise.resolve().then(() => answer(url)) };
}
