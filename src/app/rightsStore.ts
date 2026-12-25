/** Whose rights the preview goes by. */
import { createStore, type StoreApi } from "zustand/vanilla";
import type { DataverseClient } from "../core/ports";
import type { RecordName } from "../core/records";
import { findUsers, loadRights, type Rights, type RightsQuestion } from "../core/rights";
import { loaded, type Loadable } from "./ribbonStore";
import { TIME_LIMIT_MS } from "./within";

export interface RightsState {
    /** What the last search has found. */
    found: Loadable<RecordName[]>;
    find: (text: string) => Promise<void>;
    /** Null for who is signed in. */
    user: RecordName | null;
    seeAs: (user: RecordName | null) => void;
    /** Those of the user. */
    rights: Loadable<Rights>;
    /** Asks nothing twice in a row, so the window can call it whenever something changes. */
    load: (question: Omit<RightsQuestion, "user">) => Promise<void>;
    /** Asks the last question again. */
    retry: () => Promise<void>;
    /** The preview goes on without a user. */
    leave: () => void;
}

export function createRightsStore({ client, timeLimitMs = TIME_LIMIT_MS }: { client: DataverseClient; timeLimitMs?: number }): StoreApi<RightsState> {
    /** What the rights in the store are the answer to. */
    let last: RightsQuestion | null = null;

    return createStore<RightsState>((set, get) => ({
        found: { status: "idle" },
        async find(text) {
            const request: RightsState["found"] = { status: "loading" };
            set({ found: request });
            const found = await loaded(timeLimitMs, findUsers(client, text));
            if (get().found === request) set({ found });
        },
        user: null,
        seeAs: (user) => set({ user }),
        rights: { status: "idle" },
        async load(asked) {
            const question = { ...asked, user: get().user?.id ?? null };
            if (JSON.stringify(question) === JSON.stringify(last)) return;
            last = question;
            await get().retry();
        },
        async retry() {
            if (!last) return;
            const request: RightsState["rights"] = { status: "loading" };
            set({ rights: request });
            const rights = await loaded(timeLimitMs, loadRights(client, last));
            if (get().rights === request) set({ rights });
        },
        leave() {
            last = null;
            set({ user: null, rights: { status: "idle" } });
        },
    }));
}
