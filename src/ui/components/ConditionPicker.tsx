/** Offers the conditions of the other buttons in the bar. */
import type { Condition } from "../../core/ribbon/conditions";
import type { Offer, offersFor } from "../../core/ribbon/offers";
import { useMessages } from "../i18n";
import { conditionText } from "../ribbonText";
import { Panel } from "./Details";
import { focusAround } from "../focusAround";
import { Icon } from "./Icon";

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
    offers: ReturnType<typeof offersFor>;
    onTake: (condition: Condition) => void;
    onDone: () => void;
}

export function ConditionPicker({ button, offers, onTake, onDone }: Props) {
    const { conditionPicker: m } = useMessages();
    const groups = [
        { title: m.own, entries: offers.own },
        { title: m.microsofts, entries: offers.microsofts },
    ].filter(({ entries }) => entries.length);
    return (
        <Panel kicker={m.kicker(button)} title={m.title}>
            <p className="hint">{groups.length ? m.hint : m.nothing}</p>
            {groups.map(({ title, entries }) => (
                <section key={title} className="offers" aria-label={title}>
                    <span className="label">{title}</span>
                    {entries.map((offer) => (
                        <OfferButton key={`${offer.condition.type}:${offer.condition.id}`} offer={offer} onTake={() => onTake(offer.condition)} />
                    ))}
                </section>
            ))}
            <button type="button" className="button" onClick={onDone}>
                {m.done}
            </button>
        </Panel>
    );
}
