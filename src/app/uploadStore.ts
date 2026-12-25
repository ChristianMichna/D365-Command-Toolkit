/** Bringing a picture from the user's computer into the environment, as the icon of a button. It is there at once and does not wait for a publish. */
import { createStore, type StoreApi } from "zustand/vanilla";
import type { DataverseClient, DataverseWriter, Environment } from "../core/ports";
import type { ButtonName } from "../core/ribbon/ribbonEdits";
import { uploadIcon } from "../core/webResources";
import { checkConnection } from "./connection";
import { failureOf, type Loadable, type RibbonState } from "./ribbonStore";
import { TIME_LIMIT_MS, within } from "./within";

export interface UploadState {
    /** The last file, with the name of its web resource. */
    upload: { file: string; result: Loadable<string> } | null;
    /** @param environment The one the window was opened for. */
    uploadIcon: (button: ButtonName, file: Pick<File, "name" | "arrayBuffer">, environment: Environment | null | undefined) => Promise<void>;
    /** The user has seen why it did not work. */
    dismiss: () => void;
}

export interface UploadHost {
    client: DataverseClient;
    actions: DataverseWriter;
    loadEnvironment: () => Promise<Environment | null>;
    timeLimitMs?: number;
}

export function createUploadStore(host: UploadHost, ribbons: Pick<StoreApi<RibbonState>, "getState">): StoreApi<UploadState> {
    const { timeLimitMs = TIME_LIMIT_MS } = host;
    const client: DataverseClient = { getJson: (url) => within(timeLimitMs, host.client.getJson(url)) };
    const actions: DataverseWriter = {
        execute: (name, parameters) => within(timeLimitMs, host.actions.execute(name, parameters)),
        create: (table, row) => within(timeLimitMs, host.actions.create(table, row)),
    };

    return createStore<UploadState>((set, get) => ({
        upload: null,
        async uploadIcon(button, file, environment) {
            const { solution, table } = ribbons.getState();
            if (!solution || !table || get().upload?.result.status === "loading") return;
            const finish = (result: Loadable<string>) => set({ upload: { file: file.name, result } });
            finish({ status: "loading" });
            try {
                const content = new Uint8Array(await file.arrayBuffer());
                await checkConnection(host, timeLimitMs, environment);
                const name = await uploadIcon(client, actions, solution, { name: file.name, content });
                await ribbons.getState().takePicture(name, table, button);
                finish({ status: "ready", value: name });
            } catch (error) {
                finish(failureOf(error));
            }
        },
        dismiss: () => set(({ upload }) => (upload?.result.status === "loading" ? {} : { upload: null })),
    }));
}
