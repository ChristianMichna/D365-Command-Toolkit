/** Publishing as the window shows it: one at a time, step by step, with what was found afterwards. The user can go on working meanwhile. */
import { createStore, type StoreApi } from "zustand/vanilla";
import type { DataverseActions, DataverseClient, Environment, LocalStore } from "../core/ports";
import { createHistory } from "../core/ribbon/history";
import { loadOwnRibbon, type OwnRibbon } from "../core/ribbon/ownRibbon";
import { publishRibbon, type PublishResult, type PublishStep } from "../core/ribbon/publish";
import { changesBetween } from "../core/ribbon/ribbonChanges";
import type { Solution, Table } from "../core/solutions";
import type { RibbonState } from "./ribbonStore";

export interface Publishing {
    table: Table;
    solution: Solution;
    base: OwnRibbon;
    draft: OwnRibbon;
    /** The steps so far, with the times they began and ended. */
    steps: Array<{ step: PublishStep; since: number; until: number | null }>;
    /** Null while it is running. "otherEnvironment": the window now works on another one than it was opened for. */
    result: PublishResult | { kind: "otherEnvironment" } | null;
    /** Whether the environment holds the draft now, wherever else it is missing. */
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
}

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function createPublishStore(
    { client, actions, localStore, loadEnvironment, wait = pause }: PublishHost,
    ribbons: Pick<StoreApi<RibbonState>, "getState">,
): StoreApi<PublishState> {
    return createStore<PublishState>((set, get) => {
        const update = (change: (publishing: Publishing) => Partial<Publishing>) =>
            set(({ publishing }) => ({ publishing: publishing && { ...publishing, ...change(publishing) } }));
        const ended = (steps: Publishing["steps"]) => steps.map((each) => ({ ...each, until: each.until ?? Date.now() }));

        async function send({ solution, base, draft }: Publishing): Promise<Publishing["result"]> {
            const environment = await loadEnvironment().catch(() => null);
            // The ribbon must not end up in another environment than the one it was read from.
            if (!environment || environment.url !== get().environment?.url) return { kind: "otherEnvironment" };
            const onStep = (step: PublishStep) => update(({ steps }) => ({ steps: [...ended(steps), { step, since: Date.now(), until: null }] }));
            const history = createHistory(localStore, environment.url);
            return publishRibbon({ client, actions, history, wait, onStep }, { solutionId: solution.id, base, draft });
        }

        /** Also a publish that broke off may have brought the draft into the environment. */
        async function isStoredAfter({ draft }: Publishing, result: Publishing["result"]): Promise<boolean> {
            if (result?.kind === "written" && result.proof.environment) return !result.proof.environment.length;
            if (result?.kind !== "written" && result?.kind !== "failed") return false;
            const stored = await loadOwnRibbon(client, draft.table).catch(() => null);
            return stored !== null && !changesBetween(stored, draft).length;
        }

        async function run(request: Publishing) {
            const { publishing } = get();
            if (publishing && !publishing.result) return;
            set({ publishing: { ...request, steps: [], result: null, isStored: false } });
            const result = await send(request);
            const isStored = await isStoredAfter(request, result);
            if (isStored) ribbons.getState().settle(request.table, request.draft);
            update(({ steps }) => ({ result, isStored, steps: ended(steps) }));
        }

        return {
            environment: undefined,
            publishing: null,
            loadEnvironment: () =>
                loadEnvironment().then(
                    (environment) => set({ environment }),
                    () => set({ environment: null }),
                ),
            async publish() {
                const { solution, table, own, edits } = ribbons.getState();
                if (!solution || !table || own.status !== "ready" || !edits) return;
                await run({ solution, table, base: own.value, draft: edits.draft, steps: [], result: null, isStored: false });
            },
            async retry() {
                const { publishing } = get();
                if (publishing) await run(publishing);
            },
            dismiss: () => set(({ publishing }) => (publishing?.result ? { publishing: null } : {})),
        };
    });
}
