/** The plans an AI has left for the user. The window finds them on the user's computer, shows what they would lead to and takes them into the draft. */
import { createStore, type StoreApi } from "zustand/vanilla";
import { findTarget } from "../core/agent/agentTool";
import { carryOut, choose, preparePlan, type ReadyPlan } from "../core/agent/checkPlan";
import { createProposals, type Outcome, type Proposal } from "../core/agent/proposals";
import { ProblemError } from "../core/errors";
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
    discard: () => void;
    /** The user looks at something else. What is not in the draft by then stays out of it. */
    close: () => void;
}

interface Host {
    client: DataverseClient;
    localStore: LocalStore;
    loadEnvironment: () => Promise<Environment | null>;
    timeLimitMs?: number;
}

export function createProposalStore(host: Host, drafts: Pick<DraftState, "load">, ribbons: Pick<StoreApi<RibbonState>, "getState">): StoreApi<ProposalState> {
    const { client, timeLimitMs = TIME_LIMIT_MS } = host;
    const localStore: LocalStore = {
        get: (key) => within(timeLimitMs, host.localStore.get(key)),
        set: (key, value) => within(timeLimitMs, host.localStore.set(key, value)),
    };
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

        function settle(proposal: Proposal, outcome: Outcome) {
            decided.add(keyOf(proposal));
            set(({ waiting }) => ({ waiting: waiting.filter((each) => keyOf(each) !== keyOf(proposal)), review: null }));
            void proposals()
                .then((kept) => kept?.settle(proposal, outcome))
                .catch(() => undefined);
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
                // Trying again after a failure keeps what the user has picked.
                const last = get().review;
                const unwanted: Review["unwanted"] = last?.proposal === proposal ? last.unwanted : new Set();
                const review: Review = { proposal, plan: { status: "loading" }, unwanted, isTaking: false };
                set({ review });
                try {
                    const { solution, plan } = await within(timeLimitMs, prepare(proposal));
                    if (get().review !== review) return;
                    // All of it worked when it was proposed. The user decides on the whole proposal or not at all.
                    const { problems } = carryOut(plan);
                    if (problems.length) throw new ProblemError("failingPlan", problems.map(({ problem }) => problem).join(" "));
                    // The user goes on with this table, whether they take anything or not.
                    const ribbon = ribbons.getState();
                    const isThere = ribbon.solution?.id === solution.id;
                    const isOpen = isThere && ribbon.table?.name === plan.table.name && ribbon.own.status === "ready";
                    if (!isThere) void ribbon.selectSolution(solution);
                    if (!isOpen) void ribbon.openTable(plan.table, proposal.location);
                    else if (ribbon.location !== proposal.location) void ribbon.selectLocation(proposal.location);
                    set({ review: { ...review, plan: { status: "ready", value: plan } } });
                } catch (error) {
                    if (get().review === review) set({ review: { ...review, plan: failureOf(error) } });
                }
            },
            toggle(place) {
                const { review } = get();
                if (review?.plan.status !== "ready" || review.isTaking) return;
                const unwanted = new Set(review.unwanted);
                if (!unwanted.delete(place)) unwanted.add(place);
                set({ review: { ...review, unwanted } });
            },
            async accept() {
                const { review } = get();
                if (review?.plan.status !== "ready" || review.isTaking) return false;
                const { proposal, unwanted } = review;
                const plan = review.plan.value;
                // Leaving the page, or looking at the proposal again, puts another one in its place. Then this no longer counts.
                const taking = { ...review, isTaking: true };
                set({ review: taking });
                try {
                    // Fails when the environment or the draft has changed while the user was reading.
                    await within(timeLimitMs, prepare(proposal));
                    if (get().review !== taking) return false;
                    // Exactly what the user has seen, not what the plan would lead to by now.
                    const { result, taken } = choose(plan, unwanted);
                    if (!ribbons.getState().takePlan(plan.base, result.ribbon)) throw new ProblemError("outdatedPlan", "The table has changed meanwhile.");
                    settle(proposal, { status: "accepted", accepted: taken });
                    return true;
                } catch (error) {
                    if (get().review === taking) set({ review: { ...review, plan: failureOf(error) } });
                    return false;
                }
            },
            discard() {
                const { review } = get();
                if (review) settle(review.proposal, { status: "discarded" });
            },
            close: () => set({ review: null }),
        };
    });
}
