/** The published states of a table: what each has changed, how the bar looked with it, and the way back to it. */
import { useEffect, useMemo, useState } from "react";
import type { Loadable, RibbonState } from "../../app/ribbonStore";
import { groupChanges } from "../../core/ribbon/changeGroups";
import { draftBar } from "../../core/ribbon/draftBar";
import type { HistoryEntry } from "../../core/ribbon/history";
import { ownChains } from "../../core/ribbon/ownChains";
import type { OwnRibbon } from "../../core/ribbon/ownRibbon";
import { previewBar } from "../../core/ribbon/preview";
import { changesBetween } from "../../core/ribbon/ribbonChanges";
import type { Table } from "../../core/solutions";
import { effectText, groupText } from "../changeText";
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
    draft: OwnRibbon;
    history: Loadable<HistoryEntry[]>;
    /** Whether a publish of this table is running, and its state on the way. */
    isPublishing: boolean;
    onLoad: () => void;
    /** Rejects when the file cannot be written. */
    onExport: (number: number, ribbon: OwnRibbon) => Promise<unknown>;
    onOpenAsDraft: (ribbon: OwnRibbon) => void;
    /** Null while another publish has not been looked at. */
    onGoBack: ((ribbon: OwnRibbon) => void) | null;
    onRepeat: (() => void) | null;
}

const isUnconfirmed = ({ state }: HistoryEntry) => state === "open" || state === "missing";

function titleOf({ state, changes }: HistoryEntry, m: Messages): string {
    if (state === "original" || state === "found") return m.history[state];
    if (!changes) return m.history.unknown;
    const [first, ...others] = changes.flatMap((group) => {
        const { title, facts } = groupText(group, m);
        return facts.map((fact) => `${title}: ${fact}`);
    });
    return first ? m.history.changed(first, others.length) : m.history.same;
}

const NONE: ReadonlySet<string> = new Set();

/** The bar as the app would draw it with a state, in the place and the first situation of the window. */
function OldBar({ state, table, current, ribbon, isAppBehind }: Pick<EntryProps, "state" | "table" | "current" | "ribbon" | "isAppBehind">) {
    const m = useMessages();
    const { bar, location, originals, loadPicturesOf, selectLocation } = state;
    useEffect(() => void loadPicturesOf(ribbon), [loadPicturesOf, ribbon, bar.status]);
    const own = useMemo(() => new Set(ownChains(ribbon, null).map(({ button }) => button.id)), [ribbon]);
    const buttons = useMemo(
        () => (bar.status === "ready" ? previewBar(draftBar(bar.value, current, ribbon, originals[location]), table, situationsAt(location)[0], NONE) : []),
        [bar, current, ribbon, table, location, originals],
    );
    return (
        <section>
            <h2>{m.history.bar(m.places[location].name)}</h2>
            <LoadState of={bar} onRetry={() => void selectLocation(location)} />
            {isAppBehind && bar.status === "ready" && <p className="notice">{m.history.appBehind}</p>}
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

interface EntryProps extends Omit<Props, "history" | "isPublishing" | "onLoad"> {
    entry: HistoryEntry;
    ribbon: OwnRibbon;
    /** Whether the environment got the current state with it. An older one may hold the same. */
    isCurrent: boolean;
    /** Whether the app may show an older state than the environment holds. The bar is drawn from what the app shows. */
    isAppBehind: boolean;
}

function Entry({ entry, ribbon, isCurrent, isAppBehind, state, table, current, draft, onExport, onOpenAsDraft, onGoBack, onRepeat }: EntryProps) {
    const m = useMessages();
    const { number } = entry;
    const [isXmlShown, setIsXmlShown] = useState(false);
    const [failure, setFailure] = useState<string | null>(null);
    const effects = useMemo(() => groupChanges(current, ribbon), [current, ribbon]);
    const isSame = !effects.length;
    const openChanges = useMemo(() => (changesBetween(draft, ribbon).length ? groupChanges(current, draft).length : 0), [current, draft, ribbon]);
    const canRepeat = isCurrent && isUnconfirmed(entry);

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
                        onExport(number, ribbon).catch((error: unknown) => setFailure(error instanceof Error ? error.message : String(error)));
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
                <OldBar state={state} table={table} current={current} ribbon={ribbon} isAppBehind={isAppBehind} />
                {!isSame && (
                    <section className={isXmlShown ? "with-diff" : undefined}>
                        <div className="state-title">
                            <h2>{m.history.effects}</h2>
                            <button type="button" className="button" aria-pressed={isXmlShown} onClick={() => setIsXmlShown(!isXmlShown)}>
                                {m.history.asXml}
                            </button>
                        </div>
                        <ul className="plain effects" aria-label={m.history.effects}>
                            {effects.map((group, index) => {
                                const { effect, title, facts } = effectText(group, m);
                                return (
                                    <li key={index}>
                                        <span className={`effect ${effect}`}>{m.history[effect]}</span> <strong>{title}</strong>
                                        {facts.length > 0 && <span className="secondary"> {facts.join(" · ")}</span>}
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
                    {!onGoBack && (canRepeat || !isSame)
                        ? m.history.busy
                        : canRepeat
                          ? m.history.unconfirmedHint
                          : isSame
                            ? m.history.currentHint
                            : m.history.sameWay}
                </span>
                {canRepeat && (
                    <button type="button" className="button primary" disabled={!onRepeat} onClick={() => onRepeat?.()}>
                        <Icon name="refresh" />
                        {m.history.repeat}
                    </button>
                )}
                {!isSame && (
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
    const { table, current, draft } = props;
    const [picked, setPicked] = useState<number | null>(null);
    const entries = history.status === "ready" ? history.value : [];
    const inEnvironment = useMemo(
        () => (history.status === "ready" ? history.value.find(({ ribbon }) => ribbon && !changesBetween(ribbon, current).length) : undefined),
        [history, current],
    );
    // Somebody who opens the history mostly wants the state before. It stays chosen when a publish ends meanwhile.
    // One that was only sent may never have been in the environment.
    const others = entries.filter((entry) => entry !== inEnvironment && entry.ribbon);
    const older = others.filter(({ number }) => !inEnvironment || number < inEnvironment.number);
    const first = older.find(({ state }) => state !== "open") ?? older[0] ?? others[0] ?? inEnvironment;
    const inApp = entries.find((entry) => !isUnconfirmed(entry) && entry.state !== "found");
    if (picked === null && first) setPicked(first.number);
    const selected = entries.find(({ number }) => number === picked);
    const openChanges = useMemo(() => groupChanges(current, draft).length, [current, draft]);

    function detailsOf(entry: HistoryEntry): string {
        const { state, savedAt, ribbon } = entry;
        const details = [m.history.when(savedAt)];
        if (state === "original") details.push(m.history.neverDeleted);
        if (!ribbon) details.push(m.history.unreadable);
        else if (isUnconfirmed(entry) && isPublishing && entry === entries[0]) details.push(m.publish.running);
        else if (isUnconfirmed(entry)) details.push(state === "open" && entry !== inEnvironment ? m.history.onlySent : m.history.unconfirmed);
        return details.join(", ");
    }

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
                {entries.length > 0 && !inEnvironment && (
                    <div className="version current">
                        <span className="number">–</span>
                        <span className="row-text wrap">
                            <span>{m.history.now}</span>
                            <span className="secondary">{m.history.notKept}</span>
                        </span>
                    </div>
                )}
                {entries.map((entry) => (
                    <button
                        key={entry.number}
                        type="button"
                        className={`version${entry === inEnvironment ? " current" : ""}`}
                        aria-pressed={entry === selected}
                        disabled={!entry.ribbon}
                        onClick={() => setPicked(entry.number)}
                    >
                        <span className="number">{entry.number}</span>{" "}
                        <span className="row-text wrap">
                            <span>{titleOf(entry, m)} </span>
                            <span className="secondary">{detailsOf(entry)} </span>
                            {entry === inEnvironment && <span className="pill visible">{m.history.inEnvironment}</span>}
                        </span>
                    </button>
                ))}
            </nav>
            {selected?.ribbon && (
                <Entry
                    key={selected.number}
                    entry={selected}
                    ribbon={selected.ribbon}
                    isCurrent={selected === inEnvironment}
                    isAppBehind={inApp !== inEnvironment}
                    {...props}
                />
            )}
        </main>
    );
}
