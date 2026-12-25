/** Starts the trial run of a button: the real click in the real app, without saving anything. */
import { useEffect } from "react";
import { mayInstall, type OpenAppState } from "../../app/openAppStore";
import type { Trial } from "../../core/openApp";
import type { Environment } from "../../core/ports";
import type { Table } from "../../core/solutions";
import { useMessages } from "../i18n";
import { Icon } from "./Icon";
import { OpenApp } from "./OpenApp";

interface Props {
    table: Table;
    environment: Environment;
    /** The button as it is published. Null for one the app does not have yet. */
    trial: Trial | null;
    /** Whether the draft of the button is not what is published. */
    isChanged: boolean;
    openApp: OpenAppState;
}

export function TrialRun({ table, environment, trial, isChanged, openApp }: Props) {
    const { trial: m } = useMessages();
    const { question, close } = openApp;
    // Whatever is still open is about this button.
    useEffect(() => close, [close]);
    const isOnItsWay = question !== null && !question.isAsked;
    return (
        <section className="trial-run" aria-label={m.title}>
            <span className="label">{m.title}</span>
            {!mayInstall(environment) ? (
                <p className="hint">{m.onlyDev}</p>
            ) : !trial ? (
                <p className="hint">{m.publishFirst}</p>
            ) : (
                <>
                    <button type="button" className="button" disabled={isOnItsWay} onClick={() => void openApp.look(table, environment, trial)}>
                        <Icon name="open" />
                        {isOnItsWay ? m.starting : m.start}
                    </button>
                    <p className="hint">{m.hint}</p>
                    {isChanged && <p className="notice">{m.withoutDraft}</p>}
                    <OpenApp {...openApp} />
                </>
            )}
        </section>
    );
}
