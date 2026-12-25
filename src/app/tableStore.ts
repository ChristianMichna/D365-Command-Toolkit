/** Putting a table into a solution that does not have it. It is there at once and does not wait for a publish. */
import { createStore, type StoreApi } from "zustand/vanilla";
import type { DataverseActions, DataverseClient, Environment } from "../core/ports";
import { addTable, loadMissingTables, type Solution, type Table } from "../core/solutions";
import { checkConnection } from "./connection";
import { failureOf, type Loadable, type RibbonState } from "./ribbonStore";
import { TIME_LIMIT_MS, within } from "./within";

export interface TableState {
    /** The tables the solution asked for last does not have. */
    missing: { solution: string; tables: Loadable<Table[]> } | null;
    loadMissing: (solution: Solution) => Promise<void>;
    /** The table that is on its way into a solution, or the last one that nobody has seen arrive. One goes at a time. */
    adding: { table: Table; solution: string; state: Loadable<never> } | null;
    /**
     * @param openedFor Tells the environment the window was opened for. PPTB may not have answered yet.
     * @returns Whether the solution has it now.
     */
    addTable: (solution: Solution, table: Table, openedFor: () => Promise<Environment | null | undefined>) => Promise<boolean>;
    /** The user has seen that it did not arrive. One on its way stays. */
    dismiss: () => void;
}

export interface TableHost {
    client: DataverseClient;
    actions: DataverseActions;
    loadEnvironment: () => Promise<Environment | null>;
    timeLimitMs?: number;
}

export function createTableStore(host: TableHost, ribbons: Pick<StoreApi<RibbonState>, "getState">): StoreApi<TableState> {
    const { timeLimitMs = TIME_LIMIT_MS } = host;
    const client: DataverseClient = { getJson: (url) => within(timeLimitMs, host.client.getJson(url)) };
    const actions: DataverseActions = { execute: (name, parameters) => within(timeLimitMs, host.actions.execute(name, parameters)) };

    return createStore<TableState>((set, get) => ({
        missing: null,
        async loadMissing(solution) {
            const request: TableState["missing"] = { solution: solution.id, tables: { status: "loading" } };
            set({ missing: request });
            const tables = await loadMissingTables(client, solution.id).then((value) => ({ status: "ready" as const, value }), failureOf);
            if (get().missing === request) set({ missing: { ...request, tables } });
        },
        adding: null,
        async addTable(solution, table, openedFor) {
            if (get().adding?.state.status === "loading") return false;
            const adding = { table, solution: solution.id };
            set({ adding: { ...adding, state: { status: "loading" } } });
            try {
                await checkConnection(host, timeLimitMs, await openedFor());
                ribbons.getState().takeTables(solution, await addTable(client, actions, solution, table));
                set({ adding: null });
                // The user may be looking at the list again already.
                const { missing } = get();
                if (missing?.solution === solution.id && missing.tables.status === "ready") {
                    const value = missing.tables.value.filter(({ name }) => name !== table.name);
                    set({ missing: { ...missing, tables: { status: "ready", value } } });
                }
                return true;
            } catch (error) {
                set({ adding: { ...adding, state: failureOf(error) } });
                return false;
            }
        },
        dismiss: () => set(({ adding }) => (adding?.state.status === "failed" ? { adding: null } : {})),
    }));
}
