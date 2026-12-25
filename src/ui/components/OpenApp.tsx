/** What has to be answered before the app opens: whether the environment gets the helper page, and which app it shall be. */
import type { OpenAppState } from "../../app/openAppStore";
import { useMessages } from "../i18n";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";

export function OpenApp({ question, look, install, skipPage, open }: OpenAppState) {
    const m = useMessages().openApp;
    if (!question?.isAsked) return null;
    const { table, environment, access, way, failure } = question;
    const isInstalling = way === "installing";
    return (
        <section className="open-app" aria-label={m.open}>
            <LoadState of={access} onRetry={() => void look(table, environment)} />
            {failure !== null && (
                <p className="failure" role="alert">
                    {m.failed} <span>{failure}</span>
                </p>
            )}
            {access.status === "ready" && !access.value.apps.length && <p>{m.noApp}</p>}
            {access.status === "ready" && access.value.apps.length > 0 && (way === "ask" || isInstalling) && (
                <>
                    <h2>{m.pageTitle(environment.name)}</h2>
                    <p>{m.page}</p>
                    <p className="hint">{m.pageHint}</p>
                    <div className="choices">
                        <button type="button" className="button primary" disabled={isInstalling} onClick={() => void install()}>
                            {isInstalling ? m.installing : m.install(environment.name)}
                        </button>
                        <button type="button" className="button" disabled={isInstalling} onClick={() => void skipPage()}>
                            {m.skip}
                        </button>
                    </div>
                </>
            )}
            {access.status === "ready" && access.value.apps.length > 0 && (way === "page" || way === "direct") && (
                <>
                    <h2>{m.which}</h2>
                    {!access.value.isTableInApp && <p>{m.notInApp(table.displayName)}</p>}
                    {way === "direct" && <p className="hint">{m.oldBar}</p>}
                    <div className="choices">
                        {access.value.apps.map((app) => (
                            <button key={app.id} type="button" className="button" onClick={() => void open(app)}>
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
