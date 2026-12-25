import type { Environment } from "../../core/ports";
import { createFakeDataverseActions } from "./fakeDataverseActions";
import { createFakeDataverseClient, demoWorld } from "./fakeDataverseClient";
import { createFakeLocalStore } from "./fakeLocalStore";

/** Everything the window needs, on one in-memory environment. */
export const createFakeHost = (world = demoWorld(), localStore = createFakeLocalStore()) => ({
    client: createFakeDataverseClient(world),
    actions: createFakeDataverseActions(world),
    localStore,
    /** As a download of the browser. */
    saveFile: (name: string, content: string) => {
        const link = document.createElement("a");
        link.href = `data:application/xml;charset=utf-8,${encodeURIComponent(content)}`;
        link.download = name;
        link.click();
        return Promise.resolve();
    },
    /** Only the server of `npm run dev` has a stand-in for the app. Any other demo says what would open. */
    openPage: (url: string) => {
        if (import.meta.env.DEV) {
            window.open(url, "_blank", "noopener");
            return Promise.resolve();
        }
        const text = `Demo. In a real environment the app opens here:\n\n${url}`;
        window.open(URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" })), "_blank", "noopener");
        return Promise.resolve();
    },
    loadEnvironment: (): Promise<Environment | null> => Promise.resolve({ name: "Demo", url: ".", stage: "Dev" }),
});
