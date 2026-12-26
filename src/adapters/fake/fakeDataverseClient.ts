/**
 * An in-memory Dataverse for the tests and the dev server. It understands exactly the kind of query the core
 * sends and rejects every other one. The demo world was recorded from a real environment (fixtures/commandLab.json,
 * cut down to the columns the tool reads, plus a few installed parts); the contract suite runs the same assertions
 * against both.
 */
import type { DataverseClient } from "../../core/ports";
import { redrawBar, untouched } from "./fakeApp";
import { locLabels, modernMetadata, withUsers } from "./fakeModern";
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
    /** The id of who is signed in. */
    me: string;
    /** How far the privileges of each user go, by their names. Null for an administrator, who has all of them. */
    roles: Record<string, Record<string, string> | null>;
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

/** Reads a filter of the form `a eq 1 and b eq 'x'`, `a eq null or a eq 'y'`, `a ne null` or `a eq 1 and contains(b,'x')`. */
function rowFilter(filter: string): (row: Row) => boolean {
    const either = filter.split(" or ");
    if (either.length > 1) return (row) => either.some((part) => rowFilter(part)(row));
    const [found, before, name = "", part = ""] = /^(?:(.*) and )?contains\((\w+),'(.*)'\)$/.exec(filter) ?? [];
    if (found) {
        const others = before === undefined ? () => true : rowFilter(before);
        return (row) => others(row) && String(row[name]).toLowerCase().includes(part.replaceAll("''", "'").toLowerCase());
    }
    const conditions = filter.split(" and ").map((condition) => {
        const [, column = "", operator, literal = ""] = /^([\w/]+) (eq|ne) (true|false|null|\d+|'[^']*'|[0-9a-f-]{36})$/.exec(condition) ?? [];
        if (!column) throw new Error(`The fake does not understand the filter: ${condition}`);
        return { column, isEqual: operator === "eq", value: literal.replaceAll("'", "").toLowerCase() };
    });
    // Dataverse compares texts without their case.
    const valueAt = (row: Row, path: string) => path.split("/").reduce<unknown>((value, key) => (value as Row | undefined)?.[key], row);
    return (row) => conditions.every(({ column, isEqual, value }) => (String(valueAt(row, column)).toLowerCase() === value) === isEqual);
}

const newestFirst = (rows: Row[]) => [...rows].sort((a, b) => String(b.modifiedon).localeCompare(String(a.modifiedon)));

const RIGHTS = ["Read", "Write", "Append", "AppendTo", "Create", "Delete", "Share", "Assign"];

/** What Dataverse says about the rights of a user. The only records of the fake are those of the lab table. */
function rightsAnswer({ roles, tables }: FakeWorld, user: string, question: string, asked: unknown): unknown {
    const role = roles[user];
    const depthOf = (name: string) => (role === null ? "Global" : role?.[name]);
    if (question === "RetrievePrincipalAccess") {
        const [record = ""] = /[0-9a-f-]{36}/.exec((asked as { "@odata.id": string })["@odata.id"]) ?? [];
        const row = tables.cmdkit_labs?.find((each) => each.cmdkit_labid === record);
        if (!row) throw new Error(`The fake has no record ${record}`);
        const rights = RIGHTS.filter((right) => {
            const depth = depthOf(`prv${right}cmdkit_lab`);
            return depth === "Basic" ? row._ownerid_value === user : depth !== undefined;
        });
        return { AccessRights: rights.map((right) => `${right}Access`).join(", ") || "None" };
    }
    const known = [...(tables.privileges ?? []).map(({ name }) => name), ...(tables.EntityDefinitions ?? []).flatMap(({ Privileges }) => namesIn(Privileges))];
    return {
        RolePrivileges: (asked as string[]).flatMap((name) => {
            if (!known.includes(name)) throw new Error(`Privilege with name ${name} was not found.`);
            const Depth = depthOf(name);
            return Depth === undefined ? [] : [{ PrivilegeName: name, Depth }];
        }),
    };
}
const namesIn = (privileges: unknown) => (privileges as Array<{ Name: string }>).map(({ Name }) => Name);

export function createFakeDataverseClient(world: FakeWorld = demoWorld()): DataverseClient {
    const barOf = (table: string, context: string) => {
        if (table === LAB_TABLE) return world.bars[context] ?? {};
        const recording = untouched(context, table);
        return world.otherBars[table]?.[context] ?? redrawBar(recording, recording.ribbon, world.userLanguage);
    };
    const appData = ({ EntityLogicalName, MetadataNames: [context = ""], AppId }: { EntityLogicalName: string; MetadataNames: string[]; AppId?: string }) => ({
        Metadata: JSON.stringify({ ...barOf(EntityLogicalName, context), ...(AppId && modernMetadata(world, EntityLogicalName, context, AppId)) }),
    });

    const answer = (url: string): unknown => {
        const [path = "", search = ""] = url.split("?");
        const parameters = new URLSearchParams(search);
        if (path === "GetClientMetadata(ClientMetadataQuery=@q)") return appData(JSON.parse(parameters.get("@q") ?? "{}") as Parameters<typeof appData>[0]);
        if (path === "RetrieveProvisionedLanguages()") return { RetrieveProvisionedLanguages: world.languages };
        if (path === "organizations") return { value: [{ languagecode: world.baseLanguage }] };
        if (url === OWN_SETTINGS) return { value: [{ uilanguageid: world.userLanguage }] };
        if (path === "RetrieveLocLabels(EntityMoniker=@e,AttributeName=@a,IncludeUnpublished=@u)") {
            const [, id = ""] = /^\{"@odata\.id":"appactions\(([0-9a-f-]{36})\)"\}$/.exec(parameters.get("@e") ?? "") ?? [];
            return locLabels(world, id, parameters.get("@a")?.replaceAll("'", "") ?? "");
        }
        if (path === "WhoAmI()") return { UserId: world.me };
        const [, user, question] = /^systemusers\(([0-9a-f-]{36})\)\/Microsoft\.Dynamics\.CRM\.(\w+)\(\w+=@p\)$/.exec(path) ?? [];
        if (user && question) return rightsAnswer(world, user, question, JSON.parse(parameters.get("@p") ?? "null"));
        const [, set = "", id] = /^(\w+)\(([0-9a-f-]{36})\)$/.exec(path) ?? [];
        if (id) {
            const record = world.tables[set]?.find((row) => Object.values(row).includes(id));
            if (!record) throw new Error(`The fake has no record ${path}`);
            return record;
        }
        const asked = /^EntityDefinitions\(LogicalName='(\w+)'\)/.exec(path)?.[1];
        if (asked && !world.tables.EntityDefinitions?.some(({ LogicalName }) => LogicalName === asked)) throw new Error(`HTTP 404 for ${url}`);
        // Every table has the columns of the lab table.
        const table = world.tables[path.replace(/^EntityDefinitions\(LogicalName='\w+'\)/, "EntityDefinitions(LogicalName='cmdkit_lab')")];
        if (!table) throw new Error(`The fake does not know: ${url}`);
        const filter = parameters.get("$filter");
        const found = filter === null ? table : table.filter(rowFilter(filter));
        const top = parameters.get("$top");
        const rows = top ? newestFirst(found).slice(0, Number(top)) : found;
        // What stands in the brackets of an expanded column was recorded that way.
        const expanded = (parameters.get("$expand") ?? "").replace(/\([^)]*\)/g, "");
        const columns = `${parameters.get("$select") ?? ""},${expanded}`.split(",").filter(Boolean);
        const start = Number(parameters.get("$skiptoken") ?? 0);
        const page = rows.slice(start, start + world.pageSize);
        const value = (path === "appactionrules" ? page.map((rule) => withUsers(world, rule)) : page).map((row) =>
            Object.fromEntries(columns.map((column) => [column, row[column]])),
        );
        const next = start + world.pageSize;
        const following = `${url.replace(/&\$skiptoken=.*/, "")}&$skiptoken=${next}`;
        return next < rows.length ? { value, "@odata.nextLink": `https://fake.example/api/data/v9.2/${following}` } : { value };
    };

    return { getJson: (url) => Promise.resolve().then(() => answer(url)) };
}
