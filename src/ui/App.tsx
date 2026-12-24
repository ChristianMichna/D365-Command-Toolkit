import { useEffect, useMemo, useState } from "react";
import { useStore } from "zustand";
import { createRibbonStore } from "../app/ribbonStore";
import type { DataverseClient, Environment } from "../core/ports";
import { IconSourcesContext, useAppFont } from "./components/ButtonIcon";
import { Icon } from "./components/Icon";
import { StartScreen } from "./components/StartScreen";
import { Workspace } from "./components/Workspace";
import { messagesFor, MessagesContext, type Locale } from "./i18n";

interface Props {
    client: DataverseClient;
    /** Only for the header and the icons, so the window neither waits for it nor fails with it. */
    loadEnvironment: () => Promise<Environment | null>;
    locale: Locale;
}

export function App({ client, loadEnvironment, locale }: Props) {
    const [store] = useState(() => createRibbonStore({ client }));
    const state = useStore(store);
    const [choosing, setChoosing] = useState(true);
    const m = messagesFor(locale);
    const { table, solution, location } = state;

    const [environment, setEnvironment] = useState<Environment | null>();

    const environmentUrl = environment && environment.url;
    const font = useAppFont(environmentUrl);
    const icons = useMemo(() => ({ environmentUrl, pictures: state.pictures, font }), [environmentUrl, state.pictures, font]);

    useEffect(() => void store.getState().loadSolutions(), [store]);
    useEffect(() => void loadEnvironment().then(setEnvironment, () => setEnvironment(null)), [loadEnvironment]);

    return (
        <MessagesContext value={m}>
            <div className="app">
                <header>
                    <div className="tile brand">
                        <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
                            <rect className="brand-body" x="1" y="8" width="24" height="10" rx="5" />
                            <rect className="brand-button" x="3" y="10" width="8" height="6" rx="3" />
                            <circle className="brand-red" cx="15.5" cy="13" r="1.800" />
                            <circle className="brand-violet" cx="20.5" cy="13" r="1.800" />
                        </svg>
                        Command Toolkit
                    </div>
                    {table && !choosing && (
                        <button type="button" className="tile" title={m.header.changeTable} onClick={() => setChoosing(true)}>
                            {table.displayName}
                            <span className="secondary">{solution?.displayName}</span>
                            <Icon name="down" size={14} />
                        </button>
                    )}
                    <span className="space" />
                    {environment && (
                        <div className="tile">
                            <span className="pill stage">{environment.stage}</span>
                            {environment.name}
                        </div>
                    )}
                </header>
                {table && !choosing ? (
                    <IconSourcesContext value={icons}>
                        <Workspace key={`${table.name}|${location}`} state={state} table={table} />
                    </IconSourcesContext>
                ) : (
                    <StartScreen
                        state={state}
                        onOpen={(next, place) => {
                            setChoosing(false);
                            void state.openTable(next, place);
                        }}
                    />
                )}
            </div>
        </MessagesContext>
    );
}
