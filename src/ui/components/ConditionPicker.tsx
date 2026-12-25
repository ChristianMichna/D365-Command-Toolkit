/** Lets the user choose a condition: a new one, or one of the other buttons in the bar. */
import { useState } from "react";
import type { Condition } from "../../core/ribbon/conditions";
import type { SingleDemand } from "../../core/ribbon/conditionEditing";
import type { Offer, offersFor } from "../../core/ribbon/offers";
import { useFeature } from "../features";
import { useMessages } from "../i18n";
import { conditionText } from "../ribbonText";
import { FeatureHint } from "./FeatureHint";
import { DoneButton, Panel } from "./Details";
import { focusAround } from "../focusAround";
import { Icon } from "./Icon";
import { KINDS, NewDemand, type Asking, type Sources } from "./NewDemand";

export function OfferButton({ offer: { condition, usedBy }, onTake }: { offer: Offer; onTake: () => void }) {
    const m = useMessages();
    const { text, kind } = conditionText(condition, m);
    return (
        <button
            type="button"
            className="condition offer"
            title={condition.id}
            onClick={(event) => {
                focusAround(event);
                onTake();
            }}
        >
            <Icon name="plus" />
            <span className="row-text wrap">
                <span>{text}</span>
                <span className="secondary">
                    {kind}, {m.conditionPicker.usedBy(usedBy)}
                </span>
            </span>
        </button>
    );
}

interface Props {
    button: string;
    /** Whether the button has a condition that a new one could stand beside with an "or". */
    canJoin: boolean;
    offers: ReturnType<typeof offersFor>;
    sources: Sources;
    onNew: (demand: SingleDemand) => void;
    onTake: (condition: Condition) => void;
    onDone: () => void;
}

export function ConditionPicker({ button, canJoin, offers, sources, onNew, onTake, onDone }: Props) {
    const [asking, setAsking] = useState<Asking | null>(null);
    const { conditionPicker: m } = useMessages();
    const canCombine = useFeature("combining");
    const groups = [
        { title: m.own, entries: offers.own },
        { title: m.microsofts, entries: offers.microsofts },
    ].filter(({ entries }) => entries.length && !asking);
    return (
        <Panel kicker={m.kicker(button)} title={asking ? m.kinds[asking].title : m.title}>
            {canJoin && !asking && (canCombine ? <p className="hint">{m.allMustHold}</p> : <FeatureHint feature="combining" text={m.allMustHoldSimple} />)}
            <section className="offers" aria-label={m.new}>
                {!asking && <span className="label">{m.new}</span>}
                <NewDemand kinds={KINDS[sources.location]} sources={sources} onAsk={setAsking} onNew={onNew} />
            </section>
            {groups.length > 0 && <p className="hint">{m.hint}</p>}
            {groups.map(({ title, entries }) => (
                <section key={title} className="offers" aria-label={title}>
                    <span className="label">{title}</span>
                    {entries.map((offer) => (
                        <OfferButton key={`${offer.condition.type}:${offer.condition.id}`} offer={offer} onTake={() => onTake(offer.condition)} />
                    ))}
                </section>
            ))}
            <DoneButton onDone={onDone} />
        </Panel>
    );
}
