/** Takes away what the tool has brought into the environment. */
import { createStore, type StoreApi } from "zustand/vanilla";
import { loadAdded, removeAdded, type Added } from "../core/added";
import type { DataverseClient, DataverseRemover, Environment } from "../core/ports";
import { checkConnection } from "./connection";
import { isRunning, type PublishState } from "./publishStore";
import { failureOf, loaded, type Loadable } from "./ribbonStore";
import { TIME_LIMIT_MS } from "./within";

export interface AddedState {
    added: Loadable<Added[]>;
    /** @param environment The one the window was opened for, here and below. */
    load: (environment: Environment) => Promise<void>;
    /** The one that is on its way out, or the last one that did not go. One goes at a time. */
    removing: { id: string; state: Loadable<never> } | null;
    remove: (what: Added, environment: Environment) => Promise<void>;
}

export interface AddedHost {
    client: DataverseClient;
    actions: DataverseRemover;
    loadEnvironment: () => Promise<Environment | null>;
    timeLimitMs?: number;
}

/** @param onPageGone Told when nobody may count on the page any longer. */
export function createAddedStore(host: AddedHost, publisher: Pick<StoreApi<PublishState>, "getState">, onPageGone: () => void): StoreApi<AddedState> {
    const { timeLimitMs = TIME_LIMIT_MS } = host;
    return createStore<AddedState>((set, get) => ({
        added: { status: "idle" },
        async load(environment) {
            const request: AddedState["added"] = { status: "loading" };
            set({ added: request });
            const added = await loaded(
                timeLimitMs,
                checkConnection(host, timeLimitMs, environment).then(() => loadAdded(host.client)),
            );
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
            // A publish imports several times. Dataverse would refuse the next one, and the publish would stop halfway.
            if (isRunning(publisher.getState())) return set({ removing: null });
            // This is no query. It has the time it needs, and the user can go on meanwhile.
            await removeAdded(host.actions, what).then(
                () => set({ removing: null }),
                (error: unknown) => show(failureOf(error)),
            );
            // It may be gone also when the answer got lost on the way.
            if (what.what === "page") onPageGone();
            await get().load(environment);
        },
    }));
}
