/**
 * What the window shows of an environment: solutions, tables, and the ribbon of the open table. The own buttons and the
 * bar of the app load side by side, so the user works with the own buttons while the slower bar is on its way.
 */
import { createStore, type StoreApi } from "zustand/vanilla";
import { messageOf, ProblemError, type Problem } from "../core/errors";
import type { DataverseClient } from "../core/ports";
import { checkRibbon, type Finding } from "../core/ribbon/check";
import { loadAppBar, type AppBar } from "../core/ribbon/appBar";
import type { BarLocation } from "../core/ribbon/location";
import { ownButtons } from "../core/ribbon/ownButtons";
import { loadOwnRibbon, type OwnRibbon } from "../core/ribbon/ownRibbon";
import { loadSurroundings } from "../core/ribbon/surroundings";
import { loadSolutions, loadTables, type Solution, type Table } from "../core/solutions";
import { loadPictures, type Pictures } from "../core/webResources";

export type Loadable<T> =
    | { status: "idle" }
    | { status: "loading" }
    /** `outdated`: an earlier answer, shown while the current one loads. */
    | { status: "ready"; value: T; outdated?: true }
    | { status: "failed"; reason: Problem | "error"; message: string };

/** Everything the store loads. */
interface Loaded {
    solutions: Solution[];
    tables: Table[];
    own: OwnRibbon;
    /** What is wrong with the own ribbon. */
    findings: Finding[];
    bar: AppBar;
}
type Slots = { [Slot in keyof Loaded]: Loadable<Loaded[Slot]> };

export interface RibbonState extends Slots {
    solution: Solution | null;
    table: Table | null;
    location: BarLocation;
    /** The icons that are web resources. One that is not in here yet is on its way. */
    pictures: Pictures;
    loadSolutions(): Promise<unknown>;
    selectSolution(solution: Solution): Promise<unknown>;
    /** Opening the open table again reads it afresh. */
    openTable(table: Table, location: BarLocation): Promise<void>;
    selectLocation(location: BarLocation): Promise<void>;
}

/** The owner's rule: nobody waits longer than this for a query. */
const TIME_LIMIT_MS = 30_000;

/** The host cannot cancel a request, so a late answer is ignored. */
async function within<T>(limitMs: number, work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new ProblemError("timeLimit", `Dataverse did not answer within ${limitMs / 1000} seconds.`)), limitMs);
    });
    try {
        return await Promise.race([work, limit]);
    } finally {
        clearTimeout(timer);
    }
}

const IDLE = { status: "idle" } as const;
const LOADING = { status: "loading" } as const;

export function createRibbonStore({ client, timeLimitMs = TIME_LIMIT_MS }: { client: DataverseClient; timeLimitMs?: number }): StoreApi<RibbonState> {
    /**
     * Bars seen before, shown at once while the current one loads. They are always read again: nothing Dataverse
     * offers tells whether the app has a newer bar (its version number also rises while the content stays old).
     */
    const seenBars = new Map<string, { bar: AppBar; request: number }>();
    let barRequests = 0;
    const seenBar = (table: Table, location: BarLocation): Loadable<AppBar> => {
        const seen = seenBars.get(`${table.name}|${location}`);
        return seen ? { status: "ready", value: seen.bar, outdated: true } : LOADING;
    };

    /** The latest load of each slot. An older one that answers later is dropped. */
    const latest = new Map<keyof Loaded, symbol>();

    return createStore<RibbonState>((set, get) => {
        /** Loads into a slot; the caller has set what the slot shows until then. Tells whether this answer counted. */
        async function fill<Slot extends keyof Loaded>(slot: Slot, load: () => Promise<Loaded[Slot]>): Promise<boolean> {
            const ticket = Symbol(slot);
            latest.set(slot, ticket);
            let result: Loadable<Loaded[Slot]>;
            try {
                result = { status: "ready", value: await within(timeLimitMs, load()) };
            } catch (error) {
                result = { status: "failed", reason: error instanceof ProblemError ? error.problem : "error", message: messageOf(error) };
            }
            if (latest.get(slot) !== ticket) return false;
            set({ [slot]: result } as Pick<Slots, Slot>);
            return true;
        }

        /** The pictures asked for since the table was opened. Opening it again reads them afresh. */
        let asked = new Set<string>();

        /**
         * Reads the pictures of the buttons the user looks at. Own buttons without a known place are included, because the bar may show them here;
         * the entries of Microsoft's menus are not, because the window does not draw them.
         */
        async function showPictures(): Promise<void> {
            const { own, bar, location } = get();
            const ownHere = own.status === "ready" ? ownButtons(own.value).filter((button) => (button.location ?? location) === location) : [];
            const inBar = bar.status === "ready" ? bar.value.groups.flatMap((group) => group.controls) : [];
            const icons = [...ownHere, ...inBar].map((button) => button.icon);
            const names = [...new Set(icons.flatMap((icon) => (icon.kind === "webResource" ? [icon.name] : [])))].filter((name) => !asked.has(name));
            if (!names.length) return;
            const opening = asked;
            names.forEach((name) => opening.add(name));
            try {
                const pictures = await within(timeLimitMs, loadPictures(client, names));
                if (opening !== asked) return;
                set((state) => ({ pictures: { ...state.pictures, ...pictures } }));
            } catch {
                // An icon is no reason to stop: the window marks the ones it does not have, and the next look tries again.
                names.forEach((name) => opening.delete(name));
                if (opening !== asked) return;
                set((state) => ({ pictures: { ...Object.fromEntries(names.map((name) => [name, null])), ...state.pictures } }));
            }
        }

        const fillOwn = async (table: Table) => {
            if (!(await fill("own", () => loadOwnRibbon(client, table.name)))) return;
            await Promise.all([showPictures(), checkOwn()]);
        };

        async function checkOwn(): Promise<void> {
            const { own } = get();
            if (own.status !== "ready") return;
            set({ findings: LOADING });
            await fill("findings", async () => checkRibbon(own.value, await loadSurroundings(client, own.value)));
        }

        const fillBar = async (table: Table, location: BarLocation) => {
            await fill("bar", async () => {
                const key = `${table.name}|${location}`;
                const request = ++barRequests;
                const bar = await loadAppBar(client, table, location);
                // Answers may overtake each other; the one asked for last counts.
                if (request > (seenBars.get(key)?.request ?? 0)) seenBars.set(key, { bar, request });
                return bar;
            });
            await showPictures();
        };

        return {
            solutions: IDLE,
            solution: null,
            tables: IDLE,
            table: null,
            location: "form",
            pictures: {},
            own: IDLE,
            findings: IDLE,
            bar: IDLE,
            loadSolutions() {
                set({ solutions: LOADING });
                return fill("solutions", () => loadSolutions(client));
            },
            selectSolution(solution) {
                // The open table belongs to the old solution. Its answers that are still on their way no longer count.
                latest.delete("own");
                latest.delete("findings");
                latest.delete("bar");
                set({ solution, tables: LOADING, table: null, own: IDLE, findings: IDLE, bar: IDLE });
                return fill("tables", () => loadTables(client, solution.id));
            },
            async openTable(table, location) {
                asked = new Set();
                latest.delete("findings");
                set({ table, location, own: LOADING, findings: IDLE, bar: seenBar(table, location) });
                await Promise.all([fillOwn(table), fillBar(table, location)]);
            },
            async selectLocation(location) {
                const { table } = get();
                set({ location, bar: table ? seenBar(table, location) : IDLE });
                if (table) await Promise.all([showPictures(), fillBar(table, location)]);
            },
        };
    });
}
