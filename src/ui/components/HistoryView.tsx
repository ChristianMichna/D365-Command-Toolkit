/** The published states of a table: what each has changed, how the bar looked with it, and the way back to it. */
import { useEffect, useMemo, useState } from "react";
import type { Loadable, RibbonState } from "../../app/ribbonStore";
import { groupChanges } from "../../core/ribbon/changeGroups";
import { draftBar } from "../../core/ribbon/draftBar";
import { historyEntries, type HistoryEntry, type Version } from "../../core/ribbon/history";
import { ownButtons } from "../../core/ribbon/ownButtons";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { previewBar } from "../../core/ribbon/preview";
import type { Table } from "../../core/solutions";
import { effectOf, groupText } from "../changeText";
import { useMessages, type Messages } from "../i18n";
import { ButtonIcon } from "./ButtonIcon";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";
import { situationsAt } from "./PreviewDock";
import { RibbonDiff } from "./RibbonDiff";

interface Props {
    state: RibbonState;
    table: Table;
    /** The state the environment holds, and what the user has changed at it. */
    current: OwnRibbon;
    openChanges: number;
    history: Loadable<Version[]>;
    isPublishing: boolean;
    onLoad: () => void;
    /** Rejects when the file cannot be written. */
    onExport: (entry: HistoryEntry) => Promise<unknown>;
    onOpenAsDraft: (ribbon: OwnRibbon) => void;
    /** Null while another publish has not been looked at. */
    onGoBack: ((ribbon: OwnRibbon) => void) | null;
    onRepeat: (() => void) | null;
}

const isUnconfirmed = ({ state }: HistoryEntry) => state === "open" || state === "missing";

function titleOf({ state, changes }: HistoryEntry, m: Messages): string {
    if (state === "original" || state === "found") return m.history[state];
    const [first] = changes.map((group) => groupText(group, m));
    return first ? m.history.changed(`${first.title}: ${first.facts[0] ?? ""}`, changes.length - 1) : m.history.repeated;
}

const NONE: ReadonlySet<string> = new Set();

/** The bar as the app would draw it with a state, in the place and the first situation of the window. */
function OldBar({ state, table, current, ribbon }: Pick<Props, "state" | "table" | "current"> & { ribbon: OwnRibbon }) {
    const m = useMessages();
    const { bar, location, loadPicturesOf, selectLocation } = state;
    useEffect(() => void loadPicturesOf(ribbon), [loadPicturesOf, ribbon, bar.status]);
    const own = useMemo(() => new Set(ownButtons(ribbon).map(({ id }) => id)), [ribbon]);
    const buttons = useMemo(
        () => (bar.status === "ready" ? previewBar(draftBar(bar.value, current, ribbon), table, situationsAt(location)[0], NONE) : []),
        [bar, current, ribbon, table, location],
    );
    return (
        <section>
            <h2>{m.history.bar(m.places[location].name)}</h2>
            <LoadState of={bar} onRetry={() => void selectLocation(location)} />
            {bar.status === "ready" && (
                <div className="bar expanded">
                    <ul className="bar-buttons" aria-label={m.preview.bar}>
                        {buttons.flatMap(({ control: { id, icon, label, menu }, visibility }) =>
                            visibility.visible ? (
                                <li key={id} className={own.has(id) ? "own" : undefined}>
                                    <ButtonIcon icon={icon} />
                                    {label}
                                    {menu && <Icon name="down" size={12} />}
                                </li>
                            ) : (
                                []
                            ),
                        )}
                    </ul>
                </div>
            )}
        </section>
    );
}

function Entry({ entry, ...props }: { entry: HistoryEntry } & Omit<Props, "history" | "isPublishing" | "onLoad">) {
    const m = useMessages();
    const { state, table, current, openChanges, onExport, onOpenAsDraft, onGoBack, onRepeat } = props;
    const { number, ribbon, isCurrent } = entry;
    const [isXmlShown, setIsXmlShown] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    const effects = useMemo(() => groupChanges(current, ribbon), [current, ribbon]);

    return (
        <div className="panel diff-panel">
            <div className="state-head">
                <div>
                    <h1>{m.history.state(number)}</h1>
                    <p className="hint">{`${titleOf(entry, m)}, ${m.history.when(entry.savedAt)}`}</p>
                </div>
                <span className="space" />
                <button
                    type="button"
                    className="button"
                    onClick={() => {
                        setFailure(null);
                        onExport(entry).catch((error: unknown) => setFailure(error instanceof Error ? error.message : String(error)));
                    }}
                >
                    {m.history.export}
                </button>
            </div>
            <div className="state-body">
                {failure !== null && (
                    <p className="failure" role="alert">
                        {m.history.notExported} <span>{failure}</span>
                    </p>
                )}
                <OldBar state={state} table={table} current={current} ribbon={ribbon} />
                {(effects.length > 0 || openChanges > 0) && (
                    <section className={isXmlShown ? "with-diff" : undefined}>
                        <div className="state-title">
                            <h2>{m.history.effects}</h2>
                            {effects.length > 0 && (
                                <button type="button" className="button" aria-pressed={isXmlShown} onClick={() => setIsXmlShown(!isXmlShown)}>
                                    {m.history.asXml}
                                </button>
                            )}
                        </div>
                        <ul className="plain effects" aria-label={m.history.effects}>
                            {effects.map((group, index) => {
                                const { title, facts } = groupText(group, m);
                                const effect = effectOf(group);
                                return (
                                    <li key={index}>
                                        <span className={`effect ${effect}`}>{m.history[effect]}</span> <strong>{title}</strong>
                                        {effect === "changes" && <span className="secondary"> {facts.join(" · ")}</span>}
                                    </li>
                                );
                            })}
                            {openChanges > 0 && (
                                <li>
                                    <span className="effect dropped">{m.history.dropped}</span> <strong>{m.history.openChanges(openChanges)}</strong>
                                    <span className="secondary"> {m.history.undoHint}</span>
                                </li>
                            )}
                        </ul>
                        {isXmlShown ? (
                            <RibbonDiff before={current} after={ribbon} names={{ before: m.changes.inEnvironment, after: m.history.state(number) }} />
                        ) : (
                            <p className="hint">{m.history.rest}</p>
                        )}
                    </section>
                )}
            </div>
            <footer>
                <span className="row-text wrap secondary">
                    {!isCurrent ? m.history.sameWay : isUnconfirmed(entry) ? m.history.unconfirmedHint : m.history.currentHint}
                </span>
                {isCurrent && isUnconfirmed(entry) && (
                    <button type="button" className="button primary" disabled={!onRepeat} onClick={() => onRepeat?.()}>
                        <Icon name="refresh" />
                        {m.history.repeat}
                    </button>
                )}
                {!isCurrent && (
                    <>
                        <button type="button" className="button" onClick={() => onOpenAsDraft(ribbon)}>
                            {m.history.openAsDraft}
                        </button>
                        <button type="button" className="button primary" disabled={!onGoBack} onClick={() => onGoBack?.(ribbon)}>
                            <Icon name="undo" />
                            {m.history.goBack}
                        </button>
                    </>
                )}
            </footer>
        </div>
    );
}

export function HistoryView({ history, isPublishing, onLoad, ...props }: Props) {
    const m = useMessages();
    const { table, current, openChanges } = props;
    const [picked, setPicked] = useState<number | null>(null);
    const entries = useMemo(() => (history.status === "ready" ? historyEntries(history.value, current) : []), [history, current]);
    // Somebody who opens the history mostly wants the state before.
    const selected = entries.find(({ number }) => number === picked) ?? entries.find(({ isCurrent }) => !isCurrent) ?? entries[0];
    const isChangedElsewhere = entries.length > 0 && !entries.some(({ isCurrent }) => isCurrent) && !isPublishing;

    const detailsOf = (entry: HistoryEntry) => [
        m.history.when(entry.savedAt),
        ...(entry.state === "original" ? [m.history.neverDeleted] : []),
        ...(isUnconfirmed(entry) ? [isPublishing && entry === entries[0] ? m.publish.running : m.history.unconfirmed] : []),
    ];

    return (
        <main className="workspace">
            <nav className="panel side history" aria-label={m.history.of(table.displayName)}>
                <h1>{m.history.of(table.displayName)}</h1>
                <LoadState of={history} what={m.history.failed} onRetry={onLoad} />
                {history.status === "ready" && !entries.length && <p className="hint">{m.history.none}</p>}
                {openChanges > 0 && entries.length > 0 && (
                    <div className="version unsaved">
                        <span className="number">–</span>
                        <span className="row-text wrap">
                            <span>{m.changes.draft}</span>
                            <span className="secondary">{m.history.unpublished(m.changes.count(openChanges))}</span>
                        </span>
                    </div>
                )}
                {isChangedElsewhere && (
                    <div className="version current">
                        <span className="number">–</span>
                        <span className="row-text wrap">
                            <span>{m.history.found}</span>
                            <span className="secondary">{m.history.notKept}</span>
                        </span>
                    </div>
                )}
                {entries.map((entry) => (
                    <button
                        key={entry.number}
                        type="button"
                        className={`version${entry.isCurrent ? " current" : ""}`}
                        aria-pressed={entry === selected}
                        onClick={() => setPicked(entry.number)}
                    >
                        <span className="number">{entry.number}</span>{" "}
                        <span className="row-text wrap">
                            <span>{titleOf(entry, m)} </span>
                            <span className="secondary">{detailsOf(entry).join(", ")} </span>
                            {entry.isCurrent && <span className="pill visible">{m.history.inEnvironment}</span>}
                        </span>
                    </button>
                ))}
            </nav>
            {selected && <Entry key={selected.number} entry={selected} {...props} />}
        </main>
    );
}
