/** What a user may do, so that the preview can answer the rules about privileges. The tool only reads it. */
import { searchNames, type RecordName } from "./records";
import type { DataverseClient } from "./ports";
import { DEPTHS, PRIVILEGES, type Check, type Depth } from "./ribbon/conditions";
import { collectionUrl, getRows, getWith, textLiteral } from "./webApi";

export interface Rights {
    /** How far each privilege goes, by `privilegeKey`. Null for one the user does not have. Nobody knows one that is missing. */
    depths: ReadonlyMap<string, Depth | null>;
    /** What the user may do with the record. */
    onRecord: ReadonlySet<string>;
}

/** The privileges some rules ask for: those on other tables, by the table, and those without one. */
export interface AskedPrivileges {
    tables: string[];
    others: string[];
}

export interface RightsQuestion {
    /** Null for who is signed in. */
    user: string | null;
    /** The one of the record. A rule may leave it out. */
    table: string;
    record: string;
    asked: AskedPrivileges;
}

type PrivilegeCheck = Extract<Check, { kind: "privilege" }>;

const isOnTable = ({ privilege }: PrivilegeCheck) => PRIVILEGES.includes(privilege);
const keyOf = (table: string, privilege: string) => `${table}|${privilege}`;
/** `table`: the one a rule without a table means. */
export const privilegeKey = (check: PrivilegeCheck, table: string) => (isOnTable(check) ? keyOf(check.table ?? table, check.privilege) : check.privilege);

const privilegeChecks = (checks: Check[]): PrivilegeCheck[] =>
    checks.flatMap((check) => (check.kind === "privilege" ? [check] : check.kind === "anyOf" ? check.groups.flatMap(privilegeChecks) : []));

/** `table`: the one of the bar, which belongs to every question anyway. */
export function privilegesIn(checks: Check[], table: string): AskedPrivileges {
    const all = privilegeChecks(checks).filter(({ ofRecord }) => !ofRecord);
    const tables = all.flatMap((check) => (isOnTable(check) && check.table !== null && check.table !== table ? [check.table] : []));
    const others = all.flatMap((check) => (isOnTable(check) ? [] : [check.privilege]));
    return { tables: [...new Set(tables)].sort(), others: [...new Set(others)].sort() };
}

/** People who sign in, not the accounts of programs. */
const PERSON = "accessmode eq 0 and isdisabled eq false";

export async function findUsers(client: DataverseClient, text: string): Promise<RecordName[]> {
    const found = await searchNames(client, "systemusers", { id: "systemuserid", name: "fullname" }, text, PERSON);
    return found.sort((a, b) => a.name.localeCompare(b.name));
}

const anyOf = (column: string, values: string[]) => values.map((value) => `${column} eq ${textLiteral(value)}`).join(" or ");

/** The names Dataverse has for the privileges, by `privilegeKey`. One without a name does not exist. */
async function loadNames(client: DataverseClient, table: string, { tables, others }: AskedPrivileges) {
    const [definitions, privileges] = await Promise.all([
        getRows<{ LogicalName: string; EntitySetName: string; Privileges: Array<{ Name: string; PrivilegeType: string }> }>(
            client,
            collectionUrl("EntityDefinitions", {
                select: ["LogicalName", "EntitySetName", "Privileges"],
                filter: anyOf("LogicalName", [table, ...tables]),
            }),
        ),
        others.length
            ? getRows<{ name: string }>(
                  client,
                  collectionUrl("privileges", {
                      select: ["name"],
                      filter: anyOf(
                          "name",
                          others.map((name) => `prv${name}`),
                      ),
                  }),
              )
            : [],
    ]);
    const set = definitions.find(({ LogicalName }) => LogicalName === table)?.EntitySetName;
    if (set === undefined) throw new Error(`The environment has no table ${table}.`);
    const names = new Map([
        ...definitions.flatMap(({ LogicalName, Privileges }) =>
            Privileges.map(({ Name, PrivilegeType }) => [keyOf(LogicalName, PrivilegeType), Name] as const),
        ),
        ...privileges.map(({ name }) => [name.replace(/^prv/, ""), name] as const),
    ]);
    return { set, names };
}

export async function loadRights(client: DataverseClient, { user, table, record, asked }: RightsQuestion): Promise<Rights> {
    const [{ set, names }, id] = await Promise.all([
        loadNames(client, table, asked),
        user ?? getWith<{ UserId: string }>(client, "WhoAmI()", "UserId").then(({ UserId }) => UserId),
    ]);
    const ask = <T>(name: string, parameter: string, value: unknown, field: keyof T & string) =>
        getWith<T>(client, `systemusers(${id})/Microsoft.Dynamics.CRM.${name}(${parameter}=@p)?@p=${encodeURIComponent(JSON.stringify(value))}`, field);
    const [{ RolePrivileges }, { AccessRights }] = await Promise.all([
        ask<{ RolePrivileges: Array<{ PrivilegeName: string; Depth: Depth }> }>(
            "RetrieveUserSetOfPrivilegesByNames",
            "PrivilegeNames",
            [...new Set(names.values())],
            "RolePrivileges",
        ),
        ask<{ AccessRights: string }>("RetrievePrincipalAccess", "Target", { "@odata.id": `${set}(${record})` }, "AccessRights"),
    ]);
    // The deepest comes last, so that it counts for a privilege from several roles.
    const byDepth = [...RolePrivileges].sort((a, b) => DEPTHS.indexOf(a.Depth) - DEPTHS.indexOf(b.Depth));
    const held = new Map(byDepth.map(({ PrivilegeName, Depth }) => [PrivilegeName, Depth]));
    return {
        depths: new Map([...names].map(([key, name]) => [key, held.get(name) ?? null])),
        onRecord: new Set(AccessRights.split(", ").flatMap((right) => (right.endsWith("Access") ? [right.slice(0, -"Access".length)] : []))),
    };
}
