/** What has to be answered before the app opens: whether the environment gets the helper page, and which app it shall be. */
import { useEffect, useRef } from "react";
import type { OpenAppState } from "../../app/openAppStore";
import { useMessages } from "../i18n";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";

export const OpenApp = ({ question, ...actions }: OpenAppState) => (question?.isAsked ? <Asking question={question} {...actions} /> : null);

function Asking({ question, look, install, skipPage, open }: OpenAppState & { question: NonNullable<OpenAppState["question"]> }) {
    const { openApp: m, trial: t, load } = useMessages();
    const section = useRef<HTMLElement>(null);
    // The button that led here is out of use now.
    const { table, environment, trial, access, way, isOpening, failure } = question;
    const isInstalling = way === "installing";
    const isAboutPage = way === "ask" || isInstalling;
    useEffect(() => section.current?.focus(), [isAboutPage]);
    return (
        <section ref={section} tabIndex={-1} className="open-app" aria-label={trial ? t.title : m.open}>
            <LoadState of={access} onRetry={() => void look(table, environment, trial)} />
            {failure && (
                <p className="failure" role="alert">
                    {m.failed} <span>{failure.reason === "error" ? failure.message : load.problems[failure.reason]}</span>
                </p>
            )}
            {access.status === "ready" && !access.value.apps.length && <p>{trial?.onlyInApp ? t.notInItsApp(trial.onlyInApp) : m.noApp}</p>}
            {access.status === "ready" && access.value.apps.length > 0 && isAboutPage && (
                <>
                    <h2>{m.pageTitle(environment.name)}</h2>
                    <p>{trial ? t.page : m.page}</p>
                    <p className="hint">{m.pageHint}</p>
                    <div className="choices">
                        <button type="button" className="button primary" disabled={isInstalling} onClick={() => void install()}>
                            {isInstalling ? m.installing : m.install(environment.name)}
                        </button>
                        {!trial && (
                            <button type="button" className="button" disabled={isInstalling} onClick={() => void skipPage()}>
                                {m.skip}
                            </button>
                        )}
                    </div>
                </>
            )}
            {trial && way === "direct" && <p>{t.onlyDev}</p>}
            {access.status === "ready" && access.value.apps.length > 0 && !isAboutPage && !(trial && way === "direct") && (
                <>
                    <h2>{m.which}</h2>
                    {!access.value.isTableInApp && <p>{m.notInApp(table.displayName)}</p>}
                    {way === "direct" && <p className="hint">{m.oldBar}</p>}
                    <div className="choices">
                        {access.value.apps.map((app) => (
                            <button key={app.id} type="button" className="button" disabled={isOpening} onClick={() => void open(app)}>
                                <Icon name="open" />
                                {app.name}
                            </button>
                        ))}
                    </div>
                </>
            )}
        </section>
    );
}
