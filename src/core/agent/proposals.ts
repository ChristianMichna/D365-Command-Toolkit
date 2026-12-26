/** Plans an AI has left for the user to decide on. They are kept on the user's computer, where the window finds them and the AI reads what became of them. */
import type { LocalStore } from "../ports";
import { EVERY_LOCATION, type BarLocation } from "../ribbon/location";
import { isObject } from "./planLanguage";

/** `accepted` holds the places of the changes the user has taken into the draft, counted from 0. */
export type Outcome = { status: "accepted"; accepted: number[] } | { status: "discarded" };

export interface Proposal {
    solution: string;
    table: string;
    location: BarLocation;
    /** The state of the ribbon it builds on. */
    version: string;
    /** What it is for, in the words of the AI. */
    summary: string;
    changes: unknown[];
    /** ISO 8601. */
    proposedAt: string;
    /** Null until the user has decided. */
    outcome: Outcome | null;
}

/** One that somebody has damaged is left out. The AI can make it again. */
const isProposal = (value: unknown): value is Proposal =>
    isObject(value) &&
    [value.solution, value.table, value.version, value.summary, value.proposedAt].every((each) => typeof each === "string") &&
    EVERY_LOCATION.some((each) => each === value.location) &&
    Array.isArray(value.changes);

/** @param environment The address of the environment. Each one has its own proposals. */
export function createProposals(store: LocalStore, environment: string) {
    const key = `proposals|${environment}`;
    async function all(): Promise<Proposal[]> {
        const kept = await store.get(key);
        return Array.isArray(kept) ? kept.filter(isProposal) : [];
    }
    return {
        /** The newest comes first. */
        all,
        /** A table has one at a time, so a new one takes the place of the last. */
        async add(proposal: Proposal): Promise<void> {
            await store.set(key, [proposal, ...(await all()).filter(({ table }) => table !== proposal.table)]);
        },
        /** Does nothing when the AI has made another one for the table meanwhile. */
        async settle({ table, proposedAt }: Proposal, outcome: Outcome): Promise<void> {
            const isIt = (each: Proposal) => each.table === table && each.proposedAt === proposedAt;
            await store.set(
                key,
                (await all()).map((each) => (isIt(each) ? { ...each, outcome } : each)),
            );
        },
    };
}
