/** What the user can change at an own button. Every change is a step of its own that can be undone. */
import { useRef } from "react";
import type { ButtonText, Place, TextAttribute } from "../../core/ribbon/editing";
import { useMessages } from "../i18n";
import type { placeIn } from "../workspace";
import { Icon } from "./Icon";

export const TEXT_ATTRIBUTES = ["LabelText", "ToolTipTitle", "ToolTipDescription"] as const satisfies TextAttribute[];

/** Takes a text over with Enter or when the user goes on elsewhere, so that a word is one step and not every letter. */
function TextField({ name, value, required, onChange }: { name: string; value: string; required: boolean; onChange: (value: string) => void }) {
    const input = useRef<HTMLInputElement>(null);
    const reset = () => {
        if (input.current) input.current.value = value;
    };
    const commit = (text: string) => {
        if (required && !text.trim()) reset();
        else if (text !== value) onChange(text);
    };
    return (
        <label>
            <span className="label">{name}</span>
            <input
                ref={input}
                // Undo brings another text.
                key={value}
                className="field"
                defaultValue={value}
                onBlur={(event) => commit(event.target.value)}
                onKeyDown={(event) => {
                    if (event.key === "Enter") commit(event.currentTarget.value);
                    if (event.key === "Escape") reset();
                }}
            />
        </label>
    );
}

interface Props {
    texts: Array<{ attribute: TextAttribute; values: ButtonText[] }>;
    /** Null when it cannot be moved: the bar does not have it, or it takes the place of another button. */
    place: ReturnType<typeof placeIn>;
    onText: (text: { attribute: TextAttribute; language: string | null }, value: string) => void;
    onMove: (place: Place) => void;
    /** Null while it cannot be deleted. */
    onDelete: (() => void) | null;
}

export function ButtonEditor({ texts, place, onText, onMove, onDelete }: Props) {
    const { details: m } = useMessages();
    return (
        <>
            <div className="editor">
                {texts.flatMap(({ attribute, values }) =>
                    values.map(({ language, text }) => {
                        const name = m.texts[attribute];
                        return (
                            <TextField
                                key={`${attribute}|${language}`}
                                name={language !== null && values.length > 1 ? m.inLanguage(name, language) : name}
                                value={text}
                                required={attribute === "LabelText"}
                                onChange={(value) => onText({ attribute, language }, value)}
                            />
                        );
                    }),
                )}
                {place && <PlaceField place={place} onMove={onMove} />}
            </div>
            <button type="button" className="button" disabled={!onDelete} onClick={() => onDelete?.()}>
                <Icon name="trash" />
                {m.delete}
            </button>
        </>
    );
}

function PlaceField({ place: { position, before, after }, onMove }: { place: NonNullable<Props["place"]>; onMove: Props["onMove"] }) {
    const { details: m } = useMessages();
    const arrow = (name: string, icon: "left" | "right", place: Place | undefined) => (
        <button type="button" className="button" aria-label={name} title={name} disabled={!place} onClick={() => place && onMove(place)}>
            <Icon name={icon} />
        </button>
    );
    return (
        <div role="group" aria-label={m.place}>
            <span className="label">{m.place}</span>
            <div className="place">
                {arrow(m.toTheLeft, "left", before && { beside: before.id, side: "before" })}
                <span>{before ? m.placeAfter(position, before.label) : m.placeFirst}</span>
                {arrow(m.toTheRight, "right", after && { beside: after.id, side: "after" })}
            </div>
        </div>
    );
}
