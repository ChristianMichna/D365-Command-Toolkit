/** Lets the user choose a condition: a new one, or one of the other buttons in the bar. */
import { useRef, useState } from "react";
import type { Condition } from "../../core/ribbon/conditions";
import { FORM_STATE_DEMANDS, type Demand } from "../../core/ribbon/conditionEditing";
import type { BarLocation } from "../../core/ribbon/location";
import type { Offer, offersFor } from "../../core/ribbon/offers";
import { useMessages } from "../i18n";
import { conditionText } from "../ribbonText";
import { DoneButton, Panel } from "./Details";
import { focusAround, focusOutside } from "../focusAround";
import { Icon } from "./Icon";
import { ScriptField } from "./ScriptField";
import { ValueField } from "./ValueField";
import type { Sources } from "./ConditionEditor";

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
    form: ["value", "formState", "privilege", "javascript"],
    view: ["selection", "privilege", "javascript"],
    subgrid: ["selection", "privilege", "javascript"],
};

/** These have nothing usual to begin with, so the user chooses first. */
type Asking = "value" | "javascript";

/** What a new condition begins with. */
function firstDemand(kind: Exclude<Demand["kind"], Asking>, table: string): Demand {
    switch (kind) {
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
    table: string;
    offers: ReturnType<typeof offersFor>;
    sources: Sources;
    onNew: (demand: Demand) => void;
    onTake: (condition: Condition) => void;
    onDone: () => void;
}

export function ConditionPicker({ button, table, offers, sources, onNew, onTake, onDone }: Props) {
    const { location, columns, scripts } = sources;
    const [asking, setAsking] = useState<Asking | null>(null);
    const fields = useRef<HTMLDivElement>(null);
    const { conditionPicker: m } = useMessages();
    const groups = [
        { title: m.own, entries: offers.own },
        { title: m.microsofts, entries: offers.microsofts },
    ].filter(({ entries }) => entries.length);
    if (asking) {
        const add = (demand: Demand) => {
            // What has been clicked goes away once the condition is there.
            focusOutside(fields.current);
            onNew(demand);
        };
        return (
            <Panel kicker={m.kicker(button)} title={m.kinds[asking].title}>
                <div ref={fields} className="fields">
                    {asking === "value" ? (
                        <ValueField demand={null} columns={columns} onChange={add} />
                    ) : (
                        <ScriptField demand={null} location={location} scripts={scripts} onChange={add} />
                    )}
                </div>
                <DoneButton onDone={onDone} />
            </Panel>
        );
    }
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
                            if (kind === "value" || kind === "javascript") setAsking(kind);
                            else onNew(firstDemand(kind, table));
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
