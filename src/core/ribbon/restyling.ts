/**
 * Another icon for a button of Microsoft or an installed solution. For that the ribbon writes the button once more, in its own place and
 * with everything else as it was. For the user it stays the button of Microsoft.
 */
import { elementsOf, type XmlElement } from "../xml/xml";
import { labelIdOf } from "./conditions";
import { imageOf, setImage } from "./editing";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { newId, type ButtonName } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

/** A button whose icon can change. One of Microsoft has no action of its own, but the attributes it is written with, as far as they are known. */
export type IconOwner = Omit<ButtonName, "action"> & { action: string | null; written?: XmlElement["attributes"] };

/** How the ids of the parts go on that this tool makes, behind the prefix of the publisher and the id of the button. */
const ENDING = ".Icon";
const TEXTS = ["LabelText", "ToolTipTitle", "ToolTipDescription", "Alt"];

/** What a part of this tool consists of. Whatever other tools write in the place of a button may differ in more than the icon. */
function madeHere(xml: XmlElement) {
    const [button, ...others] = xml.name === "CustomAction" ? elementsOf(xml).flatMap(elementsOf) : [];
    const id = button?.attributes.Id;
    if (!id || others.length || button.name !== "Button" || xml.attributes.Location !== id) return null;
    const [prefix = "", number] = (xml.attributes.Id ?? "").split(`.${id}${ENDING}`);
    return number !== undefined && /^(\.\d+)?$/.test(number) ? { id, prefix, button: button.attributes } : null;
}

/** The button of Microsoft a part gives another icon, as far as the part itself tells. */
export const restyledId = (xml: XmlElement): string | null => madeHere(xml)?.id ?? null;

/** The id of the button a part only gives another icon, or null for every other part. */
export function restyledBy({ xml }: RibbonPart, { parts }: OwnRibbon): string | null {
    const made = madeHere(xml);
    if (!made) return null;
    const { id, prefix, button } = made;
    const labels = new Set(parts.flatMap((part) => (part.xml.name === "LocLabel" ? [part.id] : [])));
    // Somebody may have changed more at it since. A command of Microsoft may have an own definition, and the button is still theirs.
    const hasOwnText = TEXTS.some((name) => labels.has(labelIdOf(button[name] ?? "") ?? ""));
    const hasOwnCommand = Boolean(prefix) && button.Command?.toLowerCase().startsWith(`${prefix}.`.toLowerCase());
    return hasOwnText || hasOwnCommand ? null : id;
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
