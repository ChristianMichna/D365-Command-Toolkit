/** Hides buttons and menu entries of Microsoft or an installed solution for everybody, and shows them again. */
import { withDescendants, type XmlElement } from "../xml/xml";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { placeOf, TABLE_NAME } from "./references";
import { restyledBy, withoutRestyling } from "./restyling";
import { newId } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

/** The place a part hides, or null for a part that hides nothing. */
export const hiddenPlace = ({ xml }: Pick<RibbonPart, "xml">, table: string): string | null =>
    xml.name === "HideCustomAction" ? placeOf(xml).replaceAll(TABLE_NAME, table) : null;

/** Every place the parts of a ribbon hide, also those of buttons that have only been moved. */
export const placesOfHides = (ribbon: OwnRibbon): string[] => ribbon.parts.flatMap((part) => hiddenPlace(part, ribbon.table) ?? []);

/**
 * What a ribbon hides. Hiding something of its own has no effect: a button or a group of Microsoft that is hidden and added again with the
 * same id has only been moved.
 */
export function hiddenPlaces(ribbon: OwnRibbon): Set<string> {
    const places = new Set(placesOfHides(ribbon));
    const added = ribbon.parts.flatMap(({ xml }) => (xml.name === "CustomAction" ? withDescendants(xml) : []));
    for (const { attributes } of added) places.delete(attributes.Id ?? "");
    return places;
}

/** The places of Microsoft that do not show what they are for: hidden, also by a move, or taken by a button of this ribbon. */
export function coveredPlaces(ribbon: OwnRibbon): Set<string> {
    const taken = ribbon.parts.flatMap(({ xml }) => {
        const isTaking = xml.name === "CustomAction" && !xml.attributes.Location?.endsWith("._children") && restyledBy(xml) === null;
        return isTaking ? [placeOf(xml).replaceAll(TABLE_NAME, ribbon.table)] : [];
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
    if (hiddenPlaces(rest).has(id)) return rest;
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
