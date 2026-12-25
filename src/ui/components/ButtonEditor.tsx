/** What the user can change at an own button. Every change is a step of its own that can be undone. */
import type { ButtonText, TextAttribute, TextField as Field } from "../../core/ribbon/editing";
import { iconOf, type ButtonIcon as IconReference } from "../../core/ribbon/icon";
import type { Place } from "../../core/ribbon/placing";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import type { ButtonPlace } from "../workspace";
import { ButtonIcon } from "./ButtonIcon";
import { Icon, type IconName } from "./Icon";
import { TextField } from "./TextField";

export const TEXT_ATTRIBUTES = ["LabelText", "ToolTipTitle", "ToolTipDescription"] as const satisfies TextAttribute[];

interface Props {
    texts: Array<{ attribute: TextAttribute; values: ButtonText[] }>;
    /** Null when it cannot be moved: the bar does not have it, or it takes the place of another button. */
    place: ButtonPlace | null;
    isMenu: boolean;
    onText: (field: Field, value: string, isTyping: boolean) => void;
    /** What the ribbon calls the icon. Null for none. */
    image: string | null;
    onChangeIcon: () => void;
    onMove: (place: Place) => void;
    /** The user has just added the button. */
    isFresh: boolean;
    /** The button stands where another one was. */
    replaces: boolean;
    /** Null while it cannot be deleted. */
    onDelete: (() => void) | null;
}

export function ButtonEditor({ texts, place, isMenu, isFresh, replaces, image, onText, onChangeIcon, onMove, onDelete }: Props) {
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
                                onType={(value) => onText({ attribute, language }, value, true)}
                                onChange={(value) => onText({ attribute, language }, value, false)}
                            />
                        );
                    }),
                )}
                <IconField icon={iconOf(image ?? "")} name={image} onChange={onChangeIcon} />
                {place && <PlaceField place={place} onMove={onMove} />}
            </div>
            {replaces && <p className="hint">{m.replacesHint}</p>}
            {place?.inMenu && (
                <button
                    type="button"
                    className="button"
                    onClick={(event) => {
                        focusAround(event);
                        if (place.inMenu) onMove({ beside: place.inMenu.opener.id, side: "after" });
                    }}
                >
                    <Icon name="toBar" />
                    {m.toBar}
                </button>
            )}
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
                {isMenu ? m.deleteMenu : place?.inMenu ? m.deleteEntry : m.delete}
            </button>
        </>
    );
}

/** @param name What the ribbon calls the icon. Null for none. */
export function IconField({ icon, name, onChange }: { icon: IconReference; name: string | null; onChange: () => void }) {
    const { iconPicker: m } = useMessages();
    return (
        <div className="icon-field">
            <span className="label">{m.icon}</span>
            <ButtonIcon icon={icon} />
            <span className="technical">{name === null ? m.none : icon.kind === "webResource" ? icon.name : name}</span>
            <button
                type="button"
                className="button"
                aria-label={m.title}
                onClick={(event) => {
                    focusAround(event);
                    onChange();
                }}
            >
                {m.change}
            </button>
        </div>
    );
}

function PlaceField({ place: { position, before, after, inMenu }, onMove }: { place: ButtonPlace; onMove: Props["onMove"] }) {
    const { details: m } = useMessages();
    // An arrow that has nowhere to go keeps the focus, unlike a disabled button.
    const arrow = (name: string, icon: IconName, place: Place | undefined) => (
        <button type="button" className="button" aria-label={name} title={name} aria-disabled={!place} onClick={() => place && onMove(place)}>
            <Icon name={icon} />
        </button>
    );
    const toBefore = before && ({ beside: before.id, side: "before" } as const);
    const toAfter = after && ({ beside: after.id, side: "after" } as const);
    const title = inMenu ? m.placeInMenu : m.place;
    const inBar = before ? m.placeAfter(position, before.label) : m.placeFirst;
    return (
        <div role="group" aria-label={title}>
            <span className="label">{title}</span>
            <div className="place">
                {inMenu ? arrow(m.up, "up", toBefore) : arrow(m.toTheLeft, "left", toBefore)}
                <span>{inMenu ? m.placeOf(position, inMenu.count) : inBar}</span>
                {inMenu ? arrow(m.down, "down", toAfter) : arrow(m.toTheRight, "right", toAfter)}
            </div>
        </div>
    );
}
