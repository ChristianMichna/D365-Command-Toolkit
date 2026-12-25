import type { Environment } from "../../core/ports";
import { createFakeDataverseActions } from "./fakeDataverseActions";
import { createFakeDataverseClient, demoWorld } from "./fakeDataverseClient";
import { createFakeLocalStore } from "./fakeLocalStore";

/** Everything the window needs, on one in-memory environment. */
export const createFakeHost = (world = demoWorld()) => ({
    client: createFakeDataverseClient(world),
    actions: createFakeDataverseActions(world),
    localStore: createFakeLocalStore(),
    loadEnvironment: (): Promise<Environment | null> => Promise.resolve({ name: "Command Lab", url: ".", stage: "Demo" }),
});
