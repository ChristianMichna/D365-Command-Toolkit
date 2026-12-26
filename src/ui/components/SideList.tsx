/** The places of the table and the buttons of the open one. */
import { Fragment, useState, type CSSProperties, type ReactNode } from "react";
import type { NewButton } from "../../core/ribbon/commandEditing";
import type { Finding } from "../../core/ribbon/check";
import { belongsTo, type BarLocation } from "../../core/ribbon/location";
import type { OwnButton } from "../../core/ribbon/ownButtons";
import type { RibbonPart } from "../../core/ribbon/ownRibbon";
import type { PreviewButton } from "../../core/ribbon/preview";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import { useIsClosed } from "../layout";
import { problemText, shortId } from "../ribbonText";
import { boardRows, findingsOf, type ChainState, type Selection } from "../workspace";
import { ButtonIcon } from "./ButtonIcon";
import { Icon } from "./Icon";
import { PanelToggle } from "./PanelToggle";

/** A part that belongs to no own button. */
interface OtherChange extends RibbonPart {
    /** The place it hides, if it does. */
    hides: string | null;
}

interface Props {
    /** The bars of the table. */
    bars: readonly BarLocation[];
    location: BarLocation;
    /** Null until the own ribbon is there: nothing is known about own or other buttons before. */
    own: { buttons: OwnButton[]; chains: ChainState[]; changes: OtherChange[]; others: PreviewButton[] } | null;
    /** The entries of the menus the user has opened, by the id of the menu. */
    entries: ReadonlyMap<string, PreviewButton[]>;
    /** The findings are not there yet. */
    checking: boolean;
    findings: Finding[];
    selection: Selection | null;
    onLocation: (location: BarLocation) => void;
    onSelect: (selection: Selection) => void;
    /** Null while no button can be added. */
    onAdd: ((wanted: Pick<NewButton, "kind" | "isModern">) => void) | null;
    /** The kinds of commands the user can add. With more than one the list asks. */
    addable: ReadonlyArray<"modern" | "classic">;
    /** Null while nothing can change. */
    onShowAgain: ((id: string) => void) | null;
    /** Not for an entry that waits for the original of its menu. */
    canShowAgain: (id: string) => boolean;
    /** The ids of the buttons nobody has published yet. */
    added: ReadonlySet<string>;
    /** Those of Microsoft that are part of the own ribbon now. */
    isTaken: (button: OwnButton) => boolean;
}

function Row({
    button: { id, label, icon },
    off,
    depth = 0,
    note = "",
    isNew = false,
    isTaken = false,
    isModern = false,
    problems = 0,
    ...props
}: {
    button: Pick<OwnButton, "id" | "label" | "icon">;
    off: boolean;
    /** How many menus of this list are around it. */
    depth?: number;
    note?: string;
    isNew?: boolean;
    isTaken?: boolean;
    isModern?: boolean;
    problems?: number;
} & Pick<Props, "selection" | "onSelect">) {
    const m = useMessages();
    return (
        <button
            type="button"
            className={`row${off ? " off" : ""}${depth ? " sub" : ""}`}
            style={{ "--depth": depth } as CSSProperties}
            aria-pressed={props.selection?.button === id}
            onClick={() => props.onSelect({ button: id })}
        >
            {!depth && <ButtonIcon icon={icon} />}
            <span className="row-text">
                <span>{label}</span>
                {note && <span className="secondary">{note}</span>}
            </span>
            {isModern && <span className="pill">{m.list.modern}</span>}
            {isNew && <span className="pill">{m.list.isNew}</span>}
            {isTaken && <span className="pill">{m.list.ofMicrosoft}</span>}
            {problems > 0 && <span className="pill missing">{m.findings.count(problems)}</span>}
            {off && <Icon name="hidden" />}
        </button>
    );
}

export function SideList({ bars, location, own, onLocation, ...props }: Props) {
    const m = useMessages();
    const isClosed = useIsClosed("list");
    if (isClosed)
        return (
            <div className="panel put-away">
                <PanelToggle panel="list" />
            </div>
        );
    return (
        <nav className="panel side" tabIndex={-1}>
            <div className="side-head">
                <span className="list-title">{m.list.place}</span>
                <PanelToggle panel="list" />
            </div>
            <div className="segments vertical" role="group" aria-label={m.list.place}>
                {bars.map((each) => (
                    <button key={each} type="button" aria-pressed={each === location} onClick={() => onLocation(each)}>
                        <Icon name={each} />
                        <span className="row-text">{m.places[each].name}</span>
                        {own && (
                            <span className="count">
                                {m.list.ownCount(own.buttons.filter((button) => button.location === each && !props.isTaken(button)).length)}
                            </span>
                        )}
                    </button>
                ))}
            </div>
            {own && <Lists {...own} {...props} bars={bars} />}
        </nav>
    );
}

function AddButton({ kind, addable, onAdd }: { kind: NewButton["kind"] } & Pick<Props, "addable" | "onAdd">) {
    const { list: m } = useMessages();
    const [isAsking, setIsAsking] = useState(false);
    const add = (command: Props["addable"][number]) => {
        setIsAsking(false);
        onAdd?.({ kind, isModern: command === "modern" });
    };
    const [only, ...others] = addable;
    const name = kind === "menu" ? m.addMenu : m.add;
    return (
        <>
            <button
                type="button"
                className="row add"
                disabled={!onAdd}
                aria-expanded={others.length ? isAsking : undefined}
                onClick={() => (others.length ? setIsAsking(!isAsking) : only && add(only))}
            >
                <Icon name="plus" />
                {name}
            </button>
            {isAsking && (
                <div className="kinds" role="group" aria-label={name}>
                    {addable.map((command) => (
                        <button key={command} type="button" className="kind" onClick={() => add(command)}>
                            <strong>{m.kindsToAdd[command].name}</strong>
                            <span className="hint">{m.kindsToAdd[command].hint}</span>
                        </button>
                    ))}
                </div>
            )}
        </>
    );
}

function Lists({
    bars,
    buttons,
    chains,
    changes,
    others,
    entries,
    checking,
    findings,
    selection,
    onSelect,
    onAdd,
    addable,
    onShowAgain,
    canShowAgain,
    added,
    isTaken,
}: NonNullable<Props["own"]> & Omit<Props, "own" | "location" | "onLocation">) {
    const m = useMessages();
    const isAtTop = bars.includes("top");
    // The ribbon of the whole app also holds what somebody has given to all tables.
    const elsewhere = buttons.filter(({ location }) => location === null || !bars.includes(location));
    const elsewhereTitle = isAtTop ? m.list.forAllTables : m.list.elsewhere;
    const othersTitle = isAtTop ? m.list.atTop.title : m.list.others;
    const ownIds = new Set(chains.map(({ chain }) => chain.button.id));
    const isReplaced = (place: string) => buttons.some(({ id, location }) => id === place && belongsTo(id, location));
    /** What the user has hidden keeps its place among the others: it is there to be shown again. */
    const isListed = ({ control, visibility }: PreviewButton) => visibility.visible || control.isHidden === true;
    const hidden = others.filter((button) => !isListed(button));
    const row = ({ control, visibility }: PreviewButton, depth = 0): ReactNode => (
        <Fragment key={control.id}>
            <Row
                button={control}
                depth={depth}
                note={control.isHidden ? m.list.off : control.menu ? m.list.menu : ""}
                isModern={control.modern !== undefined}
                off={!visibility.visible}
                selection={selection}
                onSelect={onSelect}
            />
            {entries
                .get(control.id)
                ?.filter((entry) => !ownIds.has(entry.control.id))
                .map((entry) => row(entry, depth + 1))}
        </Fragment>
    );
    return (
        <>
            <section aria-label={m.list.own}>
                <h2 className="list-title">{m.list.own}</h2>
                {(["button", "menu"] as const).map((kind) => (
                    <AddButton key={kind} kind={kind} addable={addable} onAdd={onAdd} />
                ))}
                {checking && <p className="hint">{m.findings.checking}</p>}
                {!chains.length && <p className="hint">{m.list.none}</p>}
                {boardRows(chains, false).flatMap((row) => {
                    if (row.kind !== "chain") return [];
                    const { chain, status } = row.chain;
                    const depth = row.rails.length - (row.root === null ? 1 : 0);
                    const menu = depth ? undefined : chain.menus.at(-1);
                    return (
                        <Row
                            key={chain.button.id}
                            button={chain.button}
                            depth={depth}
                            note={chain.button.isOff ? m.chain.isOff : menu ? m.chain.inMenu(menu.label) : chain.button.menu ? m.list.menu : ""}
                            isNew={added.has(chain.button.id)}
                            isTaken={isTaken(chain.button)}
                            isModern={chain.button.modern !== undefined}
                            problems={findingsOf(chain, findings).length}
                            off={status === "hidden" || status === "missing"}
                            selection={selection}
                            onSelect={onSelect}
                        />
                    );
                })}
            </section>
            {elsewhere.length > 0 && (
                <section aria-label={elsewhereTitle}>
                    <h2 className="list-title">{elsewhereTitle}</h2>
                    <ul className="plain">
                        {elsewhere.map((button) => (
                            <li key={button.id}>{button.label}</li>
                        ))}
                    </ul>
                </section>
            )}
            {changes.length > 0 && (
                <section aria-label={m.list.changes}>
                    <h2 className="list-title">{m.list.changes}</h2>
                    <details>
                        <summary>{m.list.withoutButton(changes.length)}</summary>
                        <ul className="plain">
                            {changes.map(({ id, xml, hides }) => {
                                const isWaiting = hides !== null && !isReplaced(hides) && !canShowAgain(hides);
                                const target = hides ?? xml.attributes.Location ?? id;
                                return (
                                    <li key={`${xml.name}:${id}`} className="row-text" title={target}>
                                        <span>{target}</span>
                                        <span className="secondary">{m.list.kinds[xml.name] ?? xml.name}</span>
                                        {findings
                                            .filter(({ part }) => part.kind === xml.name && part.id === id)
                                            .map(({ problem }, index) => (
                                                <span key={index} className="secondary">
                                                    {problemText(problem, m)}
                                                </span>
                                            ))}
                                        {isWaiting && <span className="secondary">{m.details.waits}</span>}
                                        {hides !== null && onShowAgain && !isReplaced(hides) && !isWaiting && (
                                            <button
                                                type="button"
                                                className="button"
                                                aria-label={m.details.showThisAgain(shortId(hides))}
                                                onClick={(event) => {
                                                    focusAround(event);
                                                    onShowAgain(hides);
                                                }}
                                            >
                                                {m.details.showAgain}
                                            </button>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </details>
                </section>
            )}
            {(others.length > 0 || isAtTop) && (
                <section aria-label={othersTitle}>
                    <h2 className="list-title">{othersTitle}</h2>
                    {isAtTop && <p className="hint">{m.list.atTop.hint}</p>}
                    {others.filter(isListed).map((button) => row(button))}
                    {hidden.length > 0 && (
                        <details>
                            <summary>{m.list.hiddenToo(hidden.length)}</summary>
                            {hidden.map((button) => row(button))}
                        </details>
                    )}
                </section>
            )}
        </>
    );
}
