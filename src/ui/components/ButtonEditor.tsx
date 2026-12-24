/** What the user can change at an own button. Every change is a step of its own that can be undone. */
import type { ButtonText, Place, TextAttribute } from "../../core/ribbon/editing";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import type { placeIn } from "../workspace";
import { Icon } from "./Icon";
import { TextField } from "./TextField";

export const TEXT_ATTRIBUTES = ["LabelText", "ToolTipTitle", "ToolTipDescription"] as const satisfies TextAttribute[];

interface Props {
    texts: Array<{ attribute: TextAttribute; values: ButtonText[] }>;
    /** Null when it cannot be moved: the bar does not have it, or it takes the place of another button. */
    place: ReturnType<typeof placeIn>;
    onText: (text: { attribute: TextAttribute; language: string | null }, value: string) => void;
    onMove: (place: Place) => void;
    /** The user has just added the button. */
    isFresh: boolean;
    /** The button stands where another one was. */
    replaces: boolean;
    /** Null while it cannot be deleted. */
    onDelete: (() => void) | null;
}

export function ButtonEditor({ texts, place, isFresh, replaces, onText, onMove, onDelete }: Props) {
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
                                isFresh={isFresh && attribute === "LabelText"}
                                onChange={(value) => onText({ attribute, language }, value)}
                            />
                        );
                    }),
                )}
                {place && <PlaceField place={place} onMove={onMove} />}
            </div>
            {replaces && <p className="hint">{m.replacesHint}</p>}
            <button
                type="button"
                className="button"
                disabled={!onDelete}
                onClick={(event) => {
                    focusAround(event);
                    onDelete?.();
                }}
            >
                <Icon name="trash" />
                {m.delete}
            </button>
        </>
    );
}

function PlaceField({ place: { position, before, after }, onMove }: { place: NonNullable<Props["place"]>; onMove: Props["onMove"] }) {
    const { details: m } = useMessages();
    // An arrow that has nowhere to go keeps the focus, unlike a disabled button.
    const arrow = (name: string, icon: "left" | "right", place: Place | undefined) => (
        <button type="button" className="button" aria-label={name} title={name} aria-disabled={!place} onClick={() => place && onMove(place)}>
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
