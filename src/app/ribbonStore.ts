/**
 * What the window shows of an environment: solutions, tables, and the ribbon of the open table. The own buttons and the
 * bar of the app load side by side, so the user works with the own buttons while the slower bar is on its way.
 */
import { createStore, type StoreApi } from "zustand/vanilla";
import { messageOf } from "../core/errors";
import type { DataverseClient } from "../core/ports";
import { loadAppBar, type AppBar } from "../core/ribbon/appBar";
import type { BarLocation } from "../core/ribbon/location";
import { loadOwnRibbon, loadRibbonStamp, type OwnRibbon } from "../core/ribbon/ownRibbon";
import { loadSolutions, loadTables, type Solution, type Table } from "../core/solutions";

type Loadable<T> =
    { status: "idle" } | { status: "loading" } | { status: "ready"; value: T } | { status: "failed"; reason: "timeLimit" | "error"; message: string };

export interface RibbonState {
    solutions: Loadable<Solution[]>;
    solution: Solution | null;
    tables: Loadable<Table[]>;
    table: Table | null;
    location: BarLocation;
    own: Loadable<OwnRibbon>;
    bar: Loadable<AppBar>;
    loadSolutions(): Promise<void>;
    selectSolution(solution: Solution): Promise<void>;
    openTable(table: Table): Promise<void>;
    selectLocation(location: BarLocation): Promise<void>;
    /** Reads the open table again, also what is in memory. */
    refresh(): Promise<void>;
}

/** The owner's rule: nobody waits longer than this for a query. */
const TIME_LIMIT_MS = 30_000;

class TimeLimitError extends Error {}

/** The host cannot cancel a request, so a late answer is ignored. */
async function within<T>(limitMs: number, work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new TimeLimitError(`Dataverse did not answer within ${limitMs / 1000} seconds.`)), limitMs);
    });
    try {
        return await Promise.race([work, limit]);
    } finally {
        clearTimeout(timer);
    }
}

type Slot = "solutions" | "tables" | "own" | "bar";

export function createRibbonStore({ client, timeLimitMs = TIME_LIMIT_MS }: { client: DataverseClient; timeLimitMs?: number }): StoreApi<RibbonState> {
    /** Bars already read, each with the stamp of the ribbon it was made from. */
    const bars = new Map<string, { stamp: string; bar: AppBar }>();
    /** The latest load of each slot. An older one that answers later is dropped. */
    const latest = new Map<Slot, symbol>();

    return createStore<RibbonState>((set, get) => {
        async function fill<T>(slot: Slot, load: () => Promise<T>): Promise<void> {
            const ticket = Symbol(slot);
            latest.set(slot, ticket);
            const show = (value: Loadable<T>) => {
                if (latest.get(slot) === ticket) set({ [slot]: value });
            };
            show({ status: "loading" });
            try {
                show({ status: "ready", value: await within(timeLimitMs, load()) });
            } catch (error) {
                show({ status: "failed", reason: error instanceof TimeLimitError ? "timeLimit" : "error", message: messageOf(error) });
            }
        }

        /** The stamp is read before the bar: a publish in between makes the copy look old, never new. */
        async function currentBar(table: Table, location: BarLocation): Promise<AppBar> {
            const key = `${table.name}|${location}`;
            const stamp = await loadRibbonStamp(client, table.name);
            const known = bars.get(key);
            if (known?.stamp === stamp) return known.bar;
            const bar = await loadAppBar(client, table, location);
            bars.set(key, { stamp, bar });
            return bar;
        }

        const fillOwn = (table: Table) => fill("own", () => loadOwnRibbon(client, table.name));
        const fillBar = (table: Table) => fill("bar", () => currentBar(table, get().location));

        return {
            solutions: { status: "idle" },
            solution: null,
            tables: { status: "idle" },
            table: null,
            location: "form",
            own: { status: "idle" },
            bar: { status: "idle" },
            loadSolutions: () => fill("solutions", () => loadSolutions(client)),
            selectSolution(solution) {
                // The open table belongs to the old solution. Its answers that are still on their way no longer count.
                latest.delete("own");
                latest.delete("bar");
                set({ solution, table: null, own: { status: "idle" }, bar: { status: "idle" } });
                return fill("tables", () => loadTables(client, solution.id));
            },
            async openTable(table) {
                set({ table });
                await Promise.all([fillOwn(table), fillBar(table)]);
            },
            async selectLocation(location) {
                set({ location });
                const { table } = get();
                if (table) await fillBar(table);
            },
            async refresh() {
                bars.clear();
                const { table } = get();
                if (table) await Promise.all([fillOwn(table), fillBar(table)]);
            },
        };
    });
}
