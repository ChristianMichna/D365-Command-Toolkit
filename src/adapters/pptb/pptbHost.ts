/** The tool inside the Power Platform ToolBox. The host signs in and attaches the token; the tool never sees it. */
import type { DataverseClient, DataverseRemover, DataverseWriter, Environment, LocalStore, OpenPage, SaveFile } from "../../core/ports";

/** True when the tool runs inside PPTB. */
export const hasPptbHost = () => "dataverseAPI" in window && "toolboxAPI" in window;

/** `queryData` takes a URL relative to /api/data/v9.x/, which is what the core builds, and returns the answer as it is. */
export const createPptbDataverseClient = (dataverse: Pick<DataverseAPI.API, "queryData">): DataverseClient => ({
    getJson: (relativeUrl) => dataverse.queryData(relativeUrl),
});

export const createPptbDataverseActions = (dataverse: Pick<DataverseAPI.API, "execute" | "create" | "delete">): DataverseWriter & DataverseRemover => ({
    execute: (operationName, parameters) => dataverse.execute({ operationName, operationType: "action", parameters }),
    create: async (table, row) => (await dataverse.create(table, row)).id,
    remove: (table, id) => dataverse.delete(table, id),
});

/** PPTB keeps the settings of each tool on the user's computer. */
export const createPptbLocalStore = (settings: Pick<ToolBoxAPI.SettingsAPI, "get" | "set">): LocalStore => ({
    get: (key) => settings.get(key) as Promise<unknown>,
    set: (key, value) => settings.set(key, value),
});

/** PPTB asks the user where to. */
export const createPptbSaveFile =
    (files: Pick<ToolBoxAPI.FileSystemAPI, "saveFile">): SaveFile =>
    (name, content) =>
        files.saveFile(name, content);

/** PPTB opens the browser, and the profile in it, that belongs to the connection. */
export const createPptbOpenPage =
    (utils: Pick<ToolBoxAPI.UtilsAPI, "openInConnectionBrowser">): OpenPage =>
    (url) =>
        utils.openInConnectionBrowser(url);

export async function pptbEnvironment(connections: Pick<ToolBoxAPI.ConnectionsAPI, "getActiveConnection">): Promise<Environment | null> {
    const connection = await connections.getActiveConnection();
    return connection && { name: connection.name, url: connection.url.replace(/\/+$/, ""), stage: connection.environment };
}
