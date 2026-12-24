/**
 * Test-only DataverseClient for a live environment. Never shipped: inside PPTB the host handles the sign-in and the
 * tool never sees a token. The developer confirms a device code in any browser; the refresh token then stays in the
 * temp folder of this machine (owner-only), so one confirmation covers a work session. Delete the file to sign out.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DataverseActions, DataverseClient } from "../../src/core/ports";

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

export async function createLiveDataverseClient(url: string): Promise<DataverseClient & DataverseActions> {
    const environmentUrl = new URL(url).origin;
    const token = await signIn(environmentUrl);
    return {
        async getJson(relativeUrl) {
            const response = await fetch(`${environmentUrl}/api/data/v9.2/${relativeUrl}`, {
                headers: { Authorization: `Bearer ${token}`, Accept: "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" },
            });
            if (!response.ok) throw new Error(`HTTP ${response.status} for ${relativeUrl}: ${await response.text()}`);
            return (await response.json()) as unknown;
        },
        async execute(name, parameters) {
            const response = await fetch(`${environmentUrl}/api/data/v9.2/${name}`, {
                method: "POST",
                headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" },
                body: JSON.stringify(parameters),
            });
            if (!response.ok) throw new Error(`HTTP ${response.status} for ${name}: ${await response.text()}`);
        },
    };
}
