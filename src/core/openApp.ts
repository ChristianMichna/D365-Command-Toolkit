/**
 * The way from the tool to the real app. A used browser keeps showing the old command bar of an app, even after several reloads. So the tool
 * can bring a small page into the environment (src/helper) that empties the store of the app in the browser and then opens the app. The same page
 * lets the user try a button in the real app without saving anything.
 */
import page from "virtual:helper-page";
import { loadApps, type App, type AppsOfTable } from "./apps";
import type { DataverseActions, DataverseClient } from "./ports";
import { importSolution, OWN_SOLUTIONS, packageFile } from "./solutionPackage";
import type { BarLocation } from "./ribbon/location";
import { isWholeApp } from "./ribbon/wholeApp";
import type { Table } from "./solutions";
import { collectionUrl, getRows, textLiteral } from "./webApi";

export interface AppAccess extends AppsOfTable {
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
    /** The name of the only app that shows it. */
    onlyInApp: string | null;
    /** Null for the list of the table. */
    record: string | null;
    /** The functions its conditions ask, and those its click runs. */
    rules: string[];
    actions: string[];
}

/** To be raised with every change of the page. An environment with a newer one keeps it. */
const VERSION = 6;
const PAGE = "cmdkit_/open.html";
const PAGE_ID = "5f0b3c0e-6a0f-4c0d-9a52-3f3a5f6f7a10";

/** @param onlyIn The name of the only app that is of use. */
export async function loadAppAccess(client: DataverseClient, table: Pick<Table, "name">, onlyIn: string | null = null): Promise<AppAccess> {
    const [{ apps, isTableInApp }, installed] = await Promise.all([
        loadApps(client, table),
        getRows<{ version: string }>(client, collectionUrl("solutions", { select: ["version"], filter: `uniquename eq ${textLiteral(OWN_SOLUTIONS.page)}` })),
    ]);
    return {
        apps: onlyIn === null ? apps : apps.filter(({ name }) => name === onlyIn),
        isTableInApp,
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

/** What the page has to open. The bar at the very top is on every page of the app. */
const pageOf = (app: App, table: Pick<Table, "name">) => ({ app: app.id, ...(!isWholeApp(table.name) && { table: table.name }) });

/** The address of the list of a table in an app, or of the app itself for the bar at the very top, by way of the page when the environment has it. */
export function appUrl(environmentUrl: string, app: App, table: Pick<Table, "name">, byPage: boolean): string {
    const isAtTop = isWholeApp(table.name);
    if (byPage) return pageUrl(environmentUrl, pageOf(app, table));
    return `${environmentUrl}/main.aspx?appid=${app.id}${isAtTop ? "" : `&pagetype=entitylist&etn=${table.name}`}`;
}

/** The address at which the page runs the app for a trial. */
export function trialUrl(environmentUrl: string, app: App, table: Pick<Table, "name">, { button, label, place, record, rules, actions }: Trial): string {
    const lists = { rules: rules.join(","), actions: actions.join(",") };
    return pageUrl(environmentUrl, { ...pageOf(app, table), ...(record !== null && { record }), button, label, place, ...lists });
}

/** Dataverse lets a page have no parameter but this one. */
const pageUrl = (environmentUrl: string, data: Record<string, string>) =>
    `${environmentUrl}/WebResources/${PAGE}?data=${encodeURIComponent(new URLSearchParams(data).toString())}`;
