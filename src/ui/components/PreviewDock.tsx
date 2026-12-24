/** The bar as the app would draw it in the chosen situation. */
import { useState } from "react";
import type { Loadable } from "../../app/ribbonStore";
import type { BarLocation } from "../../core/ribbon/location";
import type { PreviewButton, Situation } from "../../core/ribbon/preview";
import { reasonText } from "../conditionText";
import { useMessages, type Messages } from "../i18n";
import { useMeasuredOverflow } from "../useMeasuredOverflow";
import type { Selection } from "../workspace";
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
    ownIds: ReadonlySet<string> | null;
    situation: Situation;
    selection: Selection | null;
    onSituation: (situation: Situation) => void;
    onSelect: (selection: Selection) => void;
    onRetry: () => void;
}

export function PreviewDock({ loading, buttons, ownIds, situation, selection, onSituation, onSelect, onRetry }: Props) {
    const m = useMessages();
    const [expanded, setExpanded] = useState(false);
    const { ref, hidden: overflow } = useMeasuredOverflow<HTMLDivElement>(buttons);
    const visible = buttons.filter((button) => button.visibility.visible);
    const missing = buttons.filter((button) => !button.visibility.visible);
    const ownMissing = missing.filter((button) => ownIds?.has(button.control.id));
    const others = missing.length - ownMissing.length;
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
                            {visible.map(({ control: { id, label } }) => (
                                <button
                                    key={id}
                                    type="button"
                                    className={ownIds?.has(id) ? "own" : undefined}
                                    aria-pressed={selection?.button === id}
                                    onClick={() => onSelect({ button: id })}
                                >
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
                    {ownIds && (
                        <div className="not-visible">
                            <span className="secondary">
                                {m.preview.notVisible} {!ownMissing.length && m.preview.nothingHidden}
                            </span>
                            {ownMissing.map(({ control: { id, label }, visibility }) => {
                                const reason = visibility.visible ? "" : reasonText(visibility.reason, m);
                                return (
                                    <button key={id} type="button" className="chip" title={reason} onClick={() => onSelect({ button: id })}>
                                        <strong>{label}</strong> <span>{reason}</span>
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
