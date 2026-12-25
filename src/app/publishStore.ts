/** Publishing as the window shows it: one at a time, step by step, with what was found afterwards. The user can go on working meanwhile. */
import { createStore, type StoreApi } from "zustand/vanilla";
import type { DataverseActions, DataverseClient, Environment, LocalStore } from "../core/ports";
import { createHistory } from "../core/ribbon/history";
import { loadOwnRibbon, type OwnRibbon } from "../core/ribbon/ownRibbon";
import { publishRibbon, type PublishResult, type PublishStep } from "../core/ribbon/publish";
import { changesBetween } from "../core/ribbon/ribbonChanges";
import type { Solution, Table } from "../core/solutions";
import type { RibbonState } from "./ribbonStore";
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

export interface PublishState {
    /** Undefined until it is known, null when there is none. */
    environment: Environment | null | undefined;
    /** The publish that is running, or the last one until the user has seen it. */
    publishing: Publishing | null;
    loadEnvironment: () => Promise<void>;
    /** Publishes the draft of the open table. */
    publish: () => Promise<void>;
    /** Sends the same again. */
    retry: () => Promise<void>;
    dismiss: () => void;
}

/** What publishing needs from outside, besides reading. */
export interface PublishHost {
    client: DataverseClient;
    actions: DataverseActions;
    localStore: LocalStore;
    loadEnvironment: () => Promise<Environment | null>;
    wait?: (milliseconds: number) => Promise<unknown>;
    timeLimitMs?: number;
}

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function createPublishStore(
    { client: host, actions, localStore, loadEnvironment, wait = pause, timeLimitMs = TIME_LIMIT_MS }: PublishHost,
    ribbons: Pick<StoreApi<RibbonState>, "getState">,
): StoreApi<PublishState> {
    const client: DataverseClient = { getJson: (url) => within(timeLimitMs, host.getJson(url)) };
    /** The drafts that were sent for each table while nobody knows whether they have arrived, with the state they were made from. */
    const sent = new Map<string, { base: OwnRibbon; drafts: OwnRibbon[] }>();
    const sentFrom = (base: OwnRibbon) => {
        const kept = sent.get(base.table);
        return kept?.base === base ? kept.drafts : [];
    };

    return createStore<PublishState>((set, get) => {
        const update = (change: (publishing: Publishing) => Partial<Publishing>) =>
            set(({ publishing }) => ({ publishing: publishing && { ...publishing, ...change(publishing) } }));
        const ended = (steps: Publishing["steps"]) => steps.map((each) => ({ ...each, until: each.until ?? Date.now() }));

        async function send({ solution, base, draft }: Publishing): Promise<Publishing["result"]> {
            const environment = await within(timeLimitMs, loadEnvironment()).catch(() => null);
            // The ribbon must not end up in another environment than the one it was read from.
            if (!environment || environment.url !== get().environment?.url) return { kind: "otherEnvironment" };
            const earlier = sentFrom(base);
            const onStep = (step: PublishStep) => {
                if (step === "import") sent.set(base.table, { base, drafts: [...earlier, draft] });
                update(({ steps, wasSent }) => ({
                    steps: [...ended(steps), { step, since: Date.now(), until: null }],
                    wasSent: wasSent || step === "import",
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
            const { publishing } = get();
            if (publishing && !publishing.result) return;
            set({ publishing: { ...request, steps: [], result: null } });
            const result = await send(request);
            const isStored = (await isStoredAfter(request, result)) ?? request.isStored;
            if (isStored) {
                sent.delete(request.draft.table);
                ribbons.getState().settle(request.table, request.draft);
            }
            update(({ steps }) => ({ result, isStored, steps: ended(steps) }));
        }

        return {
            environment: undefined,
            publishing: null,
            loadEnvironment: () =>
                within(timeLimitMs, loadEnvironment()).then(
                    (environment) => set({ environment }),
                    () => set({ environment: null }),
                ),
            async publish() {
                const { solution, table, own, edits } = ribbons.getState();
                if (!solution || !table || own.status !== "ready" || !edits) return;
                await run({
                    solution,
                    table,
                    base: own.value,
                    draft: edits.draft,
                    steps: [],
                    result: null,
                    wasSent: sentFrom(own.value).length > 0,
                    isStored: false,
                });
            },
            async retry() {
                const { publishing } = get();
                if (publishing) await run(publishing);
            },
            dismiss: () => set(({ publishing }) => (publishing?.result ? { publishing: null } : {})),
        };
    });
}
