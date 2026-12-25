/**
 * Another icon for a button of Microsoft or an installed solution. For that the ribbon writes the button once more, in its own place and
 * with everything else as it was. For the user it stays the button of Microsoft.
 */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { labelIdOf } from "./conditions";
import { imageOf, setImage } from "./editing";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { placeOf } from "./references";
import { newId, type ButtonName } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

/** A button whose icon can change. One of Microsoft has no action of its own. */
export type IconOwner = Omit<ButtonName, "action"> & { action: string | null };

/** How the ids of the parts end that this tool makes. */
const ENDING = ".Icon";
const TEXTS = ["LabelText", "ToolTipTitle", "ToolTipDescription"];

/** The id of the button a part only gives another icon, or null for every other part. */
export function restyledBy({ id, xml }: RibbonPart, { parts }: OwnRibbon): string | null {
    if (xml.name !== "CustomAction") return null;
    const [button, ...others] = elementsOf(xml).flatMap(elementsOf);
    if (!button || others.length || button.name !== "Button" || button.attributes.Id !== placeOf(xml)) return null;
    // With a text or a command of the ribbon it is more than another icon.
    const isOwn = (kind: string, id: string | null | undefined) => parts.some((part) => part.xml.name === kind && part.id === id);
    // A text that is written into the button may be an own one, unless this tool has made the part.
    const isOfOthers = (text = "") => !text || (text.startsWith("$") ? !isOwn("LocLabel", labelIdOf(text)) : id.endsWith(ENDING));
    if (!TEXTS.every((name) => isOfOthers(button.attributes[name])) || isOwn("CommandDefinition", button.attributes.Command)) return null;
    return button.attributes.Id;
}

const partFor = (ribbon: OwnRibbon, id: string) => ribbon.parts.find((part) => restyledBy(part, ribbon) === id);

/** The buttons that only have another icon. */
export const restyledIn = (ribbon: OwnRibbon): Set<string> => new Set(ribbon.parts.flatMap((part) => restyledBy(part, ribbon) ?? []));

/** The icon the ribbon gives a button, or null without one. */
export function givenImage(ribbon: OwnRibbon, { id, action }: IconOwner): string | null {
    if (action !== null) return imageOf(ribbon, { id, action });
    const part = partFor(ribbon, id);
    return part ? imageOf(ribbon, { id, action: part.id }) : null;
}

/** The button has its own icon again. */
export const withoutRestyling = (ribbon: OwnRibbon, id: string): OwnRibbon => ({
    ...ribbon,
    parts: ribbon.parts.filter((part) => restyledBy(part, ribbon) !== id),
});

/**
 * @param published What it says about the button already comes back.
 * @param written The attributes Microsoft writes the button with, as far as they are known.
 * @param prefix The one of the publisher of the solution.
 */
export function restyle(
    ribbon: OwnRibbon,
    published: OwnRibbon,
    { id, written }: { id: string; written?: XmlElement["attributes"] },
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

/** The button a changed part gives another icon. Only for a part no own button needs. */
export const restyledId = (xml: XmlElement): string | null =>
    xml.name === "CustomAction" ? (withDescendants(xml).find(({ name }) => name === "Button")?.attributes.Id ?? null) : null;
