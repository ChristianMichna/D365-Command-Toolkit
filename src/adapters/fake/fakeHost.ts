import type { Environment } from "../../core/ports";
import { createFakeDataverseActions } from "./fakeDataverseActions";
import { createFakeDataverseClient, demoWorld } from "./fakeDataverseClient";
import { createFakeLocalStore } from "./fakeLocalStore";

/** Everything the window needs, on one in-memory environment. */
export const createFakeHost = (world = demoWorld()) => ({
    client: createFakeDataverseClient(world),
    actions: createFakeDataverseActions(world),
    localStore: createFakeLocalStore(),
    /** As a download of the browser. */
    saveFile: (name: string, content: string) => {
        const link = document.createElement("a");
        link.href = `data:application/xml;charset=utf-8,${encodeURIComponent(content)}`;
        link.download = name;
        link.click();
        return Promise.resolve();
    },
    loadEnvironment: (): Promise<Environment | null> => Promise.resolve({ name: "Command Lab", url: ".", stage: "Demo" }),
});
