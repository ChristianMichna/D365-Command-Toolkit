/**
 * Test-only DataverseClient for a live environment. Never shipped: inside PPTB the host handles the sign-in and the
 * tool never sees a token. The developer confirms a device code in any browser; the refresh token then stays in the
 * temp folder of this machine (owner-only), so one confirmation covers a work session. Delete the file to sign out.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DataverseClient, DataverseRemover, DataverseRows, DataverseWriter, RowRequest } from "../../src/core/ports";
import type { Solution } from "../../src/core/solutions";

/** Public client id of the Azure CLI, which every tenant trusts for an interactive Dataverse sign-in. */
const CLIENT_ID = "04b07795-8ddb-461a-bbee-02f9e1bf7b46";
const AUTHORITY = "https://login.microsoftonline.com/organizations/oauth2/v2.0";
const REFRESH_TOKEN_FILE = join(tmpdir(), "command-toolkit-live-refresh.txt");

interface TokenAnswer {
    access_token?: string;
    refresh_token?: string;
    error?: string;
}

async function post<T>(path: string, parameters: Record<string, string>): Promise<T> {
    const response = await fetch(`${AUTHORITY}/${path}`, { method: "POST", body: new URLSearchParams({ client_id: CLIENT_ID, ...parameters }) });
    return (await response.json()) as T;
}

function keep(answer: TokenAnswer): string | undefined {
    if (answer.refresh_token) {
        writeFileSync(REFRESH_TOKEN_FILE, answer.refresh_token, { mode: 0o600 });
        chmodSync(REFRESH_TOKEN_FILE, 0o600);
    }
    return answer.access_token;
}

async function signIn(environmentUrl: string): Promise<string> {
    const scope = `${environmentUrl}/.default offline_access`;
    if (existsSync(REFRESH_TOKEN_FILE)) {
        const refresh_token = readFileSync(REFRESH_TOKEN_FILE, "utf8").trim();
        const token = keep(await post<TokenAnswer>("token", { grant_type: "refresh_token", refresh_token, scope }));
        if (token) return token;
    }
    const start = await post<{ device_code: string; message: string; interval: number; expires_in: number; error?: string }>("devicecode", { scope });
    if (start.error) throw new Error(`No device code: ${start.error}`);
    console.warn(`\n${start.message}\n`);
    const deadline = Date.now() + start.expires_in * 1000;
    while (Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, start.interval * 1000));
        const answer = await post<TokenAnswer>("token", { grant_type: "urn:ietf:params:oauth:grant-type:device_code", device_code: start.device_code });
        const token = keep(answer);
        if (token) return token;
        if (answer.error !== "authorization_pending" && answer.error !== "slow_down") throw new Error(`Sign-in failed: ${answer.error ?? "no token"}`);
    }
    throw new Error("Nobody confirmed the device code in time.");
}

export interface LiveTools extends DataverseClient, DataverseWriter, DataverseRows, DataverseRemover {
    deletePicture: (name: string) => Promise<void>;
    /** Makes a solution and deletes it afterwards. */
    withEmptySolution: (work: (solution: Solution) => Promise<void>) => Promise<void>;
}

export async function createLiveDataverseClient(url: string): Promise<LiveTools> {
    const environmentUrl = new URL(url).origin;
    const token = await signIn(environmentUrl);
    const send = async (path: string, body: Record<string, unknown>) => {
        const response = await fetch(`${environmentUrl}/api/data/v9.2/${path}`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" },
            body: JSON.stringify(body),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status} for ${path}: ${await response.text()}`);
        return response;
    };
    const getJson = async (relativeUrl: string) => {
        const response = await fetch(`${environmentUrl}/api/data/v9.2/${relativeUrl}`, {
            headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" },
        });
        if (!response.ok) throw new Error(`HTTP ${response.status} for ${relativeUrl}: ${await response.text()}`);
        return (await response.json()) as unknown;
    };
    const deleteAt = async (path: string) => {
        const response = await fetch(`${environmentUrl}/api/data/v9.2/${path}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
    };
    /** All or nothing, the way PPTB sends it: a change set in a batch. */
    const transact = async (requests: RowRequest[]) => {
        const root = `${environmentUrl}/api/data/v9.2/`;
        const parts = requests.map(({ method, url, body }, index) => {
            const whole = body && "@odata.id" in body ? { ...body, "@odata.id": `${root}${String(body["@odata.id"])}` } : body;
            return [
                "--changes",
                "Content-Type: application/http",
                "Content-Transfer-Encoding: binary",
                `Content-ID: ${index + 1}`,
                "",
                `${method} ${root}${url} HTTP/1.1`,
                "Content-Type: application/json",
                "",
                body ? JSON.stringify(whole) : "",
            ].join("\r\n");
        });
        const response = await fetch(`${root}$batch`, {
            method: "POST",
            headers: { Authorization: `Bearer ${token}`, "Content-Type": "multipart/mixed;boundary=batch", Accept: "application/json", "OData-Version": "4.0" },
            body: ["--batch", "Content-Type: multipart/mixed;boundary=changes", "", ...parts, "--changes--", "--batch--", ""].join("\r\n"),
        });
        const answer = await response.text();
        if (!response.ok || /HTTP\/1\.1 [45]/.test(answer)) throw new Error(`HTTP ${response.status}: ${answer}`);
    };
    const createdId = ({ headers }: Response) => /\(([^)]+)\)$/.exec(headers.get("OData-EntityId") ?? "")![1]!;
    return {
        getJson,
        execute: send,
        transact,
        // True of the tables the tests create rows in.
        create: async (table, row) => createdId(await send(`${table}set`, row)),
        // True of solutions, the only rows the tool removes.
        remove: (table, id) => deleteAt(`${table}s(${id})`),
        async deletePicture(name) {
            // Pictures of the tests only.
            const filter = `name eq '${name}' and startswith(name,'cmdkit_/icons/')`;
            const { value } = (await getJson(`webresourceset?$select=webresourceid&$filter=${encodeURIComponent(filter)}`)) as {
                value: Array<{ webresourceid: string }>;
            };
            for (const { webresourceid } of value) await deleteAt(`webresourceset(${webresourceid})`);
        },
        async withEmptySolution(work) {
            const filter = encodeURIComponent("customizationprefix eq 'cmdkit'");
            const { value } = (await getJson(`publishers?$select=publisherid&$filter=${filter}`)) as { value: Array<{ publisherid: string }> };
            // Dataverse mixes up a solution with an earlier one of the same name.
            const name = `cmdkit_test${Date.now()}`;
            const publisher = `/publishers(${value[0]!.publisherid})`;
            const response = await send("solutions", { uniquename: name, friendlyname: name, version: "1.0", "publisherid@odata.bind": publisher });
            const id = createdId(response);
            await work({ id, name, displayName: name, prefix: "cmdkit" }).finally(() => deleteAt(`solutions(${id})`));
        },
    };
}
