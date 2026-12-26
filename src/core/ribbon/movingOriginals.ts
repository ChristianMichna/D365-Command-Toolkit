/**
 * Own versions of buttons of Microsoft and of installed solutions. The ribbon writes the button once more, with the same id and everything else
 * as it was: in its own place, where it takes the one of the original, or at another place, and then the original is hidden. From then on it can
 * change like an own one, while Microsoft's changes to the original no longer arrive.
 */
import { element, elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { entriesIn, everyControl, everyList, type AppBar, type BarContent, type BarControl, type BarList } from "./appBar";
import { hide, placesOfHides, showAgain } from "./hiding";
import { belongsTo, sameBar, type BarLocation } from "./location";
import { ENTRIES, ownButtons, type OwnButton } from "./ownButtons";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { addedTo, inTime, moveButton, takenOut, type Place } from "./placing";
import { referenceKey, referencesIn } from "./references";
import { attributesOf, isActionOf, mapInside, mapParts, newId, withAttribute, withoutUnused, type ButtonName } from "./ribbonEdits";
import { restyledBy } from "./restyling";
import type { Surroundings } from "./surroundings";

/**
 * The action that writes a button of a bar in its own place, as the tool does for another icon and other tools for every change. An entry of
 * the subgrid with an id of the view has none: that action is the one of the view.
 */
const inPlaceOf = ({ parts }: OwnRibbon, id: string, bar: BarLocation): RibbonPart | undefined =>
    parts.find(({ xml }) => {
        if (!belongsTo(id, bar)) return false;
        const [button, ...others] = xml.name === "CustomAction" ? elementsOf(xml).flatMap(elementsOf) : [];
        return xml.attributes.Location === id && button?.attributes.Id === id && !others.length;
    });

type IsOriginal = (button: Pick<OwnButton, "id" | "action" | "list" | "location" | "isInline">) => boolean;

/**
 * Tells whether an own button is a version of one of Microsoft: it has the same id, and either stands in the place of the original, or the
 * ribbon hides that one in the same bar. One that only gives it another icon is none.
 */
export function ownVersions(ribbon: OwnRibbon): IsOriginal {
    const hidden = new Set(placesOfHides(ribbon));
    // A version in its place stands in the bar its id names. The same id in a menu of another bar says nothing about it.
    const added = new Set(ownButtons(ribbon).flatMap(({ id, list, location }) => (list !== null && belongsTo(id, location) ? [id] : [])));
    const replaced = new Map(ribbon.parts.map(({ id, xml }) => [id, restyledBy(xml) === null ? xml.attributes.Location : undefined]));
    return ({ id, action, list, location }) => (list === null ? replaced.get(action) === id && !added.has(id) : hidden.has(id) && belongsTo(id, location));
}

/**
 * Tells whether an own button is one of Microsoft: a version of one, or an entry that has come along in the version of its menu.
 * @param surroundings Null as long as nobody can tell the entries apart that the user has added.
 */
export function takenOriginals(ribbon: OwnRibbon, surroundings: Surroundings | null): IsOriginal {
    const isVersion = ownVersions(ribbon);
    const actions = new Set(ownButtons(ribbon).flatMap((button) => (isVersion(button) ? [button.action] : [])));
    const isOfOthers = (id: string) => !surroundings || surroundings.has(referenceKey({ what: "place", id }));
    return (button) => isVersion(button) || (button.isInline && actions.has(button.action) && isOfOthers(button.id));
}

/** Whether an entry has to stay in the menu it has come along with, because nothing can hide the original once the menu is back. */
export const isBound = ({ id, location, isInline }: OwnButton) => isInline && !belongsTo(id, location);

/** Writes buttons of Microsoft the way this ribbon has to, a menu with its entries. Null for one that nobody can write. */
function writer(ribbon: OwnRibbon, bar: AppBar): (control: BarControl) => XmlElement | null {
    // Own buttons that get into a list by actions of their own find it again by its id.
    const added = new Set(ownButtons(ribbon).flatMap(({ id, list, location }) => (list !== null && sameBar(location, bar.location) ? [id] : [])));
    const write = (control: BarControl): XmlElement | null => {
        const [given] = elementsOf(inPlaceOf(ribbon, control.id, bar.location)?.xml ?? element("", {})).flatMap(elementsOf);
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
    const isMovable = ({ id, isHidden }: BarControl) => !isHidden && !added.has(id) && bar.location !== "top" && belongsTo(id, bar.location);
    return (control) => (isMovable(control) ? write(control) : null);
}

/** A button the user can move. One of Microsoft has no action of its own yet. */
export type Movable = Pick<OwnButton, "id" | "canBeEntry"> & { action: string | null };

/** The buttons of a bar that can move, by their ids. */
export function movableIn(ribbon: OwnRibbon, bar: AppBar): Map<string, Movable> {
    const own = ownButtons(ribbon).filter((button) => button.list !== null && sameBar(button.location, bar.location) && !isBound(button));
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
    /** How the buttons look that the published ribbon hides, as far as they are known. */
    originals?: BarContent;
}

/**
 * The element of a button of Microsoft with the entries of its menu, and the ribbon without what it has said about them until now. Null when
 * the tool cannot write it.
 */
function copyOf(ribbon: OwnRibbon, id: string, { barOf }: Pick<Base, "barOf">) {
    const bar = barOf(ribbon);
    const list = bar && everyList(bar).find(({ controls }) => controls.some((control) => control.id === id));
    const control = list?.controls.find((each) => each.id === id);
    const copy = bar && control && writer(ribbon, bar)(control);
    if (!list || !copy) return null;
    const before = inPlaceOf(ribbon, id, bar.location);
    const inCopy = new Set(withEntries(control).flatMap((each) => inPlaceOf(ribbon, each.id, bar.location) ?? []));
    const rest = { ...ribbon, parts: ribbon.parts.filter((part) => !inCopy.has(part)) };
    // The actions that put something into the menu stay as they are when this one comes first.
    const lists = new Set(control.menu?.map((each) => `${each.id}._children`));
    const later = rest.parts.flatMap(({ xml }) =>
        xml.name === "CustomAction" && lists.has(xml.attributes.Location ?? "") ? [Number(xml.attributes.Sequence)] : [],
    );
    const first = Math.min(100, ...later.flatMap((sequence) => (sequence > 1 ? [sequence - 1] : [])));
    return { copy, rest, before, list: list.id, sequence: before?.xml.attributes.Sequence ?? String(first) };
}

const actionWith = (Id: string, Location: string, Sequence: string, button: XmlElement): RibbonPart => ({
    id: Id,
    xml: element("CustomAction", { Id, Location, Sequence }, [element("CommandUIDefinition", {}, [button])]),
});

/** Hides a button of Microsoft and writes it into the same list. Null when the tool cannot. */
function takenOver(ribbon: OwnRibbon, id: string, base: Base): { ribbon: OwnRibbon; button: ButtonName } | null {
    const { published, prefix, surroundings } = base;
    const found = copyOf(ribbon, id, base);
    if (!found) return null;
    const rest = hide(found.rest, published, id, prefix, surroundings);
    const action = found.before?.id ?? newId(ribbon, `${prefix}.${id}.Moved`, surroundings);
    const part = actionWith(action, `${found.list}._children`, found.sequence, found.copy);
    return { ribbon: inTime({ ...rest, parts: [...rest.parts, part] }, action), button: { id, action } };
}

/** Lets a button of Microsoft change where it stands. Null when the tool cannot write it, or the ribbon has a version of it already. */
export function withOwnVersion(ribbon: OwnRibbon, id: string, base: Base): OwnRibbon | null {
    const found = copyOf(ribbon, id, base);
    if (!found || (found.before && restyledBy(found.before.xml) === null)) return null;
    const action = newId(ribbon, `${base.prefix}.${id}.Own`, base.surroundings);
    return inTime({ ...found.rest, parts: [...found.rest.parts, actionWith(action, id, found.sequence, found.copy)] }, action);
}

const orderIn = (bar: AppBar | null) => JSON.stringify(bar && everyList(bar).map(({ id, controls }) => [id, controls.map((control) => control.id)]));

/** Moves an own button, or one of Microsoft. Returns the same ribbon when it cannot stand there, or does already. */
export function moveAny(ribbon: OwnRibbon, { id, action }: Omit<Movable, "canBeEntry">, place: Place, base: Base): OwnRibbon {
    const { barOf, published, prefix, surroundings } = base;
    const own = ownButtons(ribbon).find((button) => button.id === id && button.action === action);
    if (own && own.list !== null) {
        if (isBound(own)) return ribbon;
        const moved = moveButton(ribbon, barOf(ribbon), own, place, surroundings);
        const hasLeft = moved !== ribbon && takenOriginals(ribbon, surroundings)(own) && !isInAction(moved, own);
        // It may as well be an entry the user has added, which nothing must hide.
        if (hasLeft && !surroundings) return ribbon;
        // From now on it would stand twice in the app when its menu goes back.
        return hasLeft ? hide(moved, published, id, prefix, surroundings) : moved;
    }
    const taken = takenOver(ribbon, id, base);
    if (!taken) return ribbon;
    const moved = moveButton(taken.ribbon, barOf(taken.ribbon), taken.button, place, surroundings);
    return moved === taken.ribbon || orderIn(barOf(moved)) === orderIn(barOf(ribbon)) ? ribbon : moved;
}

const isInAction = (ribbon: OwnRibbon, { id, action }: ButtonName) => ownButtons(ribbon).some((button) => button.id === id && button.action === action);

/** Where an entry of Microsoft stands in its menu, if this ribbon has an own version of that. Null for any other button, and where nobody knows. */
function placeInMoved(ribbon: OwnRibbon, id: string, { barOf, published, originals, surroundings }: Base): BarList | null {
    const isTaken = takenOriginals(ribbon, surroundings);
    const lists = new Set(ownButtons(ribbon).flatMap((button) => (isTaken(button) && button.id !== id ? (button.menu ?? []) : [])));
    // An entry that is published somewhere else does not tell where it comes from.
    const wasMoved = ownButtons(published).some((button) => button.id === id && button.list !== null && ownVersions(published)(button));
    const bars = [originals, wasMoved ? null : barOf(published)];
    const all = bars.flatMap((bar) => (bar ? everyList(bar) : []));
    return all.find((list) => lists.has(list.id) && list.controls.some((control) => control.id === id)) ?? null;
}

const publishedAs = (id: string, { barOf, published }: Base) => {
    const bar = barOf(published);
    return bar ? everyControl(bar).find((control) => control.id === id) : undefined;
};

/** Whether an entry goes back into the own version of its menu with all its changes, because nobody knows how Microsoft has written it. */
export const keepsChanges = (ribbon: OwnRibbon, { id }: ButtonName, base: Base) => !publishedAs(id, base)?.written && placeInMoved(ribbon, id, base) !== null;

/**
 * Puts an entry of Microsoft back into its menu, of which this ribbon has an own version: the original of the entry is hidden with the original of the
 * menu. Null when nobody knows how the entry is written.
 * @param own Its own version, if there is one. Another bar may have a button with the same id.
 */
function backInMoved(ribbon: OwnRibbon, id: string, own: OwnButton | null, { id: list, controls }: BarList, base: Base): OwnRibbon | null {
    const { barOf, published, prefix, surroundings } = base;
    const bar = barOf(published);
    const control = publishedAs(id, base);
    const written = bar && control?.written ? (own ? control.written : writer(ribbon, bar)(control)) : null;
    if (!own && !written) return null;
    const action = newId(ribbon, `${prefix}.${id}.Moved`, surroundings);
    const xml = element("CustomAction", { Id: action, Location: `${list}._children`, Sequence: "100" }, [
        element("CommandUIDefinition", {}, written ? [written] : []),
    ]);
    const start = own ? ribbon : { ...ribbon, parts: [...ribbon.parts, { id: action, xml }] };
    const ids = controls.map((each) => each.id);
    const isThere = new Set(ownButtons(start).flatMap((button) => (button.list === list ? [button.id] : [])));
    const before = ids
        .slice(0, ids.indexOf(id))
        .filter((each) => isThere.has(each))
        .at(-1);
    const behind = ids.slice(ids.indexOf(id) + 1).find((each) => isThere.has(each));
    const place: Place = before ? { beside: before, side: "after" } : behind ? { beside: behind, side: "before" } : { into: list };
    const back = moveButton(start, barOf(start), own ?? { id, action }, place, surroundings);
    const placed = ownButtons(back).find((button) => button.id === id && button.list === list);
    if (!placed) return null;
    // Whatever the user has changed in the own version goes, as far as Microsoft's is known.
    const isIt = ({ name, attributes }: XmlElement) => name === written?.name && attributes.Id === id;
    const attributes = { ...written?.attributes, ...(placed.sequence !== null && { Sequence: String(placed.sequence) }) };
    const isItsAction = isActionOf(placed);
    const replaced = back.parts.filter(isItsAction).flatMap((part) => withDescendants(part.xml).filter(isIt));
    const asBefore = mapParts(showAgain(back, id), (part) =>
        isItsAction(part) ? mapInside(part.xml, (each) => (isIt(each) ? { ...each, attributes } : each)) : part.xml,
    );
    return withoutUnused(asBefore, replaced.flatMap(referencesIn), surroundings);
}

/**
 * Shows a hidden button of Microsoft again. Null for an entry that can only come back with the original of its menu.
 */
export function shownAgain(ribbon: OwnRibbon, id: string, base: Base): OwnRibbon | null {
    const list = placeInMoved(ribbon, id, base);
    return list ? backInMoved(ribbon, id, null, list, base) : showAgain(ribbon, id);
}

/** Gives the own buttons of the open bar that only made room their published numbers back, as long as everything there stays in its place. */
function withOldNumbers(ribbon: OwnRibbon, { barOf, published }: Pick<Base, "barOf" | "published">): OwnRibbon {
    const open = barOf(ribbon);
    // Not every button tells its bar. In another one nobody would see what happens to the order.
    const lists = new Set(open && everyList(open).flatMap(({ id, modern }) => [id, modern]));
    const old = new Map(ownButtons(published).map((button) => [`${button.action} ${button.id}`, attributesOf(published, button).Sequence]));
    const renumbered = ownButtons(ribbon).reduce((draft, button) => {
        const Sequence = old.get(`${button.action} ${button.id}`);
        return Sequence !== undefined && button.list !== null && lists.has(button.list) ? withAttribute(draft, button, "Sequence", Sequence) : draft;
    }, ribbon);
    const bar = barOf(renumbered);
    return bar && orderIn(bar) === orderIn(open) ? renumbered : ribbon;
}

/**
 * Takes the own version of a button of Microsoft away, or takes an entry out of the own version of its menu. What the user has put into its
 * menu stays in the one of Microsoft.
 * @param isShown Whether the original comes back. Otherwise nobody sees the button any more.
 */
export function withoutOwnVersion(ribbon: OwnRibbon, { id, action }: ButtonName, isShown: boolean, base: Base & { surroundings: Surroundings }): OwnRibbon {
    const { published, prefix, surroundings } = base;
    const own = ownButtons(ribbon).find((button) => button.id === id && button.action === action);
    if (!own || isBound(own)) return ribbon;
    const list = isShown ? placeInMoved(ribbon, id, base) : null;
    if (list) return withOldNumbers(backInMoved(ribbon, id, own, list, base) ?? ribbon, base);
    const copy = takenOut(ribbon, own);
    if (!copy) return ribbon;
    const inCopy = new Set(withDescendants(copy.control).map(({ attributes }) => attributes.Id));
    const buttons = ownButtons(ribbon).filter((button) => button.action === action && inCopy.has(button.id));
    // The original of an entry that has been moved here stays hidden, so its own version is needed.
    const [isVersion, isTaken] = [ownVersions(ribbon), takenOriginals(ribbon, surroundings)];
    const isOriginal = (button: OwnButton) => button.id === id || (isTaken(button) && !isVersion(button));
    const lists = buttons.filter(isOriginal).flatMap(({ menu }) => menu ?? []);
    const kept = buttons.reduce(
        (draft, button) =>
            button.list !== null && !isOriginal(button) && lists.includes(button.list) ? addedTo(draft, button.list, button, surroundings) : draft,
        ribbon,
    );
    const left = takenOut(kept, { id, action }) ?? copy;
    const rest = withoutUnused(left.rest, referencesIn(left.control), surroundings);
    return withOldNumbers(isShown ? showAgain(rest, id) : hide(rest, published, id, prefix, surroundings), base);
}
