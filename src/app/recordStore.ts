/** The real record the preview goes by. */
import { createStore, type StoreApi } from "zustand/vanilla";
import type { DataverseClient } from "../core/ports";
import { findRecords, loadRecord, type RecordName, type RecordRow } from "../core/records";
import type { Table } from "../core/solutions";
import { loaded, type Loadable } from "./ribbonStore";
import { TIME_LIMIT_MS } from "./within";

export interface RecordState {
    /** What the last search has found. */
    found: Loadable<RecordName[]>;
    find: (table: Pick<Table, "name">, text: string) => Promise<void>;
    picked: { name: RecordName; row: Loadable<RecordRow> } | null;
    pick: (table: Pick<Table, "name">, name: RecordName) => Promise<void>;
    /** The preview goes on without a record. */
    leave: () => void;
}

interface RecordHost {
    client: DataverseClient;
    timeLimitMs?: number;
}

export function createRecordStore({ client, timeLimitMs = TIME_LIMIT_MS }: RecordHost): StoreApi<RecordState> {
    return createStore<RecordState>((set, get) => ({
        found: { status: "idle" },
        async find(table, text) {
            const request: RecordState["found"] = { status: "loading" };
            set({ found: request });
            const found = await loaded(timeLimitMs, findRecords(client, table, text));
            if (get().found === request) set({ found });
        },
        picked: null,
        async pick(table, name) {
            const request: RecordState["picked"] = { name, row: { status: "loading" } };
            set({ picked: request });
            const row = await loaded(timeLimitMs, loadRecord(client, table, name.id));
            if (get().picked === request) set({ picked: { name, row } });
        },
        leave: () => set({ picked: null }),
    }));
}
