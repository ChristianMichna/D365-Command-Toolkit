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

/** One change of a row or of what it points to, or an action. */
export interface RowRequest {
    method: "POST" | "PATCH" | "DELETE";
    /** Relative to `/api/data/v9.x/`, like everything the core asks for. So is an "@odata.id" in the body. */
    url: string;
    body?: Record<string, unknown>;
}

export interface DataverseRows {
    /** Does all of it in this order, or nothing. Then it rejects with the error of Dataverse. Null where the host cannot do that. */
    transact: ((requests: RowRequest[]) => Promise<unknown>) | null;
}

/** Creates single rows too. */
export interface DataverseWriter extends DataverseActions {
    /** Answers with the id. The table is named the way Dataverse names one row of it, e.g. "webresource". Rejects with the error of Dataverse. */
    create(table: string, row: Record<string, unknown>): Promise<string>;
}

/** Takes away single rows. Only what the tool itself has brought may go this way. */
export interface DataverseRemover {
    /** The table is named like for `create`. Rejects with the error of Dataverse. */
    remove(table: string, id: string): Promise<unknown>;
}

/**
 * Small data on the user's computer that outlives the window, such as the history of a ribbon. Values are plain JSON, never
 * tokens. Only a missing value reads as undefined or null; a read or write that fails rejects.
 */
export interface LocalStore {
    get(key: string): Promise<unknown>;
    set(key: string, value: unknown): Promise<void>;
}

/** Offers the user a text as a file. Resolves also when they do not want it after all. */
export type SaveFile = (name: string, content: string) => Promise<unknown>;

/** Opens an address in the browser the user is signed in with. */
export type OpenPage = (url: string) => Promise<unknown>;

/** What the window says about where the user works. */
export interface Environment {
    name: string;
    /** Its address without a slash at the end. */
    url: string;
    /** e.g. "Dev" or "Production". */
    stage: string;
}
