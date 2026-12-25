/** What the tool has brought into the environment, with the way out again. */
import { useEffect } from "react";
import type { AddedState } from "../../app/addedStore";
import type { Environment } from "../../core/ports";
import { OWN_SOLUTIONS } from "../../core/solutionPackage";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import { LoadState } from "./LoadState";

interface Props extends AddedState {
    environment: Environment;
    /** A publish needs one of them. */
    isPublishing: boolean;
}

export function AddedByTool({ added, load, removing, remove, environment, isPublishing }: Props) {
    const { added: m } = useMessages();
    useEffect(() => void load(environment), [load, environment]);
    const isBusy = isPublishing || removing?.state.status === "loading";
    const title = m.title(environment.name);
    return (
        <section className="added" aria-label={title} tabIndex={-1}>
            <h2>{title}</h2>
            {added.status !== "ready" && <LoadState of={added} onRetry={() => void load(environment)} />}
            {added.status === "ready" && !added.value.length && (
                <p className="hint" role="status">
                    {m.none}
                </p>
            )}
            {added.status === "ready" &&
                added.value.map((each) => {
                    const { name, hint } = m.kinds[each.what];
                    const state = removing?.id === each.id ? removing.state : null;
                    const take = () => void remove(each, environment);
                    return (
                        <div key={each.id}>
                            <div className="feature">
                                <span className="row-text wrap">
                                    <strong>{name}</strong>
                                    <span className="secondary">{hint}</span>
                                    {state?.status === "loading" && (
                                        <span className="secondary" role="status">
                                            {m.takesTime}
                                        </span>
                                    )}
                                </span>
                                <span className="technical">{OWN_SOLUTIONS[each.what]}</span>
                                <button
                                    type="button"
                                    className="button"
                                    aria-label={m.remove(name)}
                                    disabled={isBusy}
                                    onClick={(event) => {
                                        focusAround(event);
                                        take();
                                    }}
                                >
                                    {state?.status === "loading" ? m.removing : m.removeShort}
                                </button>
                            </div>
                            {state?.status === "failed" && <LoadState of={state} onRetry={isBusy ? null : take} />}
                        </div>
                    );
                })}
        </section>
    );
}
