/**
 * Another icon for a button of Microsoft or an installed solution. For that the ribbon writes the button once more, in its own place and
 * with everything else as it was. For the user it stays the button of Microsoft.
 */
import { elementsOf, type XmlElement } from "../xml/xml";
import { imageOf, setImage } from "./editing";
import type { OwnRibbon } from "./ownRibbon";
import { newId, type ButtonName } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

/** A button whose icon can change. One of Microsoft has no action of its own, but the attributes it is written with, as far as they are known. */
export type IconOwner = Omit<ButtonName, "action"> & { action: string | null; written?: XmlElement["attributes"] };

/** How the id of a part goes on that this tool makes, behind the prefix of the publisher and the id of the button. */
const ENDING = ".Icon";

/**
 * The id of the button a part only gives another icon, or null for every other part. Only the parts of this tool do: what other tools
 * write in the place of a button may differ in more than that.
 */
export function restyledBy(xml: XmlElement): string | null {
    const [button, ...others] = xml.name === "CustomAction" ? elementsOf(xml).flatMap(elementsOf) : [];
    const id = button?.attributes.Id;
    if (!id || others.length || button.name !== "Button" || xml.attributes.Location !== id) return null;
    const [, number] = (xml.attributes.Id ?? "").split(`.${id}${ENDING}`);
    return number !== undefined && /^(\.\d+)?$/.test(number) ? id : null;
}

const partFor = (ribbon: OwnRibbon, id: string) => ribbon.parts.find((part) => restyledBy(part.xml) === id);

/** Tells of a button in the ribbon whether it is one of Microsoft that only has another icon. */
export function isRestyledIn(ribbon: OwnRibbon): (button: ButtonName) => boolean {
    const actions = new Set(ribbon.parts.flatMap(({ id, xml }) => (restyledBy(xml) === null ? [] : [id])));
    return ({ action }) => actions.has(action);
}

/** The icon the ribbon gives a button, or null without one. */
export function givenImage(ribbon: OwnRibbon, { id, action }: IconOwner): string | null {
    if (action !== null) return imageOf(ribbon, { id, action });
    const part = partFor(ribbon, id);
    return part ? imageOf(ribbon, { id, action: part.id }) : null;
}

/** The button has its own icon again. */
export const withoutRestyling = (ribbon: OwnRibbon, id: string): OwnRibbon => ({
    ...ribbon,
    parts: ribbon.parts.filter((part) => restyledBy(part.xml) !== id),
});

/**
 * @param published What it says about the button already comes back.
 * @param prefix The one of the publisher of the solution.
 */
export function restyle(
    ribbon: OwnRibbon,
    published: OwnRibbon,
    { id, written }: Pick<IconOwner, "id" | "written">,
    image: string,
    prefix: string,
    surroundings: Surroundings | null,
): OwnRibbon {
    if (written?.ModernImage === image) return withoutRestyling(ribbon, id);
    const current = partFor(ribbon, id);
    if (current) return setImage(ribbon, { id, action: current.id }, image);
    const before = partFor(published, id);
    if (before) return setImage({ ...ribbon, parts: [...ribbon.parts, before] }, { id, action: before.id }, image);
    if (!written) return ribbon;
    const action = newId(ribbon, `${prefix}.${id}${ENDING}`, surroundings);
    const inside = (name: string, child: XmlElement): XmlElement => ({ kind: "element", name, attributes: {}, children: [child] });
    const button: XmlElement = { kind: "element", name: "Button", attributes: { ...written, Id: id, ModernImage: image }, children: [] };
    const xml: XmlElement = {
        ...inside("CustomAction", inside("CommandUIDefinition", button)),
        attributes: { Id: action, Location: id, Sequence: written.Sequence ?? "10" },
    };
    return { ...ribbon, parts: [...ribbon.parts, { id: action, xml }] };
}
