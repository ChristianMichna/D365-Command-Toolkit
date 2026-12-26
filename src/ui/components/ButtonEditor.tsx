/** What the user can change at an own button. Every change is a step of its own that can be undone. */
import { iconName, iconOf, type ButtonIcon as IconReference } from "../../core/ribbon/icon";
import type { Place } from "../../core/ribbon/placing";
import { focusAround } from "../focusAround";
import { useMessages } from "../i18n";
import type { ButtonPlace, Selection } from "../workspace";
import { AppField, type AppChoice } from "./AppField";
import { ButtonIcon } from "./ButtonIcon";
import { Icon, type IconName } from "./Icon";
import { TextsField, type TextsProps } from "./TextsField";

interface Props extends TextsProps {
    /** Null when it cannot be moved: the bar does not have it, or it takes the place of another button. */
    place: ButtonPlace | null;
    /** The bar is the one at the very top. */
    isAtTop: boolean;
    /** Null when nobody can choose which apps show it, or not any more. */
    appChoice: AppChoice | null;
    isMenu: boolean;
    /** What the ribbon calls the icon. Null for none. */
    image: string | null;
    /** Null for a button without a menu, and while nothing can be added. */
    onAddEntry: (() => void) | null;
    onChangeIcon: () => void;
    /** The arrow the user has just used, while the button was not an own one yet. */
    movedTo: Selection["movedTo"];
    onMove: (place: Place) => void;
    /** The button stands where another one was. */
    replaces: boolean;
    /** Brings the original back, for a button of Microsoft this ribbon has moved. Null for others. */
    onRestore: (() => void) | null;
    /** What the user has changed stays then, because the button only goes back into its menu. */
    keepsChanges: boolean;
    /** One of Microsoft, also an entry that has come along with its menu. It can only be hidden. */
    isTaken: boolean;
    /** The name of the bar an entry belongs to that has to stay in its menu. */
    home: string | null;
    /** Null while it cannot be deleted. */
    onDelete: (() => void) | null;
}

export function ButtonEditor({
    place,
    isAtTop,
    appChoice,
    isMenu,
    replaces,
    image,
    onAddEntry,
    onChangeIcon,
    movedTo,
    onMove,
    onRestore,
    keepsChanges,
    isTaken,
    home,
    onDelete,
    ...texts
}: Props) {
    const { details: m, chain } = useMessages();
    return (
        <>
            {onAddEntry && (
                <button type="button" className="button dashed" onClick={onAddEntry}>
                    <Icon name="plus" />
                    {chain.newEntry}
                </button>
            )}
            {onRestore && (
                <>
                    <p className="hint">{m.ownVersion}</p>
                    <button
                        type="button"
                        className="button"
                        onClick={(event) => {
                            focusAround(event);
                            onRestore();
                        }}
                    >
                        <Icon name="undo" />
                        {keepsChanges ? m.backToMenu : m.restore}
                    </button>
                    {keepsChanges && <p className="hint">{m.keepsChanges}</p>}
                </>
            )}
            <div className="editor">
                <TextsField {...texts} />
                <IconField icon={iconOf(image ?? "", { isModern: texts.isModern, isAtTop })} name={image} onChange={onChangeIcon} />
                {place && <PlaceField place={place} first={isAtTop ? m.firstAtTop : undefined} movedTo={movedTo} onMove={onMove} />}
                {appChoice && <AppField {...appChoice} />}
            </div>
            {replaces && <p className="hint">{m.replacesHint}</p>}
            {home && <p className="hint">{m.bound(home)}</p>}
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
                <Icon name={isTaken ? "hidden" : "trash"} />
                {isTaken ? m.hide : isMenu ? m.deleteMenu : place?.inMenu ? m.deleteEntry : m.delete}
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
            <span className="technical">{name === null ? m.none : icon.kind === "webResource" ? icon.name : iconName(name)}</span>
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

/** Where a button stands, with an arrow for each side. */
export function PlaceField({
    place: { position, before, toBefore, toAfter, inMenu },
    first,
    movedTo,
    onMove,
}: {
    place: ButtonPlace;
    first?: string;
    /** The arrow that has the focus from the start. */
    movedTo?: Selection["movedTo"];
    onMove: Props["onMove"];
}) {
    const { details: m } = useMessages();
    // An arrow that has nowhere to go keeps the focus, unlike a disabled button.
    const arrow = (name: string, icon: IconName, side: Selection["movedTo"], place: Place | undefined) => (
        <button
            type="button"
            className="button"
            aria-label={name}
            title={name}
            aria-disabled={!place}
            autoFocus={side === movedTo}
            onClick={() => place && onMove(place)}
        >
            <Icon name={icon} />
        </button>
    );
    const back = toBefore && ({ beside: toBefore.id, side: "before" } as const);
    const forth = toAfter && ({ beside: toAfter.id, side: "after" } as const);
    const title = inMenu ? m.placeInMenu : m.place;
    const inBar = before ? m.placeAfter(position, before.label) : (first ?? m.placeFirst);
    return (
        <div role="group" aria-label={title}>
            <span className="label">{title}</span>
            <div className="mover">
                {inMenu ? arrow(m.up, "up", "before", back) : arrow(m.toTheLeft, "left", "before", back)}
                <span>{inMenu ? m.placeOf(position, inMenu.count) : inBar}</span>
                {inMenu ? arrow(m.down, "down", "after", forth) : arrow(m.toTheRight, "right", "after", forth)}
            </div>
        </div>
    );
}
