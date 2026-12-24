/** The buttons inside a table's own ribbon, the way a user thinks of them. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { labelIdOf } from "./conditions";
import { iconOf, type ButtonIcon } from "./icon";
import { locationOf, type BarLocation } from "./location";
import type { OwnRibbon } from "./ownRibbon";

export interface OwnButton {
    id: string;
    /** The id of the CustomAction that adds it. */
    action: string;
    /** The first title of its label. A text of Microsoft ("$Resources:…") stays as it is stored. */
    label: string;
    icon: ButtonIcon;
    /** Null for a control that runs nothing itself, e.g. one that only opens a menu. */
    command: string | null;
    /** Null when its place does not lead to a form, view or subgrid. */
    location: BarLocation | null;
    /** The position among its neighbours; smaller numbers come first. Null when the ribbon names none. */
    sequence: number | null;
    /** The labels of its entries, or null for a control without a menu. The app may fill a menu later, so it can be empty. */
    menu: string[] | null;
}

/** Every control the ribbon schema knows. */
export const CONTROLS = new Set([
    "Button",
    "ToggleButton",
    "FlyoutAnchor",
    "SplitButton",
    "MRUSplitButton",
    "GalleryButton",
    "CheckBox",
    "ColorPicker",
    "ComboBox",
    "DropDown",
    "InsertTable",
    "Label",
    "Spinner",
    "TextBox",
]);

/** The controls of an added element, which may be a whole group. The entries of a menu belong to their button. */
export const controlsIn = (element: XmlElement): XmlElement[] => (CONTROLS.has(element.name) ? [element] : elementsOf(element).flatMap(controlsIn));

/** The first title of every label, whatever its language. */
function labelTexts(ribbon: OwnRibbon): Map<string, string> {
    const titleOf = (label: XmlElement) => elementsOf(label).flatMap(elementsOf)[0]?.attributes.description;
    return new Map(ribbon.parts.filter((part) => part.xml.name === "LocLabel").map((part) => [part.id, titleOf(part.xml) ?? part.id]));
}

/** Finds the bar of a place. A button may sit in an own group, whose id says nothing; then the place of that group counts. */
export function locationFinder(actions: XmlElement[]): (place: string) => BarLocation | null {
    const placeOf = new Map(
        actions.flatMap((action) =>
            withDescendants(action).flatMap(({ attributes }) => (attributes.Id ? [[attributes.Id, action.attributes.Location ?? ""]] : [])),
        ),
    );
    const find = (place: string, seen: string[]): BarLocation | null => {
        const known = locationOf(place);
        const parent = placeOf.get(place.replace(/\._children$/, ""));
        if (known || parent === undefined || seen.includes(parent)) return known;
        return find(parent, [...seen, parent]);
    };
    return (place) => find(place, [place]);
}

export function ownButtons(ribbon: OwnRibbon): OwnButton[] {
    const labels = labelTexts(ribbon);
    const readable = (text: string) => labels.get(labelIdOf(text) ?? "") ?? text;
    const labelOf = ({ attributes }: XmlElement) => readable(attributes.LabelText ?? attributes.Id ?? "");
    const actions = ribbon.parts.map((part) => part.xml).filter((xml) => xml.name === "CustomAction");
    const locationAt = locationFinder(actions);
    // The app finds a command whatever its case. From here on it has the spelling of its definition.
    const definedCommands = new Map(ribbon.parts.flatMap(({ id, xml }) => (xml.name === "CommandDefinition" ? [[id.toLowerCase(), id]] : [])));
    const commandOf = ({ Command: name }: XmlElement["attributes"]) => (name === undefined ? null : (definedCommands.get(name.toLowerCase()) ?? name));
    return actions
        .flatMap((action) =>
            controlsIn(action).map((control) => {
                const { attributes } = control;
                const entries = elementsOf(control).flatMap(controlsIn);
                return {
                    id: attributes.Id ?? "",
                    action: action.attributes.Id ?? "",
                    label: labelOf(control),
                    icon: iconOf(attributes.ModernImage),
                    command: commandOf(attributes),
                    location: locationAt(action.attributes.Location ?? ""),
                    sequence: attributes.Sequence === undefined ? null : Number(attributes.Sequence),
                    menu: entries.length || control.name === "FlyoutAnchor" ? entries.map(labelOf) : null,
                };
            }),
        )
        .sort((a, b) => (a.sequence ?? Number.MAX_SAFE_INTEGER) - (b.sequence ?? Number.MAX_SAFE_INTEGER) || a.id.localeCompare(b.id));
}
