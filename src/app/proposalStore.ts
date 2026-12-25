/** The plans an AI has left for the user. The window finds them on the user's computer, shows what they would lead to and takes them into the draft. */
import { createStore, type StoreApi } from "zustand/vanilla";
import { findTarget } from "../core/agent/agentTool";
import { carryOutWhatWorks, preparePlan, type ReadyPlan } from "../core/agent/checkPlan";
import { createProposals, type Outcome, type Proposal } from "../core/agent/proposals";
import type { DataverseClient, Environment, LocalStore } from "../core/ports";
import { connectionOf } from "./connection";
import type { DraftState } from "./draftStore";
import { failureOf, type Loadable, type RibbonState } from "./ribbonStore";
import { TIME_LIMIT_MS, within } from "./within";

export interface Review {
    proposal: Proposal;
    /** Failed when it is outdated, too. */
    plan: Loadable<ReadyPlan>;
    /** The places of the changes the user does not want. */
    unwanted: ReadonlySet<number>;
    isTaking: boolean;
}

export interface ProposalState {
    /** Those the user has not decided on. The newest comes first. */
    waiting: Proposal[];
    /** Looks for new ones. */
    refresh: () => Promise<void>;
    /** The one the user looks at. */
    review: Review | null;
    look: (proposal: Proposal) => Promise<void>;
    toggle: (change: number) => void;
    /** @returns Whether the draft has the wanted changes now. */
    accept: () => Promise<boolean>;
    discard: () => Promise<void>;
}

interface Host {
    client: DataverseClient;
    localStore: LocalStore;
    loadEnvironment: () => Promise<Environment | null>;
    timeLimitMs?: number;
}

const wantedOf = ({ proposal, unwanted }: Review) => [...proposal.changes.keys()].filter((change) => !unwanted.has(change));

export function createProposalStore(host: Host, drafts: Pick<DraftState, "load">, ribbons: Pick<StoreApi<RibbonState>, "getState">): StoreApi<ProposalState> {
    const { client, localStore, timeLimitMs = TIME_LIMIT_MS } = host;
    const connection = connectionOf(host, timeLimitMs);
    async function proposals() {
        const environment = await connection();
        return environment && createProposals(localStore, environment.url);
    }

    async function prepare({ solution: solutionName, table: tableName, location, version, changes }: Proposal) {
        const { solution, table } = await findTarget(client, solutionName, tableName);
        const plan = await preparePlan({ client, loadDraft: drafts.load }, { solution, table, location, version, changes });
        return { solution, plan };
    }

    return createStore<ProposalState>((set, get) => {
        /** What the user has decided counts at once, also when the computer cannot keep it. Then the AI does not learn about it. */
        const decided = new Set<string>();
        const keyOf = ({ table, proposedAt }: Proposal) => `${table}|${proposedAt}`;

        async function settle(proposal: Proposal, outcome: Outcome) {
            decided.add(keyOf(proposal));
            set(({ waiting }) => ({ waiting: waiting.filter((each) => each.proposedAt !== proposal.proposedAt), review: null }));
            await proposals()
                .then((kept) => kept?.settle(proposal, outcome))
                .catch(() => undefined);
        }

        /** The last answer counts only while the user still looks at the same proposal. */
        function change(proposal: Proposal, next: Partial<Review>) {
            set(({ review }) => (review?.proposal === proposal ? { review: { ...review, ...next } } : {}));
        }

        return {
            waiting: [],
            async refresh() {
                // Without an answer the next look will tell.
                const all = await proposals()
                    .then((kept) => kept?.all())
                    .catch(() => undefined);
                if (!all) return;
                const waiting = all.filter((each) => !each.outcome && !decided.has(keyOf(each)));
                // The window draws itself anew for every change, and most of the time there is none.
                if (waiting.map(keyOf).join() !== get().waiting.map(keyOf).join()) set({ waiting });
            },
            review: null,
            async look(proposal) {
                set({ review: { proposal, plan: { status: "loading" }, unwanted: new Set(), isTaking: false } });
                try {
                    const { solution, plan } = await within(timeLimitMs, prepare(proposal));
                    if (get().review?.proposal !== proposal) return;
                    // The user goes on with this table, whether they take anything or not.
                    const ribbon = ribbons.getState();
                    const isOpen = ribbon.table?.name === plan.table.name && ribbon.own.status === "ready";
                    if (!isOpen && ribbon.solution?.id !== solution.id) void ribbon.selectSolution(solution);
                    if (!isOpen) void ribbon.openTable(plan.table, proposal.location);
                    else if (ribbon.location !== proposal.location) void ribbon.selectLocation(proposal.location);
                    change(proposal, { plan: { status: "ready", value: plan } });
                } catch (error) {
                    change(proposal, { plan: failureOf(error) });
                }
            },
            toggle(place) {
                const { review } = get();
                if (!review) return;
                const unwanted = new Set(review.unwanted);
                if (!unwanted.delete(place)) unwanted.add(place);
                set({ review: { ...review, unwanted } });
            },
            async accept() {
                const { review } = get();
                if (!review || review.isTaking) return false;
                const { proposal } = review;
                change(proposal, { isTaking: true });
                try {
                    // The environment and the draft may have changed while the user was reading.
                    const { plan } = await within(timeLimitMs, prepare(proposal));
                    const wanted = wantedOf(review);
                    const { ribbon, blocked } = carryOutWhatWorks(plan, wanted);
                    if (get().review?.proposal !== proposal) return false;
                    if (!ribbons.getState().takePlan(plan.base, ribbon)) throw new Error("The table is not open.");
                    await settle(proposal, { status: "accepted", accepted: wanted.filter((place) => !blocked.includes(place)) });
                    return true;
                } catch (error) {
                    change(proposal, { plan: failureOf(error), isTaking: false });
                    return false;
                }
            },
            async discard() {
                const { review } = get();
                if (review) await settle(review.proposal, { status: "discarded" });
            },
        };
    });
}
