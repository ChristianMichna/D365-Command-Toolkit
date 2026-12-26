/** "See it in the app" and the trial run: which app, and whether the environment gets the page that keeps the browser from showing the old command bar. */
import { createStore, type StoreApi } from "zustand/vanilla";
import type { App } from "../core/apps";
import { appUrl, installPage, loadAppAccess, trialUrl, type AppAccess, type Trial } from "../core/openApp";
import type { DataverseActions, DataverseClient, Environment, OpenPage } from "../core/ports";
import type { Table } from "../core/solutions";
import { checkConnection } from "./connection";
import { failureOf, type Loadable } from "./ribbonStore";
import { TIME_LIMIT_MS, within } from "./within";

type Failure = ReturnType<typeof failureOf>;

/** On the way to the app, with the questions the user has to answer first. */
interface Question {
    /** False as long as there may be nothing to ask. */
    isAsked: boolean;
    table: Table;
    environment: Environment;
    /** The button to try. Null when the user only wants to see the app. */
    trial: Trial | null;
    access: Loadable<AppAccess>;
    /** "ask": the environment does not have the page yet, and the user decides whether it gets it. "direct": it goes without, which a trial run cannot. */
    way: "ask" | "installing" | "page" | "direct";
    /** Whether the browser is being asked to open the app. */
    isOpening: boolean;
    /** Why the last step did not work. */
    failure: Failure | null;
}

export interface OpenAppState {
    question: Question | null;
    /** Opens the app at once when there is nothing to ask. */
    look: (table: Table, environment: Environment, trial?: Trial | null) => Promise<void>;
    install: () => Promise<void>;
    skipPage: () => Promise<void>;
    open: (app: App) => Promise<void>;
    close: () => void;
}

export interface OpenAppHost {
    client: DataverseClient;
    actions: DataverseActions;
    openPage: OpenPage;
    loadEnvironment: () => Promise<Environment | null>;
    timeLimitMs?: number;
}

/** The owner's rule: the tool brings nothing of its own into other environments. */
export const mayInstall = ({ stage }: Environment) => stage === "Dev";

export function createOpenAppStore(host: OpenAppHost): StoreApi<OpenAppState> {
    const { timeLimitMs = TIME_LIMIT_MS } = host;
    const client: DataverseClient = { getJson: (url) => within(timeLimitMs, host.client.getJson(url)) };

    return createStore<OpenAppState>((set, get) => {
        /** Only the last question counts. The user may have closed it meanwhile. */
        const change = (of: Question, by: Partial<Question>) => {
            const { question } = get();
            if (question?.table !== of.table) return false;
            set({ question: { ...question, ...by } });
            return true;
        };
        const onlyApp = ({ access }: Question) => (access.status === "ready" && access.value.apps.length === 1 ? access.value.apps[0] : undefined);
        const openOnly = async () => {
            const { question } = get();
            const app = question && onlyApp(question);
            if (app) await get().open(app);
        };

        return {
            question: null,
            async look(table, environment, trial = null) {
                const question: Question = {
                    isAsked: false,
                    isOpening: false,
                    table: { ...table },
                    environment,
                    trial,
                    access: { status: "loading" },
                    way: "ask",
                    failure: null,
                };
                set({ question });
                const loading = checkConnection(host, timeLimitMs, environment).then(() => loadAppAccess(client, table, trial?.onlyInApp ?? null));
                const access = await loading.then((value) => ({ status: "ready" as const, value }), failureOf);
                const hasPage = access.status === "ready" && access.value.hasPage;
                const way = hasPage ? "page" : mayInstall(environment) ? "ask" : "direct";
                const isAsked = !hasPage || access.value.apps.length !== 1;
                if (change(question, { access, way, isAsked }) && !isAsked) await openOnly();
            },
            async install() {
                const { question } = get();
                if (question?.way !== "ask") return;
                change(question, { way: "installing", failure: null });
                try {
                    // The user may have given the connection another stage.
                    const environment = await checkConnection(host, timeLimitMs, question.environment);
                    if (!mayInstall(environment)) {
                        change(question, { environment, way: "direct" });
                        return;
                    }
                    await installPage(host.actions);
                } catch (error) {
                    change(question, { way: "ask", failure: failureOf(error) });
                    return;
                }
                if (change(question, { way: "page" })) await openOnly();
            },
            async skipPage() {
                const { question } = get();
                if (question && change(question, { way: "direct", failure: null })) await openOnly();
            },
            async open(app) {
                const { question } = get();
                if (!question || question.isOpening) return;
                const { environment, table, way, trial } = question;
                if (trial && way !== "page") return;
                change(question, { isOpening: true, failure: null });
                try {
                    await host.openPage(trial ? trialUrl(environment.url, app, table, trial) : appUrl(environment.url, app, table, way === "page"));
                    if (get().question?.table === table) set({ question: null });
                } catch (error) {
                    change(question, { isAsked: true, isOpening: false, failure: failureOf(error) });
                }
            },
            close: () => set({ question: null }),
        };
    });
}
