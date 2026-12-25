import type { DataverseClient } from "../../src/core/ports";

/**
 * Wraps a client so that a test decides when slow answers arrive: requests whose URL holds a text given to `hold`
 * wait until the returned function is called. `requests` lists every URL in the order it was sent.
 */
export function createGatedClient(inner: DataverseClient) {
    const requests: string[] = [];
    const gates: Array<{ text: string; opened: Promise<void> }> = [];
    return {
        requests,
        /** Requests that ask for the bar of the lab table, the slow part. */
        barRequests: () => requests.filter((url) => url.startsWith("GetClientMetadata") && url.includes("cmdkit_lab")),
        hold: (text: string): (() => void) => {
            let open = () => {};
            gates.push({ text, opened: new Promise((resolve) => (open = resolve)) });
            return () => open();
        },
        client: {
            async getJson(url: string) {
                requests.push(url);
                for (const gate of gates) if (decodeURIComponent(url).includes(gate.text)) await gate.opened;
                return inner.getJson(url);
            },
        } satisfies DataverseClient,
    };
}
