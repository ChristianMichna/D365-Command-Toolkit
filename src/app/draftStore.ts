/** Keeps the drafts of the window on the user's computer while they work. */
import { createStore, type StoreApi } from "zustand/vanilla";
import { messageOf, ProblemError } from "../core/errors";
import type { Environment, LocalStore } from "../core/ports";
import { createDrafts, type Draft, type KeptDraft } from "../core/ribbon/drafts";
import { checkConnection } from "./connection";
import { within } from "./within";

/** Nobody types that slowly, and nobody closes the window that fast. */
const PAUSE_MS = 300;

/** It only asks PPTB on the same computer. Shorter than the limit for the ribbon the draft belongs to, so that the window can tell what is missing. */
const LIMIT_MS = 10_000;

export interface DraftState {
    /** By table: why the computer does not hold what the window has. It is written again with the next change. */
    failures: ReadonlyMap<string, string>;
    /** False when nobody knows where the window is connected. Then it keeps nothing. */
    canRetry: boolean;
    /** What there is to go on with. Rejects when it cannot be read; nothing may be changed then, because the next change would overwrite it. */
    load: (table: string) => Promise<KeptDraft | null>;
    /** The user goes on without the draft that cannot be read. */
    giveUp: (table: string) => void;
    /** Writes it a moment later. Of several in a row only the last one is written. */
    keep: (table: string, draft: Draft | null) => void;
    retry: () => void;
}

interface Host {
    localStore: LocalStore;
    loadEnvironment: () => Promise<Environment | null>;
    wait?: (milliseconds: number) => Promise<unknown>;
    timeLimitMs?: number;
}

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function createDraftStore({ localStore, loadEnvironment, wait = pause, timeLimitMs = LIMIT_MS }: Host): StoreApi<DraftState> {
    /** The one the window was opened for. */
    const opened = within(timeLimitMs, loadEnvironment()).catch(() => null);

    /** The drafts of that environment, unless PPTB is connected with another one by now: a draft of one must not get onto the ribbon of the other. */
    async function drafts() {
        const first = await opened;
        return first && createDrafts(localStore, (await checkConnection({ loadEnvironment }, timeLimitMs, first)).url);
    }

    /** What the window knows of each table, which may be newer than what the computer holds. */
    const latest = new Map<string, KeptDraft | null>();
    const unwritten = new Set<string>();
    let isWriting = false;

    return createStore<DraftState>((set) => {
        function note(table: string, failure: string | null) {
            set(({ failures }) => {
                const others = [...failures].filter(([name]) => name !== table);
                return { failures: new Map(failure === null ? others : [...others, [table, failure]]) };
            });
        }

        async function save(table: string) {
            const draft = latest.get(table) ?? null;
            try {
                const kept = await drafts();
                if (!kept) {
                    set({ canRetry: false });
                    throw new Error("It is not known which environment the tool is connected with.");
                }
                await within(timeLimitMs, kept.save(table, draft));
                note(table, null);
                if ((latest.get(table) ?? null) === draft) unwritten.delete(table);
            } catch (error) {
                note(table, messageOf(error));
            }
        }

        let changes = 0;
        async function write() {
            changes++;
            if (isWriting) return;
            isWriting = true;
            let written: number;
            do {
                await wait(PAUSE_MS);
                written = changes;
                for (const table of [...unwritten]) await save(table);
            } while (written !== changes);
            isWriting = false;
        }

        return {
            failures: new Map(),
            canRetry: true,
            async load(table) {
                try {
                    const store = await drafts();
                    const known = latest.get(table);
                    if (known !== undefined) return known;
                    const kept = store && (await within(timeLimitMs, store.load(table)));
                    if (!latest.has(table)) latest.set(table, kept);
                    return latest.get(table) ?? null;
                } catch (error) {
                    if (error instanceof ProblemError && error.problem === "otherEnvironment") throw error;
                    throw new ProblemError("draftUnread", messageOf(error));
                }
            },
            giveUp: (table) => void latest.set(table, null),
            keep(table, draft) {
                // Nothing was there and nothing is.
                if (!draft && !latest.get(table) && !unwritten.has(table)) return;
                latest.set(table, draft && { ...draft, savedAt: new Date().toISOString() });
                unwritten.add(table);
                void write();
            },
            retry: () => void write(),
        };
    });
}
