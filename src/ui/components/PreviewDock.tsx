/** The bar as the app would draw it in the chosen situation. */
import { useState, type DragEvent } from "react";
import type { Loadable } from "../../app/ribbonStore";
import type { BarControl } from "../../core/ribbon/appBar";
import type { BarLocation } from "../../core/ribbon/location";
import type { OwnButton } from "../../core/ribbon/ownButtons";
import type { Place } from "../../core/ribbon/placing";
import type { PreviewButton, Situation } from "../../core/ribbon/preview";
import { reasonText } from "../ribbonText";
import { useMessages, type Messages } from "../i18n";
import { useIsClosed } from "../layout";
import { useMeasuredOverflow } from "../useMeasuredOverflow";
import { useUnderOpener } from "../useUnderOpener";
import type { ChainState, Selection } from "../workspace";
import { AppHeader } from "./AppHeader";
import { ButtonIcon } from "./ButtonIcon";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";
import { PanelToggle } from "./PanelToggle";
import { RecordPicker, type RecordChoice } from "./RecordPicker";

export const situationsAt = (location: BarLocation): [Situation, ...Situation[]] =>
    location === "form"
        ? [
              { location, record: "existing" },
              { location, record: "new" },
              { location, record: "inactive" },
          ]
        : location === "top"
          ? [{ location }]
          : [
                { location, selectedRows: 0 },
                { location, selectedRows: 1 },
                { location, selectedRows: 3 },
            ];

const situationName = (situation: Situation, m: Messages["preview"]) =>
    situation.location === "form" ? m.records[situation.record] : "selectedRows" in situation ? m.rows(situation.selectedRows) : m.bar;

interface Props {
    loading: Loadable<unknown>;
    buttons: PreviewButton[];
    /** The menus that are open, the outermost first, each with its entries. */
    menus: Array<{ menu: BarControl; entries: PreviewButton[] }>;
    /** Null until the own ribbon is there. */
    chains: ChainState[] | null;
    situation: Situation;
    /** Null where the tool does not know what the app takes from a record. */
    record: RecordChoice | null;
    selection: Selection | null;
    onSituation: (situation: Situation) => void;
    onSelect: (selection: Selection) => void;
    onMove: (button: OwnButton, place: Place) => void;
    /** Whether a button would go anywhere. */
    canMove: (button: OwnButton, place: Place) => boolean;
    onRetry: () => void;
}

/** The own button the user is dragging, and where it would go now. */
interface Drag {
    button: OwnButton;
    target: Extract<Place, { beside: string }> | null;
    /** The button and the side of it the user has the mouse at. */
    over: string;
}

export function PreviewDock(props: Props) {
    const { preview: m } = useMessages();
    if (!useIsClosed("preview")) return <Preview {...props} />;
    return (
        <section className="panel dock closed" aria-label={m.title}>
            <h2>{m.title}</h2>
            <PanelToggle panel="preview" />
        </section>
    );
}

function Preview({ loading, buttons, menus, chains, situation, record, selection, onSituation, onSelect, onMove, canMove, onRetry }: Props) {
    const m = useMessages();
    const isAtTop = situation.location === "top";
    const [expanded, setExpanded] = useState(false);
    const { ref, hidden: overflow } = useMeasuredOverflow<HTMLDivElement>(buttons);
    const visible = buttons.filter((button) => button.visibility.visible);
    const cutOff = visible.slice(visible.length - overflow).find(({ control }) => control.id === selection?.button)?.control.label ?? null;
    const ownIds = new Set(chains?.map(({ chain }) => chain.button.id));
    /** One that takes the place of another button keeps it. */
    const movable = new Map(chains?.flatMap(({ chain: { button } }) => (button.list === null ? [] : [[button.id, button]])));
    const others = buttons.filter((button) => !button.visibility.visible && !ownIds.has(button.control.id)).length;
    const ownHidden = chains?.filter(({ status }) => status === "hidden" || status === "missing") ?? [];
    /** The menus with own entries. */
    const withOwn = new Set(chains?.flatMap(({ chain }) => chain.menus.map((menu) => menu.id)));
    const menuRef = useUnderOpener<HTMLDivElement>();
    const [drag, setDrag] = useState<Drag | null>(null);
    const hint = isAtTop ? m.preview.hintAtTop : m.preview.hint;

    /** Shows where the button would go: beside the one it is over. In a menu that is above or below. */
    function dragOver(event: DragEvent, id: string, isInMenu: boolean) {
        if (!drag) return;
        const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
        const isBefore = isInMenu ? event.clientY < top + height / 2 : event.clientX < left + width / 2;
        const side = isBefore ? "before" : "after";
        if (drag.over === `${id} ${side}`) return;
        const target = { beside: id, side } as const;
        setDrag({ ...drag, over: `${id} ${side}`, target: id !== drag.button.id && canMove(drag.button, target) ? target : null });
    }
    const isAllowedIn = (index: number) => drag?.button.canBeEntry && menus.slice(0, index + 1).every(({ menu }) => menu.id !== drag.button.id);
    /** For a bar or a menu, so that the space between the buttons counts too. */
    const dropZone = {
        onDragOver: (event: DragEvent) => {
            if (drag?.target) event.preventDefault();
        },
        onDrop: (event: DragEvent) => {
            event.preventDefault();
            if (drag?.target) onMove(drag.button, drag.target);
            setDrag(null);
        },
    };

    const entry = ({ id, label, icon, menu }: BarControl, menuIndex: number | null = null) => {
        const isIconOnly = isAtTop && menuIndex === null;
        return (
            <button
                key={id}
                type="button"
                className={[ownIds.has(id) || withOwn.has(id) ? "own" : "", drag?.target?.beside === id ? `drop-${drag.target.side}` : ""].join(" ")}
                draggable={movable.has(id)}
                onDragStart={(event) => {
                    const button = movable.get(id);
                    if (!button) return;
                    event.dataTransfer.effectAllowed = "move";
                    setDrag({ button, target: null, over: "" });
                }}
                onDragOver={(event) => {
                    if (menuIndex === null || isAllowedIn(menuIndex)) dragOver(event, id, menuIndex !== null);
                    else if (drag?.target) setDrag({ ...drag, target: null, over: "" });
                }}
                onDragEnd={() => setDrag(null)}
                aria-pressed={selection?.button === id}
                aria-expanded={menu ? menus.some((open) => open.menu.id === id) : undefined}
                onClick={() => onSelect({ button: id })}
                {...(isIconOnly && { "aria-label": label, title: label })}
            >
                <ButtonIcon icon={icon} />
                {!isIconOnly && label}
                {menu && !isIconOnly && <Icon name="down" size={12} />}
            </button>
        );
    };
    return (
        <section className="panel dock" aria-label={m.preview.title}>
            <div className="dock-head" title={hint}>
                <h2>{m.preview.title}</h2>
                {!isAtTop && (
                    <div className="segments" role="group" aria-label={m.preview.situation}>
                        {situationsAt(situation.location).map((each) => {
                            const name = situationName(each, m.preview);
                            const isChosen = name === situationName(situation, m.preview);
                            return (
                                <button key={name} type="button" aria-pressed={isChosen} onClick={() => isChosen || onSituation(each)}>
                                    {name}
                                </button>
                            );
                        })}
                    </div>
                )}
                {record && <RecordPicker {...record} />}
                <span className="secondary">{hint}</span>
                <PanelToggle panel="preview" />
            </div>
            <LoadState of={loading} onRetry={onRetry} />
            {loading.status === "ready" && (
                <>
                    <div className={["bar", expanded && "expanded", isAtTop && "at-top"].filter(Boolean).join(" ")}>
                        {isAtTop && <AppHeader />}
                        <div className="bar-buttons" ref={ref} role="group" aria-label={m.preview.bar} {...dropZone}>
                            {visible.map(({ control }) => entry(control))}
                        </div>
                        {overflow > 0 && (
                            <button type="button" className="bar-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                                {expanded ? m.preview.less : m.preview.more(overflow, cutOff)}
                            </button>
                        )}
                    </div>
                    {menus.length > 0 && (
                        <div className="open-menus" ref={menuRef}>
                            {menus.map(({ menu, entries }, index) => {
                                const shown = entries.filter(({ visibility }) => visibility.visible);
                                return (
                                    <div key={menu.id} className="open-menu" role="group" aria-label={m.preview.menu(menu.label)} {...dropZone}>
                                        {shown.map(({ control }) => entry(control, index))}
                                        {!shown.length && <span>{menu.menu?.length || menu.modern ? m.preview.noOptions : m.chain.filledByApp}</span>}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                    {chains && (
                        <div className="not-visible">
                            <span className="secondary">
                                {m.preview.notVisible} {!ownHidden.length && m.preview.nothingHidden}
                            </span>
                            {ownHidden.map(({ chain: { button }, status, visibility }) => {
                                const reason = status === "missing" || visibility.visible ? m.chain.notInBar : reasonText(visibility.reason, m);
                                return (
                                    <button key={button.id} type="button" className="chip" title={reason} onClick={() => onSelect({ button: button.id })}>
                                        <strong>{button.label}</strong> <span>{reason}</span>
                                    </button>
                                );
                            })}
                            {others > 0 && <span className="secondary">{m.preview.hiddenOthers(others)}</span>}
                        </div>
                    )}
                </>
            )}
        </section>
    );
}
