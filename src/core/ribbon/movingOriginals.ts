/**
 * Moves buttons of Microsoft and of installed solutions. For that the ribbon hides the original and writes the button once more at the new
 * place, with the same id and everything else as it was. From then on it can change like an own one, while Microsoft's changes to the original
 * no longer arrive.
 */
import { element, elementsOf, type XmlElement } from "../xml/xml";
import { entriesIn, everyControl, everyList, type AppBar, type BarControl } from "./appBar";
import { hide, placesOfHides, showAgain } from "./hiding";
import { locationOf, sameBar } from "./location";
import { ENTRIES, ownButtons, type OwnButton } from "./ownButtons";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { addedTo, moveButton, takenOut, type Place } from "./placing";
import { referenceKey, referencesIn } from "./references";
import { attributesOf, mapInside, newId, withAttribute, withoutUnused, type ButtonName } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

/** The action that writes a button in its own place, as the tool does for another icon and other tools for every change. */
const inPlaceOf = ({ parts }: OwnRibbon, id: string): RibbonPart | undefined =>
    parts.find(({ xml }) => {
        const [button, ...others] = xml.name === "CustomAction" ? elementsOf(xml).flatMap(elementsOf) : [];
        return xml.attributes.Location === id && button?.attributes.Id === id && !others.length;
    });

/** The buttons of Microsoft this ribbon has moved: it hides the originals and has buttons with the same ids. */
export function movedOriginals(ribbon: OwnRibbon): Set<string> {
    const hidden = new Set(placesOfHides(ribbon));
    return new Set(ownButtons(ribbon).flatMap(({ id, list }) => (list !== null && hidden.has(id) ? [id] : [])));
}

/**
 * The buttons of Microsoft in own actions: the moved ones, and what has come along in their menus.
 * @param surroundings Null as long as nobody can tell the entries apart that the user has added.
 */
export function takenOriginals(ribbon: OwnRibbon, surroundings: Surroundings | null): Set<string> {
    const moved = movedOriginals(ribbon);
    const buttons = ownButtons(ribbon);
    const actions = new Set(buttons.flatMap(({ id, action }) => (moved.has(id) ? [action] : [])));
    const isOfOthers = (id: string) => !surroundings || surroundings.has(referenceKey({ what: "place", id }));
    return new Set(buttons.flatMap(({ id, action, isInline }) => (moved.has(id) || (isInline && actions.has(action) && isOfOthers(id)) ? [id] : [])));
}

/** Writes buttons of Microsoft the way this ribbon has to, a menu with its entries. Null for one that nobody can write. */
function writer(ribbon: OwnRibbon, bar: AppBar): (control: BarControl) => XmlElement | null {
    // Own buttons that get into a list by actions of their own find it again by its id.
    const added = new Set(ownButtons(ribbon).flatMap(({ id, list, location }) => (list !== null && sameBar(location, bar.location) ? [id] : [])));
    const write = (control: BarControl): XmlElement | null => {
        const [given] = elementsOf(inPlaceOf(ribbon, control.id)?.xml ?? element("", {})).flatMap(elementsOf);
        if (given) return given;
        if (!control.written) return null;
        const lists = new Map<string, XmlElement[]>();
        for (const { id, controls } of control.menu ?? []) {
            const entries = controls.filter((entry) => !entry.isHidden && !added.has(entry.id)).map(write);
            const known = entries.filter((entry) => entry !== null);
            if (known.length < entries.length) return null;
            lists.set(id, known);
        }
        return mapInside(control.written, (each) => (each.name === "Controls" ? { ...each, children: lists.get(each.attributes.Id ?? "") ?? [] } : each));
    };
    // Nobody can change the ones at the very top.
    const isMovable = ({ id, isHidden }: BarControl) => !isHidden && !added.has(id) && bar.location !== "top" && sameBar(locationOf(id), bar.location);
    return (control) => (isMovable(control) ? write(control) : null);
}

/** A button the user can move. One of Microsoft has no action of its own yet. */
export type Movable = Pick<OwnButton, "id" | "canBeEntry"> & { action: string | null };

/** The buttons of a bar that can move, by their ids. */
export function movableIn(ribbon: OwnRibbon, bar: AppBar): Map<string, Movable> {
    const own = ownButtons(ribbon).filter(({ list, location }) => list !== null && sameBar(location, bar.location));
    const write = writer(ribbon, bar);
    const originals = everyControl(bar).flatMap((control): Movable[] => {
        const copy = write(control);
        return copy ? [{ id: control.id, action: null, canBeEntry: ENTRIES.has(copy.name) }] : [];
    });
    return new Map([...own, ...originals].map((button) => [button.id, button]));
}

const withEntries = (control: BarControl): BarControl[] => [control, ...entriesIn(control).flatMap(withEntries)];

interface Base {
    /** Null while the bar is not there. */
    barOf: (ribbon: OwnRibbon) => AppBar | null;
    published: OwnRibbon;
    /** The one of the publisher of the solution. */
    prefix: string;
    surroundings: Surroundings | null;
}

/** Hides a button of Microsoft and writes it into the same list. Null when the tool cannot. */
function takenOver(ribbon: OwnRibbon, id: string, { barOf, published, prefix, surroundings }: Base): { ribbon: OwnRibbon; button: ButtonName } | null {
    const bar = barOf(ribbon);
    const list = bar && everyList(bar).find(({ controls }) => controls.some((control) => control.id === id));
    const control = list?.controls.find((each) => each.id === id);
    const copy = bar && control && writer(ribbon, bar)(control);
    if (!list || !copy) return null;
    const before = inPlaceOf(ribbon, id);
    const inCopy = new Set(withEntries(control).flatMap((each) => inPlaceOf(ribbon, each.id) ?? []));
    const rest = hide({ ...ribbon, parts: ribbon.parts.filter((part) => !inCopy.has(part)) }, published, id, prefix, surroundings);
    // The actions that put something into the menu stay as they are when this one comes first.
    const lists = new Set(control.menu?.map((each) => `${each.id}._children`));
    const later = rest.parts.flatMap(({ xml }) =>
        xml.name === "CustomAction" && lists.has(xml.attributes.Location ?? "") ? [Number(xml.attributes.Sequence)] : [],
    );
    const Sequence = before?.xml.attributes.Sequence ?? String(Math.min(100, ...later.map((sequence) => sequence - 1)));
    const action = before?.id ?? newId(ribbon, `${prefix}.${id}.Moved`, surroundings);
    const xml = element("CustomAction", { Id: action, Location: `${list.id}._children`, Sequence }, [element("CommandUIDefinition", {}, [copy])]);
    return { ribbon: { ...rest, parts: [...rest.parts, { id: action, xml }] }, button: { id, action } };
}

const orderIn = (bar: AppBar | null) => JSON.stringify(bar && everyList(bar).map(({ id, controls }) => [id, controls.map((control) => control.id)]));

/** Moves an own button, or one of Microsoft. Returns the same ribbon when it cannot stand there, or does already. */
export function moveAny(ribbon: OwnRibbon, { id, action }: Omit<Movable, "canBeEntry">, place: Place, base: Base): OwnRibbon {
    const own = ownButtons(ribbon).find((button) => button.id === id && button.action === action);
    if (own && own.list !== null) return moveButton(ribbon, base.barOf(ribbon), own, place, base.surroundings);
    const taken = takenOver(ribbon, id, base);
    if (!taken) return ribbon;
    const moved = moveButton(taken.ribbon, base.barOf(taken.ribbon), taken.button, place, base.surroundings);
    return moved === taken.ribbon || orderIn(base.barOf(moved)) === orderIn(base.barOf(ribbon)) ? ribbon : moved;
}

/** Gives own buttons that only made room their published numbers back, as long as everything stays in its place. */
function withOldNumbers(ribbon: OwnRibbon, { barOf, published }: Pick<Base, "barOf" | "published">): OwnRibbon {
    const old = new Map(ownButtons(published).map((button) => [`${button.action} ${button.id}`, attributesOf(published, button).Sequence]));
    const renumbered = ownButtons(ribbon).reduce((draft, button) => {
        const Sequence = old.get(`${button.action} ${button.id}`);
        return Sequence === undefined ? draft : withAttribute(draft, button, "Sequence", Sequence);
    }, ribbon);
    const bar = barOf(renumbered);
    return bar && orderIn(bar) === orderIn(barOf(ribbon)) ? renumbered : ribbon;
}

/**
 * Takes the own version of a button of Microsoft away. What the user has put into its menu stays in the one of Microsoft.
 * @param isShown Whether the original comes back. Otherwise it stays hidden for everybody.
 */
export function withoutOwnVersion(
    ribbon: OwnRibbon,
    { id, action }: ButtonName,
    isShown: boolean,
    { surroundings, ...base }: Pick<Base, "barOf" | "published"> & { surroundings: Surroundings },
): OwnRibbon {
    const originals = takenOriginals(ribbon, surroundings);
    const inCopy = ownButtons(ribbon).filter((button) => button.action === action);
    const lists = inCopy.filter((button) => originals.has(button.id)).flatMap(({ menu }) => menu ?? []);
    const ofUser = inCopy.filter((button) => !originals.has(button.id));
    const kept = ofUser.reduce(
        (draft, button) => (button.list !== null && lists.includes(button.list) ? addedTo(draft, button.list, button, surroundings) : draft),
        ribbon,
    );
    const taken = takenOut(kept, { id, action });
    if (!taken) return ribbon;
    const rest = withoutUnused(taken.rest, referencesIn(taken.control), surroundings);
    return withOldNumbers(isShown ? showAgain(rest, id) : rest, base);
}
