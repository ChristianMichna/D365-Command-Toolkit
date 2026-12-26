/** What the user is about to publish: every change in words and in the XML, and whether it may be sent. */
import { useEffect, useId, useMemo } from "react";
import type { RibbonState } from "../../app/ribbonStore";
import { groupChanges } from "../../core/ribbon/changeGroups";
import { ownButtons, type OwnButton } from "../../core/ribbon/ownButtons";
import { ownChains } from "../../core/ribbon/ownChains";
import type { Environment } from "../../core/ports";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { groupText, partText } from "../changeText";
import { useMessages } from "../i18n";
import { problemText } from "../ribbonText";
import { canAct } from "../workspace";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";
import { RibbonDiff } from "./RibbonDiff";

interface Props {
    state: RibbonState;
    before: OwnRibbon;
    draft: OwnRibbon;
    /** Null when it is not known where the window is connected. */
    environment: Environment | null | undefined;
    /** Whether an earlier draft may have arrived although its publish broke off. */
    isInDoubt: boolean;
    onConnect: () => void;
    /** Null while nothing can be sent. */
    onPublish: (() => void) | null;
    onBack: () => void;
}

export function ChangesView({ state, before, draft, environment, isInDoubt, onConnect, onPublish, onBack }: Props) {
    const m = useMessages();
    const prefix = useId();
    const { findings, table, location, languages, loadLanguages } = state;
    const groups = useMemo(() => groupChanges(before, draft), [before, draft]);
    const chains = useMemo(() => ownChains(draft, null), [draft]);
    const buttons = chains.map((chain) => chain.button);

    const problems = findings.status === "ready" ? findings.value.filter((finding) => finding.blocks) : [];
    const isSound = findings.status === "ready" && !problems.length;
    const changed = new Set(groups.flatMap(({ button, facts }) => [button?.id, ...facts.map((fact) => fact.button.id)]));
    // It breaks nothing, but nobody means to publish it like that.
    const unfinished = chains.flatMap((chain) => {
        const { id, label, menu } = chain.button;
        if (!changed.has(id)) return [];
        if (menu?.length && !buttons.some(({ list }) => list !== null && menu.includes(list))) return [m.publish.unfinished(label, m.chain.emptyMenu)];
        return canAct(chain) && !chain.actions.length ? [m.publish.unfinished(label, m.chain.incomplete)] : [];
    });

    useEffect(() => void loadLanguages(), [loadLanguages]);
    const hasLanguages = languages.status === "ready" && languages.value.length > 1;
    const old = useMemo(() => ownButtons(before), [before]);
    /** The modern buttons only one of two states has, by their names. Dataverse keeps their texts by language, and the tool has those of the user. */
    const modernOnlyIn = (these: OwnButton[], others: OwnButton[]) =>
        hasLanguages
            ? these
                  .filter(({ id, modern }) => modern && !others.some((other) => other.id === id))
                  .map(({ label }) => label)
                  .join(", ")
            : "";
    const [added, deleted] = [modernOnlyIn(buttons, old), modernOnlyIn(old, buttons)];

    return (
        <main className="workspace">
            <nav className="panel side changes">
                <h1>{m.changes.count(groups.length)}</h1>
                {groups.map((group, index) => {
                    const { title, facts } = groupText(group, m);
                    return (
                        // The section takes the focus, and the browser scrolls to it.
                        <button key={index} type="button" className="row change" onClick={() => document.getElementById(`${prefix}${index}`)?.focus()}>
                            <span className="row-text wrap">
                                <span>{title}</span>
                                {facts.map((fact, line) => (
                                    <span key={line} className="secondary">
                                        {fact}
                                    </span>
                                ))}
                            </span>
                        </button>
                    );
                })}
                {(groups.length > 0 || isInDoubt) && (
                    <section aria-label={m.publish.checked}>
                        <h2>{problems.length ? m.publish.problems : m.publish.checked}</h2>
                        {findings.status === "loading" && <p className="hint">{m.findings.checking}</p>}
                        {findings.status === "failed" && table && (
                            <LoadState of={findings} what={m.findings.failed} onRetry={() => void state.openTable(table, location)} />
                        )}
                        {isSound && (
                            <ul className="plain checks">
                                {(["schema", "references", "ids"] as const)
                                    // A harmless one is no reason to stop, but it is missing.
                                    .filter((check) => check !== "references" || !findings.value.length)
                                    .map((check) => (
                                        <li key={check}>
                                            <Icon name="check" />
                                            {m.publish.checks[check]}
                                        </li>
                                    ))}
                            </ul>
                        )}
                        {problems.map(({ part, problem }, index) => (
                            <p key={index} className="notice">
                                {partText(part, buttons)}
                                <span className="more">{problemText(problem, m)}</span>
                            </p>
                        ))}
                        {unfinished.map((text) => (
                            <p key={text} className="notice">
                                {text}
                            </p>
                        ))}
                        {added && <p className="notice">{m.publish.ownLanguageOnly(added)}</p>}
                        {deleted && <p className="notice">{m.publish.languagesLost(deleted)}</p>}
                    </section>
                )}
                <span className="space" />
                {groups.length > 0 && (
                    <button type="button" className="button" onClick={() => state.replaceDraft(before)}>
                        <Icon name="undo" />
                        {m.changes.discard}
                    </button>
                )}
            </nav>
            <div className="panel diff-panel">
                {groups.length ? (
                    <RibbonDiff
                        before={before}
                        after={draft}
                        names={{ before: m.changes.inEnvironment, after: m.changes.draft }}
                        idOf={(index) => `${prefix}${index}`}
                    />
                ) : (
                    <p className="hint nothing-changed">{isInDoubt ? m.changes.inDoubt : m.changes.none}</p>
                )}
                {environment === null && (
                    <div className="failure" role="alert">
                        {m.publish.noEnvironment}
                        <button type="button" className="button" onClick={onConnect}>
                            {m.load.retry}
                        </button>
                    </div>
                )}
                <footer>
                    <Icon name="save" size={18} />
                    <div className="row-text wrap">
                        <span>{m.publish.safety}</span>
                        <span className="secondary">{m.publish.safetyHint}</span>
                    </div>
                    <div className="buttons">
                        <button type="button" className="button" onClick={onBack}>
                            {m.publish.back}
                        </button>
                        <button
                            type="button"
                            className="button primary"
                            disabled={!onPublish || !isSound || !(groups.length || isInDoubt)}
                            onClick={() => onPublish?.()}
                        >
                            {environment ? m.publish.send(environment.name) : m.publish.open}
                        </button>
                    </div>
                </footer>
            </div>
        </main>
    );
}
