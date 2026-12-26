/** Hides buttons and menu entries of Microsoft or an installed solution for everybody, and shows them again. */
import { withDescendants, type XmlElement } from "../xml/xml";
import { belongsTo, type BarLocation } from "./location";
import { ownButtons } from "./ownButtons";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { placeOf } from "./references";
import { restyledBy, withoutRestyling } from "./restyling";
import { newId } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";
import { idIn } from "./wholeApp";

/** The place a part hides, or null for a part that hides nothing. */
export const hiddenPlace = ({ xml }: Pick<RibbonPart, "xml">, table: string): string | null =>
    xml.name === "HideCustomAction" ? idIn(table, placeOf(xml)) : null;

/**
 * Every place the parts of a ribbon hide, also those of buttons that have only been moved.
 * @param bar Only the places in there.
 */
export const placesOfHides = (ribbon: OwnRibbon, bar: BarLocation | null = null): string[] =>
    ribbon.parts.flatMap((part) => hiddenPlace(part, ribbon.table) ?? []).filter((place) => belongsTo(place, bar));

/**
 * What a ribbon hides. Hiding something of its own has no effect: a button or a group of Microsoft that is hidden and added again with the
 * same id has only been moved.
 * @param bar Only what is hidden in there.
 */
export function hiddenPlaces(ribbon: OwnRibbon, bar: BarLocation | null = null): Set<string> {
    const places = new Set(placesOfHides(ribbon, bar));
    const added = ribbon.parts.flatMap(({ xml }) => (xml.name === "CustomAction" ? withDescendants(xml) : []));
    const own = ownButtons(ribbon);
    // An entry of the view with the same id is not there because a menu of the subgrid has one.
    const inPlace = new Set(own.flatMap(({ id, location }) => (belongsTo(id, location) ? [id] : [])));
    const elsewhere = new Set(own.flatMap(({ id }) => (inPlace.has(id) ? [] : [id])));
    for (const { attributes } of added) if (!elsewhere.has(attributes.Id ?? "")) places.delete(attributes.Id ?? "");
    return places;
}

/** The places of Microsoft that do not show what they are for: hidden, also by a move, or taken by a button of this ribbon. */
export function coveredPlaces(ribbon: OwnRibbon): Set<string> {
    const taken = ribbon.parts.flatMap(({ xml }) => {
        const isTaking = xml.name === "CustomAction" && !xml.attributes.Location?.endsWith("._children") && restyledBy(xml) === null;
        return isTaking ? [idIn(ribbon.table, placeOf(xml))] : [];
    });
    return new Set([...placesOfHides(ribbon), ...taken]);
}

/**
 * @param published What it hides already comes back as it was.
 * @param prefix The one of the publisher of the solution.
 */
export function hide(ribbon: OwnRibbon, published: OwnRibbon, id: string, prefix: string, surroundings: Surroundings | null): OwnRibbon {
    // Written once more, the button would stay.
    const rest = withoutRestyling(ribbon, id);
    if (placesOfHides(rest).includes(id)) return rest;
    const before = published.parts.filter((part) => hiddenPlace(part, ribbon.table) === id);
    if (before.length) return { ...rest, parts: [...rest.parts, ...before] };
    const HideActionId = newId(ribbon, `${prefix}.${id}.Hide`, surroundings);
    const xml: XmlElement = { kind: "element", name: "HideCustomAction", attributes: { HideActionId, Location: id }, children: [] };
    return { ...rest, parts: [...rest.parts, { id: HideActionId, xml }] };
}

export const showAgain = (ribbon: OwnRibbon, id: string): OwnRibbon => ({
    ...ribbon,
    parts: ribbon.parts.filter((part) => hiddenPlace(part, ribbon.table) !== id),
});
