/**
 * The way from the tool to the real app. A used browser keeps showing the old command bar of an app, even after several reloads. So the tool
 * can bring a small page into the environment (src/helper) that empties the store of the app in the browser and then opens the app. The same page
 * lets the user try a button in the real app without saving anything.
 */
import page from "virtual:helper-page";
import type { DataverseActions, DataverseClient } from "./ports";
import { importSolution, OWN_SOLUTIONS, packageFile } from "./solutionPackage";
import type { BarLocation } from "./ribbon/location";
import type { Table } from "./solutions";
import { collectionUrl, getRows, textLiteral } from "./webApi";

export interface App {
    id: string;
    name: string;
}

export interface AppAccess {
    /** The apps that hold the table, or all of them when none does. */
    apps: App[];
    isTableInApp: boolean;
    /** Whether the environment has the page that empties the store of the app. */
    hasPage: boolean;
}

/** A button to try in the app, as it is published. */
export interface Trial {
    /** What the app calls it on the page. */
    button: string;
    label: string;
    /** The bar it sits in. */
    place: BarLocation;
    /** Null for the list of the table. */
    record: string | null;
    /** The functions its conditions ask, and those its click runs. */
    rules: string[];
    actions: string[];
}

/** To be raised with every change of the page. An environment with a newer one keeps it. */
const VERSION = 4;
const PAGE = "cmdkit_/open.html";
const PAGE_ID = "5f0b3c0e-6a0f-4c0d-9a52-3f3a5f6f7a10";
/** Apps in the current look, the only ones with this command bar. */
const UNIFIED_CLIENT = 4;
const TABLE_COMPONENT = 1;

export async function loadAppAccess(client: DataverseClient, table: Pick<Table, "name">): Promise<AppAccess> {
    const holdersOf = async () => {
        const [definition] = await getRows<{ MetadataId: string }>(
            client,
            collectionUrl("EntityDefinitions", { select: ["MetadataId"], filter: `LogicalName eq ${textLiteral(table.name)}` }),
        );
        if (!definition) return [];
        const filter = `objectid eq ${definition.MetadataId} and componenttype eq ${TABLE_COMPONENT}`;
        return getRows<{ _appmoduleidunique_value: string }>(client, collectionUrl("appmodulecomponents", { select: ["_appmoduleidunique_value"], filter }));
    };
    const [rows, components, installed] = await Promise.all([
        getRows<{ appmoduleid: string; appmoduleidunique: string; name: string }>(
            client,
            collectionUrl("appmodules", { select: ["appmoduleid", "appmoduleidunique", "name"], filter: `clienttype eq ${UNIFIED_CLIENT} and statecode eq 0` }),
        ),
        holdersOf(),
        getRows<{ version: string }>(client, collectionUrl("solutions", { select: ["version"], filter: `uniquename eq ${textLiteral(OWN_SOLUTIONS.page)}` })),
    ]);
    const holders = new Set(components.map((component) => component._appmoduleidunique_value));
    const holding = rows.filter((app) => holders.has(app.appmoduleidunique));
    return {
        apps: (holding.length ? holding : rows).map((app) => ({ id: app.appmoduleid, name: app.name })).sort((a, b) => a.name.localeCompare(b.name)),
        isTableInApp: holding.length > 0,
        hasPage: installed.some(({ version }) => Number.parseInt(version) >= VERSION),
    };
}

/** Brings the page into the environment, as a managed solution of its own. Whoever deletes that solution removes the page with it. */
export function installPage(actions: DataverseActions): Promise<unknown> {
    const path = `WebResources/cmdkit_open${PAGE_ID}.html`;
    return importSolution(
        actions,
        packageFile({
            name: OWN_SOLUTIONS.page,
            title: "Command Toolkit (opens apps with their current command bar, and tries buttons without saving)",
            version: VERSION,
            isManaged: true,
            component: `<RootComponent type="61" schemaName="${PAGE}" behavior="0" />`,
            content: `<WebResources>
<WebResource>
<WebResourceId>{${PAGE_ID}}</WebResourceId>
<Name>${PAGE}</Name>
<DisplayName>Command Toolkit</DisplayName>
<WebResourceType>1</WebResourceType>
<IntroducedVersion>1.0</IntroducedVersion>
<IsEnabledForMobileClient>0</IsEnabledForMobileClient>
<IsAvailableForMobileOffline>0</IsAvailableForMobileOffline>
<IsCustomizable>0</IsCustomizable>
<CanBeDeleted>1</CanBeDeleted>
<IsHidden>0</IsHidden>
<FileName>/${path}</FileName>
</WebResource>
</WebResources>`,
            files: { [path]: page },
        }),
    );
}

/** The address of the list of a table in an app, by way of the page when the environment has it. */
export function appUrl(environmentUrl: string, app: App, table: Pick<Table, "name">, byPage: boolean): string {
    if (!byPage) return `${environmentUrl}/main.aspx?appid=${app.id}&pagetype=entitylist&etn=${table.name}`;
    return pageUrl(environmentUrl, { app: app.id, table: table.name });
}

/** The address at which the page runs the app for a trial. */
export function trialUrl(environmentUrl: string, app: App, table: Pick<Table, "name">, { button, label, place, record, rules, actions }: Trial): string {
    const lists = { rules: rules.join(","), actions: actions.join(",") };
    return pageUrl(environmentUrl, { app: app.id, table: table.name, ...(record !== null && { record }), button, label, place, ...lists });
}

/** Dataverse lets a page have no parameter but this one. */
const pageUrl = (environmentUrl: string, data: Record<string, string>) =>
    `${environmentUrl}/WebResources/${PAGE}?data=${encodeURIComponent(new URLSearchParams(data).toString())}`;
