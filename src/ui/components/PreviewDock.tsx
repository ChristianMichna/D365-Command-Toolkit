/** The bar as the app would draw it in the chosen situation. */
import { useState } from "react";
import type { Loadable } from "../../app/ribbonStore";
import type { BarControl } from "../../core/ribbon/appBar";
import type { BarLocation } from "../../core/ribbon/location";
import type { PreviewButton, Situation } from "../../core/ribbon/preview";
import { reasonText } from "../ribbonText";
import { useMessages, type Messages } from "../i18n";
import { useMeasuredOverflow } from "../useMeasuredOverflow";
import { useUnderOpener } from "../useUnderOpener";
import type { ChainState, Selection } from "../workspace";
import { ButtonIcon } from "./ButtonIcon";
import { Icon } from "./Icon";
import { LoadState } from "./LoadState";

export const situationsAt = (location: BarLocation): [Situation, ...Situation[]] =>
    location === "form"
        ? [
              { location, record: "existing" },
              { location, record: "new" },
              { location, record: "inactive" },
          ]
        : [
              { location, selectedRows: 0 },
              { location, selectedRows: 1 },
              { location, selectedRows: 3 },
          ];

const situationName = (situation: Situation, m: Messages["preview"]) =>
    situation.location === "form" ? m.records[situation.record] : m.rows(situation.selectedRows);

interface Props {
    loading: Loadable<unknown>;
    buttons: PreviewButton[];
    /** The menus that are open, the outermost first, each with its entries. */
    menus: Array<{ menu: BarControl; entries: PreviewButton[] }>;
    /** Null until the own ribbon is there. */
    chains: ChainState[] | null;
    situation: Situation;
    selection: Selection | null;
    onSituation: (situation: Situation) => void;
    onSelect: (selection: Selection) => void;
    onRetry: () => void;
}

export function PreviewDock({ loading, buttons, menus, chains, situation, selection, onSituation, onSelect, onRetry }: Props) {
    const m = useMessages();
    const [expanded, setExpanded] = useState(false);
    const { ref, hidden: overflow } = useMeasuredOverflow<HTMLDivElement>(buttons);
    const visible = buttons.filter((button) => button.visibility.visible);
    const ownIds = new Set(chains?.map(({ chain }) => chain.button.id));
    const others = buttons.filter((button) => !button.visibility.visible && !ownIds.has(button.control.id)).length;
    const ownHidden = chains?.filter(({ status }) => status === "hidden" || status === "missing") ?? [];
    /** The menus with own entries. */
    const withOwn = new Set(chains?.flatMap(({ chain }) => chain.menus.map((menu) => menu.id)));
    const menuRef = useUnderOpener<HTMLDivElement>();
    const entry = ({ id, label, icon, menu }: BarControl) => (
        <button
            key={id}
            type="button"
            className={ownIds.has(id) || withOwn.has(id) ? "own" : undefined}
            aria-pressed={selection?.button === id}
            aria-expanded={menu ? menus.some((open) => open.menu.id === id) : undefined}
            onClick={() => onSelect({ button: id })}
        >
            <ButtonIcon icon={icon} />
            {label}
            {menu && <Icon name="down" size={12} />}
        </button>
    );
    return (
        <section className="panel dock" aria-label={m.preview.title}>
            <div className="dock-head">
                <h2>{m.preview.title}</h2>
                <div className="segments" role="group" aria-label={m.preview.situation}>
                    {situationsAt(situation.location).map((each) => {
                        const name = situationName(each, m.preview);
                        return (
                            <button key={name} type="button" aria-pressed={name === situationName(situation, m.preview)} onClick={() => onSituation(each)}>
                                {name}
                            </button>
                        );
                    })}
                </div>
                <span className="secondary">{m.preview.hint}</span>
            </div>
            <LoadState of={loading} onRetry={onRetry} />
            {loading.status === "ready" && (
                <>
                    <div className={expanded ? "bar expanded" : "bar"}>
                        <div className="bar-buttons" ref={ref} role="group" aria-label={m.preview.bar}>
                            {visible.map(({ control }) => entry(control))}
                        </div>
                        {overflow > 0 && (
                            <button type="button" className="bar-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                                {expanded ? m.preview.less : m.preview.more(overflow)}
                            </button>
                        )}
                    </div>
                    {menus.length > 0 && (
                        <div className="open-menus" ref={menuRef}>
                            {menus.map(({ menu, entries }) => {
                                const shown = entries.filter(({ visibility }) => visibility.visible);
                                return (
                                    <div key={menu.id} className="open-menu" role="group" aria-label={m.preview.menu(menu.label)}>
                                        {shown.map(({ control }) => entry(control))}
                                        {!shown.length && <span>{menu.menu?.length ? m.preview.noOptions : m.chain.filledByApp}</span>}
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
