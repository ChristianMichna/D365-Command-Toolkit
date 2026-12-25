/** A running publish step by step, and afterwards what was found where. Nothing here says "done" unless it was looked up. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Publishing } from "../../app/publishStore";
import { groupChanges } from "../../core/ribbon/changeGroups";
import { ownButtons } from "../../core/ribbon/ownButtons";
import { verdictOf, type PublishProof } from "../../core/ribbon/publish";
import { carryOver, type PartName } from "../../core/ribbon/ribbonChanges";
import { groupText, partText } from "../changeText";
import { useMessages } from "../i18n";
import { problemText } from "../ribbonText";
import { Icon } from "./Icon";
import { RibbonDiff } from "./RibbonDiff";

interface Props {
    publishing: Publishing;
    environment: string;
    onRetry: () => void;
    /** Leaves this view. The publish goes on. */
    onGoOn: () => void;
    /** Shows the state from before as the next draft. Null when its table is no longer open. */
    onGoBack: (() => void) | null;
    /** For a conflict: goes on from the state of the others. False when the own changes do not fit on top of it. */
    onStartFrom: (changes: "keep" | "drop") => boolean;
}

/** The time, again and again while something is running. */
function useNow(isRunning: boolean): number {
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        if (!isRunning) return;
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, [isRunning]);
    return now;
}

type Verdict = "proven" | "notVisible" | "missing" | "notInEnvironment" | "notRead";

function outcomeOf(proof: PublishProof): Verdict {
    const verdict = verdictOf(proof);
    if (verdict !== "missing") return verdict;
    if (proof.environment?.length) return "notInEnvironment";
    return proof.environment && proof.app ? "missing" : "notRead";
}

function Place({ name, isGood, children }: { name: string; isGood: boolean; children: ReactNode }) {
    return (
        <section className={`proof ${isGood ? "good" : "doubtful"}`} aria-label={name}>
            <h2>
                <Icon name={isGood ? "check" : "warning"} />
                {name}
            </h2>
            {children}
        </section>
    );
}

function Proof({ proof, publishing: { table, solution, base, draft } }: { proof: PublishProof; publishing: Publishing }) {
    const m = useMessages().publish;
    const buttons = [...ownButtons(draft), ...ownButtons(base)];
    const list = (parts: PartName[]) => (
        <ul className="plain">
            {parts.map((part) => (
                <li key={`${part.kind}|${part.id}`}>{partText(part, buttons)}</li>
            ))}
        </ul>
    );
    const { environment, app, errors } = proof;
    const unread = (
        <>
            <p>{m.notRead}</p>
            <p className="technical">{errors.join(" ")}</p>
        </>
    );
    return (
        <div className="proofs">
            <Place name={m.places.environment} isGood={environment !== null && !environment.length}>
                {!environment ? (
                    unread
                ) : environment.length ? (
                    <>
                        <p>{m.notInEnvironment}</p>
                        {list(environment)}
                    </>
                ) : (
                    <p>{m.inEnvironment}</p>
                )}
            </Place>
            <Place name={m.places.solution} isGood>
                <p>{m.inSolution(table.displayName, solution.displayName)}</p>
            </Place>
            <Place name={m.places.app} isGood={app !== null && !app.missing.length && !app.unseen.length && !app.isRepeat}>
                {!app ? (
                    unread
                ) : app.missing.length ? (
                    <>
                        <p>{m.notInApp}</p>
                        {list(app.missing)}
                    </>
                ) : app.unseen.length || app.isRepeat ? (
                    <>
                        {app.isRepeat && <p>{m.isRepeat}</p>}
                        {app.unseen.length > 0 && <p>{m.notVisible}</p>}
                        {list(app.unseen)}
                    </>
                ) : (
                    <p>{m.inApp}</p>
                )}
            </Place>
        </div>
    );
}

export function PublishView({ publishing, environment, onRetry, onGoOn, onGoBack, onStartFrom }: Props) {
    const messages = useMessages();
    const m = messages.publish;
    const { steps, result, table, solution, base, draft, isStored, wasSent } = publishing;
    // What the user has changed since may not fit although the published draft would have.
    const [isRefused, setIsRefused] = useState(false);
    const now = useNow(!result);
    const began = steps[0]?.since ?? now;
    const time = m.seconds(Math.max(0, (result ? (steps.at(-1)?.until ?? now) : now) - began));
    const heading = useRef<HTMLHeadingElement>(null);
    useEffect(() => heading.current?.focus(), [result]);

    const outcome = result?.kind === "written" ? outcomeOf(result.proof) : null;
    const arrived = useMemo(
        () => (result?.kind === "conflict" ? groupChanges(base, result.base).map((group) => groupText(group, messages).title) : []),
        [result, base, messages],
    );
    const isMerged = result?.kind === "conflict" && !isRefused && carryOver(result.base, draft, result.current) !== null;

    const [title, hint] = ((): [string, string] => {
        if (!result) return [m.title(environment), m.since(time)];
        switch (result.kind) {
            case "written": {
                const verdict = m.verdicts[outcomeOf(result.proof)];
                return [verdict.title(time), verdict.hint];
            }
            case "failed":
                return [m.failed.title, isStored ? m.failed.stored : wasSent ? m.failed.after : m.failed.before];
            case "blocked":
                return [m.blocked.title, m.blocked.hint];
            case "notInSolution":
                return [m.notInSolution.title, m.notInSolution.hint(table.displayName, solution.displayName)];
            case "otherEnvironment":
                return [m.otherEnvironment.title, m.otherEnvironment.hint];
            case "conflict":
                return [m.conflict.title, m.conflict.hint];
        }
    })();
    const canRetry = result !== null && result.kind !== "conflict" && result.kind !== "blocked" && outcome !== "proven" && outcome !== "notVisible";

    return (
        <main className="publish">
            <div className={`panel publish-panel${result?.kind === "conflict" ? " wide" : ""}`}>
                <div>
                    <h1 ref={heading} tabIndex={-1}>
                        {title}
                    </h1>
                    <p className="hint">{hint}</p>
                    {result?.kind === "conflict" && !isMerged && <p className="notice">{m.conflict.overlap}</p>}
                    {arrived.length > 0 && <p className="hint">{m.conflict.arrived(arrived)}</p>}
                </div>
                {result?.kind !== "conflict" && steps.length > 0 && (
                    <ol className="plain steps">
                        {steps.map(({ step, since, until }, index) => {
                            const isLast = index === steps.length - 1;
                            const isDoubtful = isLast && result !== null && outcome !== "proven";
                            const state = until === null ? "running" : isDoubtful ? "doubtful" : "done";
                            const text = m.steps[step];
                            return (
                                <li key={step} className={state}>
                                    <span className="mark">
                                        {state === "done" && <Icon name="check" />}
                                        {state === "doubtful" && <Icon name="warning" />}
                                    </span>
                                    <span className="row-text">
                                        <span>{state === "done" ? text.done : text.running}</span>
                                        <span className="secondary">{text.hint}</span>
                                    </span>
                                    {until !== null && <span className="secondary">{m.seconds(until - since)}</span>}
                                </li>
                            );
                        })}
                    </ol>
                )}
                {result?.kind === "failed" && (
                    <p className="failure" role="alert">
                        {result.message}
                    </p>
                )}
                {result?.kind === "blocked" &&
                    result.findings.map(({ part, problem }, index) => (
                        <p key={index} className="notice">
                            {partText(part, ownButtons(draft))}
                            <span className="more">{problemText(problem, messages)}</span>
                        </p>
                    ))}
                {result?.kind === "written" && <Proof proof={result.proof} publishing={publishing} />}
                {result?.kind === "conflict" && (
                    <RibbonDiff before={result.base} after={result.current} names={{ before: m.conflict.before, after: m.conflict.after }} />
                )}
                {isStored && result?.kind === "written" && <p className="hint">{m.othersHint}</p>}
                <footer>
                    {isStored && onGoBack && (
                        <button type="button" className="button" onClick={onGoBack}>
                            {m.goBack}
                        </button>
                    )}
                    {result?.kind === "conflict" && (
                        <button type="button" className="button" onClick={() => onStartFrom("drop")}>
                            {m.conflict.drop}
                        </button>
                    )}
                    <span className="space" />
                    {canRetry && (
                        <button type="button" className="button" onClick={onRetry}>
                            <Icon name="refresh" />
                            {m.retry}
                        </button>
                    )}
                    <button type="button" className={`button${isMerged ? "" : " primary"}`} onClick={onGoOn}>
                        {!result ? m.background : isStored ? m.goOn : m.back}
                    </button>
                    {isMerged && (
                        <button type="button" className="button primary" onClick={() => setIsRefused(!onStartFrom("keep"))}>
                            {m.conflict.keep}
                        </button>
                    )}
                </footer>
            </div>
        </main>
    );
}
