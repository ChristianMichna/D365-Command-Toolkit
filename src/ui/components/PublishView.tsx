/** A running publish step by step, and afterwards what was found where. Nothing here says "done" unless it was looked up. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { OpenAppState } from "../../app/openAppStore";
import type { TableState } from "../../app/tableStore";
import type { Publishing } from "../../app/publishStore";
import { groupChanges } from "../../core/ribbon/changeGroups";
import { ownChains } from "../../core/ribbon/ownChains";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { verdictOf, type PublishProof } from "../../core/ribbon/publish";
import { TRANSLATION } from "../../core/ribbon/modernProof";
import { carryOver, type PartName } from "../../core/ribbon/ribbonChanges";
import { isWholeApp } from "../../core/ribbon/wholeApp";
import { groupText, partText } from "../changeText";
import { useMessages } from "../i18n";
import { problemText, tableText } from "../ribbonText";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";
import { OpenApp } from "./OpenApp";
import { RibbonDiff } from "./RibbonDiff";

interface Props {
    publishing: Publishing;
    openApp: OpenAppState;
    /** Null when the environment is not known. */
    onLook: (() => void) | null;
    environment: string;
    onRetry: () => void;
    /** What becomes of putting the table into the solution. */
    adding: TableState["adding"];
    /** Puts the table into the solution and sends the draft again. */
    onAddTable: () => void;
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

type Verdict = "proven" | "notVisible" | "ownLanguage" | "notAllInSolution" | "missing" | "notInEnvironment" | "notRead";

const isTranslation = ({ kind }: PartName) => kind === TRANSLATION;

function outcomeOf(proof: PublishProof): Verdict {
    const verdict = verdictOf(proof);
    if (verdict === "notVisible" && !proof.app?.isRepeat && proof.app?.unseen.every(isTranslation)) return "ownLanguage";
    if (verdict !== "missing") return verdict;
    if (proof.environment?.length) return "notInEnvironment";
    if (!proof.environment || !proof.solution || !proof.app) return "notRead";
    return proof.app.missing.length ? "missing" : "notAllInSolution";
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

/** The own buttons, which give a part its name. */
const ownLabels = (ribbon: OwnRibbon) => ownChains(ribbon, null).map(({ button }) => button);

function Proof({ proof, publishing: { table, solution, base, draft } }: { proof: PublishProof; publishing: Publishing }) {
    const messages = useMessages();
    const m = messages.publish;
    const buttons = [draft, base].flatMap(ownLabels);
    const list = (parts: PartName[]) => (
        <ul className="plain">
            {parts.map((part) => (
                <li key={`${part.kind}|${part.id}`}>{partText(part, buttons)}</li>
            ))}
        </ul>
    );
    const { environment, solution: missingInSolution, app, errors } = proof;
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
            <Place name={m.places.solution} isGood={missingInSolution !== null && !missingInSolution.length}>
                {!missingInSolution ? (
                    unread
                ) : missingInSolution.length ? (
                    <>
                        <p>{m.partsNotInSolution}</p>
                        {list(missingInSolution)}
                    </>
                ) : (
                    <p>{m.inSolution(tableText(table, messages), solution.displayName)}</p>
                )}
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
                        {app.unseen.length > 0 && <p>{app.unseen.every(isTranslation) ? m.onlyOwnLanguage : m.notVisible}</p>}
                        {list(app.unseen)}
                    </>
                ) : (
                    <p>{m.inApp}</p>
                )}
            </Place>
        </div>
    );
}

export function PublishView({ publishing, openApp, onLook, environment, onRetry, adding, onAddTable, onGoOn, onGoBack, onStartFrom }: Props) {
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
    // The question belongs to this result only.
    const { close } = openApp;
    useEffect(() => close, [result, close]);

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
                return [m.notInSolution.title, m.notInSolution.hint(tableText(table, messages), solution.displayName)];
            case "otherEnvironment":
                return [m.otherEnvironment.title, m.otherEnvironment.hint];
            case "conflict":
                return [m.conflict.title, m.conflict.hint];
        }
    })();
    const canLook = isStored && result?.kind === "written";
    const isArrived = outcome === "proven" || outcome === "notVisible" || outcome === "ownLanguage";
    const isMissing = result?.kind === "notInSolution";
    const canRetry = result !== null && result.kind !== "conflict" && result.kind !== "blocked" && !isMissing && !isArrived;
    const isAdding = adding?.state.status === "loading";
    const addFailure =
        isMissing && adding?.solution === solution.id && adding.table.name === table.name && adding.state.status === "failed" ? adding.state : null;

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
                {result?.kind !== "conflict" && steps.length > 0 && !openApp.question?.isAsked && (
                    <ol className="plain steps">
                        {steps.map(({ step, since, until }, index) => {
                            const isLast = index === steps.length - 1;
                            const isDoubtful = isLast && result !== null && outcome !== "proven";
                            const state = until === null ? "running" : isDoubtful ? "doubtful" : "done";
                            const text = step === "publish" && isWholeApp(table.name) ? m.ofWholeApp.publish : m.steps[step];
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
                    <div className="failure" role="alert">
                        {result.problem && <span>{messages.load.problems[result.problem]}</span>}
                        <span className={result.problem ? "secondary" : undefined}>{result.message}</span>
                    </div>
                )}
                {addFailure && <LoadState of={addFailure} what={messages.addTable.failed(tableText(table, messages))} onRetry={onAddTable} />}
                {result?.kind === "blocked" &&
                    result.findings.map(({ part, problem }, index) => (
                        <p key={index} className="notice">
                            {partText(part, ownLabels(draft))}
                            <span className="more">{problemText(problem, messages)}</span>
                        </p>
                    ))}
                {result?.kind === "written" && <Proof proof={result.proof} publishing={publishing} />}
                {result?.kind === "conflict" && (
                    <RibbonDiff before={result.base} after={result.current} names={{ before: m.conflict.before, after: m.conflict.after }} />
                )}
                {canLook && (
                    <p className="hint">
                        {isWholeApp(table.name) ? messages.openApp.whereAtTop : messages.openApp.where(table.displayName)} {m.othersHint}
                    </p>
                )}
                <OpenApp {...openApp} />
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
                    <button type="button" className={`button${isMerged || (isArrived && onLook) || isMissing ? "" : " primary"}`} onClick={onGoOn}>
                        {!result ? m.background : isStored ? m.goOn : m.back}
                    </button>
                    {canLook && onLook && (
                        <button type="button" className={`button${isArrived ? " primary" : ""}`} disabled={openApp.question !== null} onClick={onLook}>
                            <Icon name="open" />
                            {openApp.question && !openApp.question.isAsked ? messages.openApp.opening : messages.openApp.open}
                        </button>
                    )}
                    {isMissing && (
                        <button type="button" className="button primary" aria-disabled={isAdding} onClick={() => !isAdding && onAddTable()}>
                            {isAdding ? messages.addTable.adding : m.notInSolution.add}
                        </button>
                    )}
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
