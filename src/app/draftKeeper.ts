/** Keeps the drafts of the window on the user's computer while they work. */
import type { Environment, LocalStore } from "../core/ports";
import { createDrafts, type Draft, type KeptDraft } from "../core/ribbon/drafts";

/** Nobody types that slowly, and nobody closes the window that fast. */
const PAUSE_MS = 300;

export interface DraftKeeper {
    load: (table: string) => Promise<KeptDraft | null>;
    /** Resolves when it is written, and rejects when that fails. Of several in a row only the last one is. */
    keep: (table: string, draft: Draft | null) => Promise<void>;
}

interface Host {
    localStore: LocalStore;
    loadEnvironment: () => Promise<Environment | null>;
    wait?: (milliseconds: number) => Promise<unknown>;
}

const pause = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function createDraftKeeper({ localStore, loadEnvironment, wait = pause }: Host): DraftKeeper {
    let opened: Promise<ReturnType<typeof createDrafts>> | null = null;
    /** The drafts of the environment the window was opened for, whatever PPTB is connected with later. */
    function drafts() {
        opened ??= loadEnvironment().then((environment) => {
            if (!environment) throw new Error("It is not known which environment the tool is connected with.");
            return createDrafts(localStore, environment.url);
        });
        // The next one tries again.
        opened.catch(() => (opened = null));
        return opened;
    }

    const waiting = new Map<string, Draft | null>();
    let writing: Promise<void> | null = null;
    async function write() {
        await wait(PAUSE_MS);
        writing = null;
        const all = [...waiting];
        waiting.clear();
        const { save } = await drafts();
        await Promise.all(all.map(([table, draft]) => save(table, draft)));
    }

    return {
        load: async (table) => (await drafts()).load(table),
        keep(table, draft) {
            waiting.set(table, draft);
            return (writing ??= write());
        },
    };
}
