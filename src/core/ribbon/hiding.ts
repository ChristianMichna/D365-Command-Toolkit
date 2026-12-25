/** Hides buttons and menu entries of Microsoft or an installed solution for everybody, and shows them again. */
import type { XmlElement } from "../xml/xml";
import { ownButtons } from "./ownButtons";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { placeOf, TABLE_NAME } from "./references";
import { newId } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

/** The place a part hides, or null for a part that hides nothing. */
export const hiddenPlace = ({ xml }: Pick<RibbonPart, "xml">, table: string): string | null =>
    xml.name === "HideCustomAction" ? placeOf(xml).replaceAll(TABLE_NAME, table) : null;

/** Every place the parts of a ribbon hide, also those of buttons that have only been moved. */
export const placesOfHides = (ribbon: OwnRibbon): string[] => ribbon.parts.flatMap((part) => hiddenPlace(part, ribbon.table) ?? []);

/**
 * What a ribbon hides. Hiding an own button has no effect: a button of Microsoft that is hidden and added again with the same id has only
 * been moved.
 */
export function hiddenPlaces(ribbon: OwnRibbon): Set<string> {
    const places = new Set(placesOfHides(ribbon));
    for (const { id } of ownButtons(ribbon)) places.delete(id);
    return places;
}

/** @param prefix The one of the publisher of the solution. */
export function hide(ribbon: OwnRibbon, id: string, prefix: string, surroundings: Surroundings | null): OwnRibbon {
    if (hiddenPlaces(ribbon).has(id)) return ribbon;
    const HideActionId = newId(ribbon, `${prefix}.${id}.Hide`, surroundings);
    const xml: XmlElement = { kind: "element", name: "HideCustomAction", attributes: { HideActionId, Location: id }, children: [] };
    return { ...ribbon, parts: [...ribbon.parts, { id: HideActionId, xml }] };
}

export const showAgain = (ribbon: OwnRibbon, id: string): OwnRibbon => ({
    ...ribbon,
    parts: ribbon.parts.filter((part) => hiddenPlace(part, ribbon.table) !== id),
});
