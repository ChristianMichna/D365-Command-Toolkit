import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "zustand";
import { createDraftStore } from "../app/draftStore";
import { createOpenAppStore, type OpenAppHost } from "../app/openAppStore";
import { createRecordStore } from "../app/recordStore";
import { createRightsStore } from "../app/rightsStore";
import { createPublishStore, isRunning, sentFrom, type PublishHost } from "../app/publishStore";
import { createProposalStore } from "../app/proposalStore";
import { createRibbonStore, draftOf } from "../app/ribbonStore";
import { createAddedStore } from "../app/addedStore";
import { createLayoutStore } from "../app/layoutStore";
import { createSettingsStore } from "../app/settingsStore";
import { createTableStore } from "../app/tableStore";
import { createUploadStore, type UploadHost } from "../app/uploadStore";
import { isSending } from "../core/ribbon/publish";
import type { DataverseRemover, DataverseRows, DataverseWriter, SaveFile } from "../core/ports";
import { groupChanges } from "../core/ribbon/changeGroups";
import { changesBetween } from "../core/ribbon/ribbonChanges";
import { ribbonText } from "../core/ribbon/ribbonDiff";
import { IconSourcesContext, useAppFont } from "./components/ButtonIcon";
import { ChangesView } from "./components/ChangesView";
import { HistoryView } from "./components/HistoryView";
import { Icon } from "./components/Icon";
import { ProposalView } from "./components/ProposalView";
import { PublishView } from "./components/PublishView";
import { AddedByTool } from "./components/AddedByTool";
import { SettingsView } from "./components/SettingsView";
import { StartScreen } from "./components/StartScreen";
import { Workspace } from "./components/Workspace";
import { withColumnNames } from "./columnNames";
import { FeaturesContext } from "./features";
import { messagesFor, MessagesContext, type Locale } from "./i18n";
import { LayoutContext, useSizes } from "./layout";
import { tableText } from "./ribbonText";

export interface WindowHost extends PublishHost, OpenAppHost, UploadHost {
    actions: DataverseWriter & DataverseRows & DataverseRemover;
    saveFile: SaveFile;
}

/** How soon a proposal of an AI shows. Looking for one only asks PPTB on the same computer. */
const LOOK_EVERY_MS = 2_000;

interface Props {
    host: WindowHost;
    locale: Locale;
}

export function App({ host, locale }: Props) {
    const [draftStore] = useState(() => createDraftStore(host));
    const [store] = useState(() => createRibbonStore({ client: host.client, drafts: draftStore.getState() }));
    const [publishStore] = useState(() => createPublishStore(host, store));
    const [proposalStore] = useState(() => createProposalStore(host, draftStore.getState(), store));
    const [uploadStore] = useState(() => createUploadStore(host, store));
    const [recordStore] = useState(() => createRecordStore(host));
    const [rightsStore] = useState(() => createRightsStore(host));
    const [tableStore] = useState(() => createTableStore(host, store));
    const [openAppStore] = useState(() => createOpenAppStore(host));
    const [trialStore] = useState(() => createOpenAppStore(host));
    const [addedStore] = useState(() =>
        createAddedStore(host, publishStore, () => {
            openAppStore.getState().close();
            trialStore.getState().close();
        }),
    );
    const [settingsStore] = useState(() => createSettingsStore(host.localStore));
    const [layoutStore] = useState(() => createLayoutStore(host.localStore));
    const root = useRef<HTMLDivElement>(null);
    useSizes(layoutStore, root);
    const state = useStore(store);
    const settings = useStore(settingsStore);
    const added = useStore(addedStore);
    const drafts = useStore(draftStore);
    const openApp = useStore(openAppStore);
    const trial = useStore(trialStore);
    const proposals = useStore(proposalStore);
    const uploads = useStore(uploadStore);
    const records = useStore(recordStore);
    const rights = useStore(rightsStore);
    const tables = useStore(tableStore);
    const { environment, publishing, inDoubt, history, ...publisher } = useStore(publishStore);
    const [page, setPage] = useState<"start" | "ribbon" | "publish" | "history" | "proposal">("start");
    /** They lie over the page, so that the user comes back to what was open. */
    const [isInSettings, setIsInSettings] = useState(false);
    const settingsButton = useRef<HTMLButtonElement>(null);
    const m = useMemo(() => withColumnNames(messagesFor(locale), state.columns.status === "ready" ? state.columns.value : []), [locale, state.columns]);
    const { table, solution, location, own } = state;

    const environmentUrl = environment && environment.url;
    const font = useAppFont(environmentUrl);
    const icons = useMemo(() => ({ environmentUrl, pictures: state.pictures, font }), [environmentUrl, state.pictures, font]);

    const base = own.status === "ready" ? own.value : null;
    const draft = draftOf(state);
    const changes = useMemo(() => (base && draft ? groupChanges(base, draft).length : 0), [base, draft]);
    // A publish that broke off may have brought something along that the user has taken back since.
    const isInDoubt = useMemo(() => base !== null && sentFrom({ inDoubt }, base).length > 0, [base, inDoubt]);
    const isPublishing = isRunning({ publishing });

    useEffect(() => void store.getState().loadSolutions(), [store]);
    useEffect(() => void settingsStore.getState().load(), [settingsStore]);
    useEffect(() => void layoutStore.getState().load(), [layoutStore]);
    // Only for the header, the icons and publishing, so the window neither waits for it nor fails with it.
    useEffect(() => void publishStore.getState().loadEnvironment(), [publishStore]);

    useEffect(() => {
        const { refresh } = proposalStore.getState();
        let timer: ReturnType<typeof setTimeout> | undefined;
        let isOver = false;
        const look = async () => {
            await refresh();
            if (!isOver) timer = setTimeout(() => void look(), LOOK_EVERY_MS);
        };
        void look();
        return () => {
            isOver = true;
            clearTimeout(timer);
        };
    }, [proposalStore]);

    useEffect(() => {
        if (page === "proposal") return () => proposalStore.getState().close();
    }, [page, proposalStore]);

    // Every publish adds to the history.
    const isSent = publishing !== null && publishing.table.name === table?.name && publishing.steps.some(({ step }) => isSending(step));
    const result = publishing?.result;
    useEffect(() => {
        if (page === "history" && table) void publishStore.getState().loadHistory(table);
    }, [page, table, isSent, result, publishStore]);
    useEffect(() => {
        if (page === "history") return () => publishStore.getState().closeHistory();
    }, [page, publishStore]);

    const publish = () => {
        // The new result tells whether the solution still lacks the table. What went wrong the last time says nothing about it.
        const { adding, dismiss } = tables;
        if (adding?.table.name === table?.name && adding?.solution === solution?.id) dismiss();
        void publisher.publish();
    };
    const openedFor = async () => {
        if (!environment) await publisher.loadEnvironment();
        return publishStore.getState().environment;
    };

    const show = (next: typeof page) => {
        setIsInSettings(false);
        setPage(next);
    };
    const work = () => {
        publisher.dismiss();
        setPage(table ? "ribbon" : "start");
    };

    const [newest] = proposals.waiting;
    const leaveProposal = () => setPage(store.getState().table ? "ribbon" : "start");

    const content = () => {
        if (page === "proposal" && proposals.review)
            return (
                <ProposalView
                    key={proposals.review.proposal.proposedAt}
                    state={state}
                    review={proposals.review}
                    proposals={proposals}
                    onLeave={leaveProposal}
                />
            );
        if (page === "publish" && publishing)
            return (
                <PublishView
                    publishing={publishing}
                    openApp={openApp}
                    onLook={environment ? () => void openApp.look(publishing.table, environment) : null}
                    environment={environment?.name ?? ""}
                    onRetry={() => void publisher.retry()}
                    adding={tables.adding}
                    onAddTable={() =>
                        void tables.addTable(publishing.solution, publishing.table, openedFor).then((isThere) => {
                            // The user may have gone back to the draft or have published something else meanwhile.
                            if (isThere && publishStore.getState().publishing === publishing) void publisher.retry();
                        })
                    }
                    onGoOn={work}
                    onGoBack={
                        table?.name === publishing.table.name && changesBetween(publishing.base, publishing.draft).length
                            ? () => {
                                  state.replaceDraft(publishing.base);
                                  publisher.dismiss();
                              }
                            : null
                    }
                    onStartFrom={(own) => {
                        if (publishing.result?.kind !== "conflict") return false;
                        const isDone = state.startFrom(publishing.table, publishing.result, own);
                        if (isDone) work();
                        return isDone;
                    }}
                />
            );
        if (page === "publish" && base && draft)
            return (
                <ChangesView
                    state={state}
                    before={base}
                    draft={draft}
                    environment={environment}
                    isInDoubt={isInDoubt}
                    onConnect={() => void publisher.loadEnvironment()}
                    onPublish={environment ? publish : null}
                    onBack={work}
                />
            );
        if (page === "history" && table && base)
            return (
                <HistoryView
                    key={table.name}
                    state={state}
                    table={table}
                    current={base}
                    draft={draft ?? base}
                    history={history?.table === table.name ? history.states : { status: "loading" }}
                    isPublishing={isPublishing && isSent}
                    onLoad={() => void publisher.loadHistory(table)}
                    onExport={(number, ribbon) => host.saveFile(`${table.name}-${number}.xml`, ribbonText(ribbon))}
                    onOpenAsDraft={(ribbon) => {
                        state.replaceDraft(ribbon);
                        setPage("ribbon");
                    }}
                    onGoBack={
                        publishing
                            ? null
                            : (ribbon) => {
                                  state.replaceDraft(ribbon);
                                  setPage("publish");
                              }
                    }
                    onRepeat={
                        publishing
                            ? null
                            : () => {
                                  setPage("publish");
                                  void publisher.repeat();
                              }
                    }
                />
            );
        if (table && page !== "start")
            return (
                <Workspace
                    key={`${table.name}|${location}`}
                    state={state}
                    table={table}
                    drafts={drafts}
                    uploads={uploads}
                    records={records}
                    rights={rights}
                    openApp={trial}
                    environment={environment}
                    canAddModern={host.actions.transact !== null}
                />
            );
        return (
            <StartScreen
                state={state}
                tables={tables}
                onAddTable={(to, added) => tables.addTable(to, added, openedFor)}
                onOpen={(next, place) => {
                    setPage("ribbon");
                    void state.openTable(next, place);
                }}
            />
        );
    };

    return (
        <MessagesContext value={m}>
            <div className="app" ref={root}>
                <header>
                    <div className="tile brand">
                        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
                            <rect className="brand-body" x="1" y="8" width="24" height="10" rx="5" />
                            <rect className="brand-button" x="3" y="10" width="8" height="6" rx="3" />
                            <circle className="brand-red" cx="15.5" cy="13" r="1.800" />
                            <circle className="brand-violet" cx="20.5" cy="13" r="1.800" />
                        </svg>
                        <span className="name">Command Toolkit</span>
                    </div>
                    {table && page !== "start" && (
                        <button
                            type="button"
                            className="tile"
                            title={`${tableText(table, m)}, ${solution?.displayName}: ${m.header.changeTable}`}
                            onClick={() => show("start")}
                        >
                            <span className="name">
                                {tableText(table, m)} <span className="secondary">{solution?.displayName}</span>
                            </span>
                            <Icon name="down" size={14} />
                        </button>
                    )}
                    <span className="space" />
                    {newest && page !== "proposal" && (
                        <button
                            type="button"
                            className="tile proposal"
                            onClick={() => {
                                show("proposal");
                                void proposals.look(newest);
                            }}
                        >
                            <Icon name="bot" size={18} />
                            {m.proposal.title}
                        </button>
                    )}
                    {environment && base && (page === "ribbon" || page === "history") && (
                        <button
                            type="button"
                            className="tile"
                            aria-pressed={page === "history" && !isInSettings}
                            onClick={() => show(page === "history" && !isInSettings ? "ribbon" : "history")}
                        >
                            {m.history.open}
                        </button>
                    )}
                    <button
                        ref={settingsButton}
                        type="button"
                        className="tile"
                        title={m.settings.open}
                        aria-label={m.settings.open}
                        aria-pressed={isInSettings}
                        onClick={() => setIsInSettings(!isInSettings)}
                    >
                        <Icon name="gear" size={18} />
                        <span className="spare">{m.settings.open}</span>
                    </button>
                    {environment && (
                        <div className="tile environment" title={environment.name}>
                            <span className="pill stage">{environment.stage}</span>
                            <span className="name">{environment.name}</span>
                        </div>
                    )}
                    {publishing && page !== "publish" && (
                        <button type="button" className="tile" onClick={() => show("publish")}>
                            {isPublishing ? m.publish.running : m.publish.seeResult}
                        </button>
                    )}
                    {table && (page === "ribbon" || page === "history") && !publishing && (
                        <button type="button" className="tile primary" disabled={!changes && !isInDoubt} onClick={() => show("publish")}>
                            {m.publish.open} {changes > 0 && <span className="counter">{changes}</span>}
                        </button>
                    )}
                </header>
                {isInSettings && (
                    <SettingsView
                        settings={settings}
                        onDone={() => {
                            setIsInSettings(false);
                            settingsButton.current?.focus();
                        }}
                    >
                        {environment && <AddedByTool {...added} environment={environment} isPublishing={isPublishing} />}
                    </SettingsView>
                )}
                <div className="page" hidden={isInSettings}>
                    <IconSourcesContext value={icons}>
                        <FeaturesContext value={settings}>
                            <LayoutContext value={layoutStore}>{content()}</LayoutContext>
                        </FeaturesContext>
                    </IconSourcesContext>
                </div>
            </div>
        </MessagesContext>
    );
}
