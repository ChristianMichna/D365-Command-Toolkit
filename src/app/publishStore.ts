/** Publishing as the window shows it: one at a time, step by step, with what was found afterwards. The user can go on working meanwhile. */
import { createStore, type StoreApi } from "zustand/vanilla";
import type { DataverseActions, DataverseClient, DataverseRows, Environment, LocalStore } from "../core/ports";
import { createHistory, historyEntries, type HistoryEntry } from "../core/ribbon/history";
import { loadOwnRibbon, type OwnRibbon } from "../core/ribbon/ownRibbon";
import { isSending, publishRibbon, type PublishResult, type PublishStep } from "../core/ribbon/publish";
import { changesBetween } from "../core/ribbon/ribbonChanges";
import type { Solution, Table } from "../core/solutions";
import { checkConnection } from "./connection";
import { failureOf, type Loadable, type RibbonState } from "./ribbonStore";
import { TIME_LIMIT_MS, within } from "./within";

export interface Publishing {
    table: Table;
    solution: Solution;
    base: OwnRibbon;
    draft: OwnRibbon;
    /** The steps so far, with the times they began and ended. */
    steps: Array<{ step: PublishStep; since: number; until: number | null }>;
    /** Null while it is running. "otherEnvironment": the window now works on another one than it was opened for. */
    result: PublishResult | { kind: "otherEnvironment" } | null;
    /** Whether anything has been sent, now or earlier, that may still change the environment. */
    wasSent: boolean;
    /** Whether the environment holds the draft, as far as anybody knows, wherever else it is missing. */
    isStored: boolean;
}

interface Sent {
    base: OwnRibbon;
    drafts: OwnRibbon[];
}

export interface PublishState {
    /** Undefined until it is known, null when there is none. */
    environment: Environment | null | undefined;
    /** The publish that is running, or the last one until the user has seen it. */
    publishing: Publishing | null;
    /** By table: the drafts that were sent while nobody knows whether they have arrived, and the state they were made from. */
    inDoubt: ReadonlyMap<string, Sent>;
    loadEnvironment: () => Promise<void>;
    /** Publishes the draft of the open table. Without one it brings the loaded state back, as long as an earlier draft may have arrived. */
    publish: () => Promise<void>;
    /** Sends the same again. */
    retry: () => Promise<void>;
    /** Sends the loaded state of the open table again, for one that the app does not show. */
    repeat: () => Promise<void>;
    dismiss: () => void;
    /** The published states of the table asked for last, the newest first. */
    history: { table: string; states: Loadable<HistoryEntry[]> } | null;
    loadHistory: (table: Table) => Promise<void>;
    /** The next look at a history starts afresh. */
    closeHistory: () => void;
}

/** What publishing needs from outside, besides reading. */
export interface PublishHost {
    client: DataverseClient;
    actions: DataverseActions & DataverseRows;
    localStore: LocalStore;
    loadEnvironment: () => Promise<Environment | null>;
    wait?: (milliseconds: number) => Promise<unknown>;
    timeLimitMs?: number;
}

/** The drafts made from this state that may have arrived without a word. */
export function sentFrom({ inDoubt }: Pick<PublishState, "inDoubt">, base: OwnRibbon): OwnRibbon[] {
    const sent = inDoubt.get(base.table);
    return sent && !changesBetween(sent.base, base).length ? sent.drafts : [];
}

export const isRunning = ({ publishing }: Pick<PublishState, "publishing">): boolean => publishing !== null && !publishing.result;

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function createPublishStore(
    { client: host, actions, localStore, loadEnvironment, wait = pause, timeLimitMs = TIME_LIMIT_MS }: PublishHost,
    ribbons: Pick<StoreApi<RibbonState>, "getState">,
): StoreApi<PublishState> {
    const client: DataverseClient = { getJson: (url) => within(timeLimitMs, host.getJson(url)) };

    return createStore<PublishState>((set, get) => {
        const update = (change: (publishing: Publishing) => Partial<Publishing>) =>
            set(({ publishing }) => ({ publishing: publishing && { ...publishing, ...change(publishing) } }));
        const noteSent = (table: string, sent: Sent | null) =>
            set(({ inDoubt }) => {
                const others = [...inDoubt].filter(([name]) => name !== table);
                return { inDoubt: new Map(sent ? [...others, [table, sent]] : others) };
            });
        const ended = (steps: Publishing["steps"]) => steps.map((each) => ({ ...each, until: each.until ?? Date.now() }));

        async function send({ solution, base, draft }: Publishing): Promise<Publishing["result"]> {
            const environment = await checkConnection({ loadEnvironment }, timeLimitMs, get().environment).catch(() => null);
            if (!environment) return { kind: "otherEnvironment" };
            const earlier = sentFrom(get(), base);
            const onStep = (step: PublishStep) => {
                // The loaded state itself is no surprise when it arrives late.
                if (isSending(step) && changesBetween(base, draft).length) noteSent(base.table, { base, drafts: [...earlier, draft] });
                update(({ steps, wasSent }) => ({
                    steps: [...ended(steps), { step, since: Date.now(), until: null }],
                    wasSent: wasSent || isSending(step),
                }));
            };
            const history = createHistory(localStore, environment.url);
            return publishRibbon({ client, actions, history, wait, onStep }, { solutionId: solution.id, base, draft, sent: earlier });
        }

        /** Also a publish that broke off may have brought the draft into the environment. Null when nobody knows. */
        async function isStoredAfter({ draft }: Publishing, result: Publishing["result"]): Promise<boolean | null> {
            if (result?.kind === "conflict") return false;
            if (result?.kind === "written" && result.proof.environment) return !result.proof.environment.length;
            const stored = result?.kind === "otherEnvironment" ? null : await loadOwnRibbon(client, draft.table).catch(() => null);
            return stored && !changesBetween(stored, draft).length;
        }

        async function run(request: Publishing) {
            if (isRunning(get())) return;
            set({ publishing: { ...request, steps: [], result: null } });
            const result = await send(request);
            const isStored = (await isStoredAfter(request, result)) ?? request.isStored;
            if (isStored) {
                // When the draft is the old state and nothing was finished, an earlier draft may still be on its way.
                if (result?.kind === "written" || changesBetween(request.base, request.draft).length) noteSent(request.draft.table, null);
                ribbons.getState().settle(request.table, request.draft);
            }
            update(({ steps }) => ({ result, isStored, steps: ended(steps) }));
        }

        /** Publishes a state of the open table that was made from the loaded one. */
        async function publishState(draftOf: (own: OwnRibbon) => OwnRibbon | null) {
            const { solution, table, own } = ribbons.getState();
            const draft = own.status === "ready" ? draftOf(own.value) : null;
            if (!solution || !table || own.status !== "ready" || !draft) return;
            const wasSent = sentFrom(get(), own.value).length > 0;
            await run({ solution, table, base: own.value, draft, steps: [], result: null, wasSent, isStored: false });
        }

        /** Only the last question for a history counts. */
        let asked = Symbol();

        return {
            environment: undefined,
            publishing: null,
            inDoubt: new Map(),
            loadEnvironment: () =>
                within(timeLimitMs, loadEnvironment()).then(
                    (environment) => set({ environment }),
                    () => set({ environment: null }),
                ),
            publish: () => publishState((own) => ribbons.getState().edits?.draft ?? (sentFrom(get(), own).length ? own : null)),
            repeat: () => publishState((own) => own),
            async retry() {
                const { publishing } = get();
                if (publishing) await run(publishing);
            },
            history: null,
            async loadHistory(table) {
                const request = (asked = Symbol());
                // Read again, the old answer stays until the new one is there.
                if (get().history?.table !== table.name) set({ history: { table: table.name, states: { status: "loading" } } });
                const { environment } = get();
                const states = await within(timeLimitMs, environment ? createHistory(localStore, environment.url).load(table.name) : Promise.resolve([])).then(
                    (versions) => ({ status: "ready" as const, value: historyEntries(versions) }),
                    failureOf,
                );
                if (request === asked) set({ history: { table: table.name, states } });
            },
            closeHistory() {
                asked = Symbol();
                set({ history: null });
            },
            dismiss: () => set(({ publishing }) => (publishing?.result ? { publishing: null } : {})),
        };
    });
}
