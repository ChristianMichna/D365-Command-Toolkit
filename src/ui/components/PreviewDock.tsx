/** The bar as the app would draw it in the chosen situation. */
import { useState } from "react";
import type { Loadable } from "../../app/ribbonStore";
import type { BarLocation } from "../../core/ribbon/location";
import type { PreviewButton, Situation } from "../../core/ribbon/preview";
import { reasonText } from "../conditionText";
import { useMessages, type Messages } from "../i18n";
import { useMeasuredOverflow } from "../useMeasuredOverflow";
import type { ChainState, Selection } from "../workspace";
import { ButtonIcon } from "./ButtonIcon";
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
    /** Null until the own ribbon is there. */
    chains: ChainState[] | null;
    situation: Situation;
    selection: Selection | null;
    onSituation: (situation: Situation) => void;
    onSelect: (selection: Selection) => void;
    onRetry: () => void;
}

export function PreviewDock({ loading, buttons, chains, situation, selection, onSituation, onSelect, onRetry }: Props) {
    const m = useMessages();
    const [expanded, setExpanded] = useState(false);
    const { ref, hidden: overflow } = useMeasuredOverflow<HTMLDivElement>(buttons);
    const visible = buttons.filter((button) => button.visibility.visible);
    const ownIds = new Set(chains?.map(({ chain }) => chain.button.id));
    const others = buttons.filter((button) => !button.visibility.visible && !ownIds.has(button.control.id)).length;
    const ownHidden = chains?.filter(({ status }) => status === "hidden" || status === "missing") ?? [];
    const inMenus = chains?.filter(({ status, chain }) => status === "visible" && chain.menus.length > 0) ?? [];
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
                            {visible.map(({ control: { id, label, icon } }) => (
                                <button
                                    key={id}
                                    type="button"
                                    className={ownIds.has(id) ? "own" : undefined}
                                    aria-pressed={selection?.button === id}
                                    onClick={() => onSelect({ button: id })}
                                >
                                    <ButtonIcon icon={icon} />
                                    {label}
                                </button>
                            ))}
                        </div>
                        {overflow > 0 && (
                            <button type="button" className="bar-more" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
                                {expanded ? m.preview.less : m.preview.more(overflow)}
                            </button>
                        )}
                    </div>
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
                            {inMenus.length > 0 && <span className="secondary">{m.preview.inMenus}</span>}
                            {inMenus.map(({ chain: { button, menus } }) => (
                                <button key={button.id} type="button" className="chip in-menu" onClick={() => onSelect({ button: button.id })}>
                                    <strong>{button.label}</strong> <span>{m.chain.inMenu(menus.map((menu) => menu.label).join(" › "))}</span>
                                </button>
                            ))}
                        </div>
                    )}
                </>
            )}
        </section>
    );
}
