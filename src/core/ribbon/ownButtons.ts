/** The buttons inside a table's own ribbon, the way a user thinks of them. */
import type { XmlElement } from "../xml/xml";
import { locationOf, type BarLocation } from "./location";
import type { OwnRibbon } from "./ownRibbon";

export interface OwnButton {
    id: string;
    label: string;
    command: string;
    /** Null for a place this tool has no bar for. */
    location: BarLocation | null;
    /** The position among its neighbours; smaller numbers come first. Null when the ribbon names none. */
    sequence: number | null;
}

const CONTROLS = new Set(["Button", "ToggleButton", "FlyoutAnchor", "SplitButton"]);

const elementsOf = (element: XmlElement) => element.children.filter((child) => child.kind === "element");

/** The controls of an added element, which may be a whole group. The entries of a menu belong to their button. */
const controlsIn = (element: XmlElement): XmlElement[] => (CONTROLS.has(element.name) ? [element] : elementsOf(element).flatMap(controlsIn));

/** The first title of every label. */
function labelTexts(ribbon: OwnRibbon): Map<string, string> {
    const titleOf = (label: XmlElement) => elementsOf(label).flatMap(elementsOf)[0]?.attributes.description;
    return new Map(ribbon.parts.filter((part) => part.xml.name === "LocLabel").map((part) => [part.id, titleOf(part.xml) ?? part.id]));
}

export function ownButtons(ribbon: OwnRibbon): OwnButton[] {
    const labels = labelTexts(ribbon);
    const readable = (text: string) => labels.get(text.replace(/^\$LocLabels:/, "")) ?? text;
    return ribbon.parts
        .filter((part) => part.xml.name === "CustomAction")
        .flatMap(({ xml }) =>
            controlsIn(xml).map(({ attributes }) => ({
                id: attributes.Id ?? "",
                label: readable(attributes.LabelText ?? attributes.Id ?? ""),
                command: attributes.Command ?? "",
                location: locationOf(xml.attributes.Location ?? ""),
                sequence: attributes.Sequence === undefined ? null : Number(attributes.Sequence),
            })),
        )
        .sort((a, b) => (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id));
}
