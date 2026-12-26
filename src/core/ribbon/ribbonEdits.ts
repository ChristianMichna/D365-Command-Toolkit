/** The steps every change of a ribbon is made of. Each returns a new ribbon and leaves the old one as it is. */
import { withDescendants, type XmlElement } from "../xml/xml";
import { CONTROLS, type OwnButton } from "./ownButtons";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { definitionsIn, referenceKey, referencesIn, type Reference } from "./references";
import { isOfOthersToo, type Surroundings } from "./surroundings";

/** The same id may be in the view and in the subgrid, so the action is needed too. */
export type ButtonName = Pick<OwnButton, "id" | "action">;

export const element = (name: string, attributes: Record<string, string>, children: XmlElement[] = []): XmlElement => ({
    kind: "element",
    name,
    attributes,
    children,
});

export const isActionOf =
    ({ action }: ButtonName) =>
    ({ id, xml }: RibbonPart) =>
        xml.name === "CustomAction" && id === action;

export const attributesOf = ({ parts }: OwnRibbon, button: ButtonName) =>
    parts
        .filter(isActionOf(button))
        .flatMap(({ xml }) => withDescendants(xml))
        .find((element) => CONTROLS.has(element.name) && element.attributes.Id === button.id)?.attributes ?? {};

/** Changes every element inside of this one. Null takes it out. */
export function mapInside(element: XmlElement, change: (element: XmlElement) => XmlElement | null): XmlElement {
    const children = element.children.flatMap((child) => (child.kind === "element" ? (change(mapInside(child, change)) ?? []) : child));
    return { ...element, children };
}

export const mapParts = (ribbon: OwnRibbon, change: (part: RibbonPart) => XmlElement): OwnRibbon => ({
    ...ribbon,
    parts: ribbon.parts.map((part) => ({ ...part, xml: change(part) })),
});

/** Changes an attribute of a button. Null takes it away. */
export function withAttribute(ribbon: OwnRibbon, button: ButtonName, name: string, value: string | null): OwnRibbon {
    const inButton = (element: XmlElement) => {
        if (!CONTROLS.has(element.name) || element.attributes.Id !== button.id) return element;
        const attributes = { ...element.attributes, [name]: value ?? "" };
        if (value === null) Reflect.deleteProperty(attributes, name);
        return { ...element, attributes };
    };
    return mapParts(ribbon, (part) => (isActionOf(button)(part) ? mapInside(part.xml, inButton) : part.xml));
}

/**
 * Takes parts out that nothing in the ribbon points to any more, with everything only they needed.
 * @param surroundings What others define or use stays: an own version of a command of Microsoft is there for its buttons. While they are
 * not known, everything stays.
 */
export function withoutUnused(ribbon: OwnRibbon, candidates: Reference[], surroundings: Surroundings | null): OwnRibbon {
    if (!surroundings) return ribbon;
    let { parts } = ribbon;
    const toCheck = [...candidates];
    for (const reference of toCheck) {
        const key = referenceKey(reference);
        if (isOfOthersToo(surroundings, key) || parts.some(({ xml }) => referencesIn(xml).some((each) => referenceKey(each) === key))) continue;
        const isIt = ({ id, xml }: RibbonPart) => xml.name !== "CustomAction" && definitionsIn(id, xml).some((each) => referenceKey(each) === key);
        toCheck.push(...parts.filter(isIt).flatMap(({ xml }) => referencesIn(xml)));
        parts = parts.filter((part) => !isIt(part));
    }
    return { ...ribbon, parts };
}

/** Whether neither this ribbon nor anything around it has an id. Two ids that only differ in their case would be hard to tell apart. */
export function isFree({ parts }: OwnRibbon, id: string, surroundings: Surroundings | null): boolean {
    const isElsewhere = (["command", "enableRule", "displayRule", "place", "label"] as const).some((what) => surroundings?.has(referenceKey({ what, id })));
    const inParts = parts.flatMap((part) => [part, ...definitionsIn(part.id, part.xml)]);
    return !isElsewhere && !inParts.some((each) => each.id.toLowerCase() === id.toLowerCase());
}

/** The wanted id, or one like it when it is taken. */
export function newId(ribbon: OwnRibbon, wanted: string, surroundings: Surroundings | null): string {
    let id = wanted;
    for (let count = 2; !isFree(ribbon, id, surroundings); count++) id = `${wanted}.${count}`;
    return id;
}
