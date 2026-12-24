/**
 * Ports: the only doors from the core to the outside world. The core never touches a host API (PPTB, fetch, DOM).
 */

/**
 * Read access to the Dataverse Web API. `getJson` takes a URL relative to `/api/data/v9.x/` and rejects with the
 * error Dataverse returns. Building the URL is the core's job, so the contract suite can send the same URLs to the
 * fake and to a live environment and prove that they answer alike.
 */
export interface DataverseClient {
    getJson(relativeUrl: string): Promise<unknown>;
}

/**
 * The actions that change an environment. They are a door of their own, so everything that only gets a
 * `DataverseClient` cannot write. `execute` calls an action of the Web API by name and rejects with the error of Dataverse.
 */
export interface DataverseActions {
    execute(name: string, parameters: Record<string, unknown>): Promise<unknown>;
}

/** What the window says about where the user works. */
export interface Environment {
    name: string;
    /** Its address without a slash at the end. */
    url: string;
    /** e.g. "Dev" or "Production". */
    stage: string;
}
