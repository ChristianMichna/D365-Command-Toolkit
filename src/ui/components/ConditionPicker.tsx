/** Lets the user choose a condition: a new one, or one of the other buttons in the bar. */
import type { Condition } from "../../core/ribbon/conditions";
import { FORM_STATE_DEMANDS, type Demand } from "../../core/ribbon/conditionEditing";
import type { BarLocation } from "../../core/ribbon/location";
import type { Offer, offersFor } from "../../core/ribbon/offers";
import { useMessages } from "../i18n";
import { conditionText } from "../ribbonText";
import { DoneButton, Panel } from "./Details";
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

/** What a new condition can ask for at each place, and what it begins with. */
const newDemands = (location: BarLocation, table: string): Demand[] => [
    location === "form" ? FORM_STATE_DEMANDS.saved : { kind: "selection", minimum: 1, maximum: 1 },
    { kind: "privilege", privilege: "Write", table },
];

interface Props {
    button: string;
    location: BarLocation;
    table: string;
    offers: ReturnType<typeof offersFor>;
    onNew: (demand: Demand) => void;
    onTake: (condition: Condition) => void;
    onDone: () => void;
}

export function ConditionPicker({ button, location, table, offers, onNew, onTake, onDone }: Props) {
    const { conditionPicker: m } = useMessages();
    const groups = [
        { title: m.own, entries: offers.own },
        { title: m.microsofts, entries: offers.microsofts },
    ].filter(({ entries }) => entries.length);
    return (
        <Panel kicker={m.kicker(button)} title={m.title}>
            <section className="offers" aria-label={m.new}>
                <span className="label">{m.new}</span>
                {newDemands(location, table).map((demand) => (
                    <button
                        key={demand.kind}
                        type="button"
                        className="condition offer"
                        onClick={(event) => {
                            focusAround(event);
                            onNew(demand);
                        }}
                    >
                        <Icon name="plus" />
                        <span className="row-text wrap">
                            <span>{m.kinds[demand.kind].title}</span>
                            <span className="secondary">{m.kinds[demand.kind].hint}</span>
                        </span>
                    </button>
                ))}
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
