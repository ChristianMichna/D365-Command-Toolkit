/** The tool inside the Power Platform ToolBox. The host signs in and attaches the token; the tool never sees it. */
import type { DataverseActions, DataverseClient, Environment } from "../../core/ports";

/** True when the tool runs inside PPTB. */
export const hasPptbHost = () => "dataverseAPI" in window && "toolboxAPI" in window;

/** `queryData` takes a URL relative to /api/data/v9.x/, which is what the core builds, and returns the answer as it is. */
export const createPptbDataverseClient = (dataverse: Pick<DataverseAPI.API, "queryData">): DataverseClient => ({
    getJson: (relativeUrl) => dataverse.queryData(relativeUrl),
});

export const createPptbDataverseActions = (dataverse: Pick<DataverseAPI.API, "execute">): DataverseActions => ({
    execute: (operationName, parameters) => dataverse.execute({ operationName, operationType: "action", parameters }),
});

export async function pptbEnvironment(connections: Pick<ToolBoxAPI.ConnectionsAPI, "getActiveConnection">): Promise<Environment | null> {
    const connection = await connections.getActiveConnection();
    return connection && { name: connection.name, url: connection.url.replace(/\/+$/, ""), stage: connection.environment };
}
