/** Lets the user choose a condition: a new one, or one of the other buttons in the bar. */
import { useState } from "react";
import type { Condition } from "../../core/ribbon/conditions";
import { FORM_STATE_DEMANDS, type Demand } from "../../core/ribbon/conditionEditing";
import type { BarLocation } from "../../core/ribbon/location";
import type { Offer, offersFor } from "../../core/ribbon/offers";
import { useMessages } from "../i18n";
import { conditionText } from "../ribbonText";
import { DoneButton, Panel } from "./Details";
import { focusAround } from "../focusAround";
import { Icon } from "./Icon";
import { ValueField, type Columns } from "./ValueField";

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

/** What a new condition can ask for at each place. */
const KINDS: Record<BarLocation, Array<Demand["kind"]>> = {
    form: ["value", "formState", "privilege"],
    view: ["selection", "privilege"],
    subgrid: ["selection", "privilege"],
};

/** What a new condition begins with. Null where the user has to choose first. */
function firstDemand(kind: Demand["kind"], table: string): Demand | null {
    switch (kind) {
        case "value":
            return null;
        case "formState":
            return FORM_STATE_DEMANDS.saved;
        case "selection":
            return { kind, minimum: 1, maximum: 1 };
        case "privilege":
            return { kind, privilege: "Write", table };
    }
}

interface Props {
    button: string;
    location: BarLocation;
    table: string;
    offers: ReturnType<typeof offersFor>;
    columns: Columns;
    onNew: (demand: Demand) => void;
    onTake: (condition: Condition) => void;
    onDone: () => void;
}

export function ConditionPicker({ button, location, table, offers, columns, onNew, onTake, onDone }: Props) {
    const [isAskingForValue, setAskingForValue] = useState(false);
    const { conditionPicker: m } = useMessages();
    const groups = [
        { title: m.own, entries: offers.own },
        { title: m.microsofts, entries: offers.microsofts },
    ].filter(({ entries }) => entries.length);
    if (isAskingForValue)
        return (
            <Panel kicker={m.kicker(button)} title={m.kinds.value.title}>
                <ValueField demand={null} columns={columns.columns} loadColumns={columns.loadColumns} onChange={onNew} />
                <DoneButton onDone={onDone} />
            </Panel>
        );
    return (
        <Panel kicker={m.kicker(button)} title={m.title}>
            <section className="offers" aria-label={m.new}>
                <span className="label">{m.new}</span>
                {KINDS[location].map((kind) => (
                    <button
                        key={kind}
                        type="button"
                        className="condition offer"
                        onClick={(event) => {
                            focusAround(event);
                            const demand = firstDemand(kind, table);
                            if (demand) onNew(demand);
                            else setAskingForValue(true);
                        }}
                    >
                        <Icon name="plus" />
                        <span className="row-text wrap">
                            <span>{m.kinds[kind].title}</span>
                            <span className="secondary">{m.kinds[kind].hint}</span>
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
