/** Takes away what the tool has brought into the environment. */
import { createStore, type StoreApi } from "zustand/vanilla";
import { loadAdded, removeAdded, type Added } from "../core/added";
import type { DataverseClient, DataverseRemover, Environment } from "../core/ports";
import { checkConnection } from "./connection";
import { failureOf, loaded, type Loadable } from "./ribbonStore";
import { TIME_LIMIT_MS } from "./within";

export interface AddedState {
    added: Loadable<Added[]>;
    load: () => Promise<void>;
    /** The one that is on its way out, or the last one that did not go. One goes at a time. */
    removing: { id: string; state: Loadable<never> } | null;
    /** @param environment The one the window was opened for. */
    remove: (what: Added, environment: Environment | null | undefined) => Promise<void>;
}

export interface AddedHost {
    client: DataverseClient;
    actions: DataverseRemover;
    loadEnvironment: () => Promise<Environment | null>;
    timeLimitMs?: number;
}

export function createAddedStore(host: AddedHost): StoreApi<AddedState> {
    const { timeLimitMs = TIME_LIMIT_MS } = host;
    return createStore<AddedState>((set, get) => ({
        added: { status: "idle" },
        async load() {
            const request: AddedState["added"] = { status: "loading" };
            set({ added: request });
            const added = await loaded(timeLimitMs, loadAdded(host.client));
            if (get().added === request) set({ added });
        },
        removing: null,
        async remove(what, environment) {
            if (get().removing?.state.status === "loading") return;
            const show = (state: Loadable<never>) => set({ removing: { id: what.id, state } });
            show({ status: "loading" });
            try {
                await checkConnection(host, timeLimitMs, environment);
            } catch (error) {
                return show(failureOf(error));
            }
            // This is no query. It has the time it needs, and the user can go on meanwhile.
            await removeAdded(host.actions, what).then(
                () => set({ removing: null }),
                (error: unknown) => show(failureOf(error)),
            );
            // It may be gone also when the answer got lost on the way.
            await get().load();
        },
    }));
}
