/** The buttons inside a table's own ribbon, the way a user thinks of them. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { labelIdOf } from "./conditions";
import { iconOf, type ButtonIcon } from "./icon";
import { locationOf, sameBar, type BarLocation } from "./location";
import { sortedIn } from "./barOrder";
import type { OwnRibbon } from "./ownRibbon";
import { placeOf } from "./references";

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
    /** The id of the group or menu list it stands in. Null for one that takes the place of another control. */
    list: string | null;
    /** Whether it is written into that list. The others get there by an action of their own. */
    isInline: boolean;
    /** The ids of the lists for its entries, or null for a control without a menu. The app fills a menu without any by itself. */
    menu: string[] | null;
    /** Whether it may stand in a menu. */
    canBeEntry: boolean;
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

/** The ones the ribbon schema allows in a menu. */
const ENTRIES = new Set(["Button", "ToggleButton", "FlyoutAnchor", "ColorPicker", "InsertTable"]);

type Standing = Pick<OwnButton, "list" | "isInline"> & { control: XmlElement };

/** The controls an action adds: a single one, or a whole group or menu with everything in it. */
export function controlsIn(action: XmlElement): Standing[] {
    const inside = (parent: XmlElement, list: string | null, isInline: boolean): Standing[] =>
        elementsOf(parent).flatMap((element) => {
            if (element.name === "Controls") return inside(element, element.attributes.Id ?? null, true);
            if (!CONTROLS.has(element.name)) return inside(element, list, isInline);
            return [{ control: element, list, isInline }, ...inside(element, null, true)];
        });
    return inside(action, action.attributes.Location?.endsWith("._children") ? placeOf(action) : null, false);
}

/** The lists for the entries of a menu, without the ones of the menus in it. */
const menuLists = (control: XmlElement): string[] =>
    elementsOf(control).flatMap((element) => (element.name === "Controls" ? [element.attributes.Id ?? ""] : menuLists(element)));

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

/**
 * Dataverse stores a ribbon that uses the id of a list twice, or puts a menu into itself. The list belongs to the first menu, and what
 * stands in itself stands nowhere, so that whoever goes through the menus comes to an end. The check names what is wrong.
 */
function withoutCircles(buttons: OwnButton[]): OwnButton[] {
    const taken = new Set<string>();
    const all = buttons.map((button) => {
        const free = button.menu?.filter((list) => !taken.has(`${button.location} ${list}`)) ?? null;
        for (const list of free ?? []) taken.add(`${button.location} ${list}`);
        return { ...button, menu: free };
    });
    const isInCircle = (button: OwnButton) => {
        const seen = new Set<OwnButton>();
        let around: OwnButton | undefined = button;
        while (around && !seen.has(around)) {
            seen.add(around);
            const { list, location }: OwnButton = around;
            around = list === null ? undefined : all.find((each) => each.menu?.includes(list) && sameBar(each.location, location));
        }
        return around !== undefined;
    };
    return all.map((button) => (isInCircle(button) ? { ...button, list: null } : button));
}

/** Every own button and menu entry, in the order Dataverse works them off. */
export function ownButtons(ribbon: OwnRibbon): OwnButton[] {
    const labels = labelTexts(ribbon);
    const readable = (text: string) => labels.get(labelIdOf(text) ?? "") ?? text;
    const labelOf = ({ attributes }: XmlElement) => readable(attributes.LabelText ?? attributes.Id ?? "");
    const actions = ribbon.parts.map((part) => part.xml).filter((xml) => xml.name === "CustomAction");
    const locationAt = locationFinder(actions);
    // The app finds a command whatever its case. From here on it has the spelling of its definition.
    const definedCommands = new Map(ribbon.parts.flatMap(({ id, xml }) => (xml.name === "CommandDefinition" ? [[id.toLowerCase(), id]] : [])));
    const commandOf = ({ Command: name }: XmlElement["attributes"]) => (name === undefined ? null : (definedCommands.get(name.toLowerCase()) ?? name));
    const inOrder = [...actions].sort((a, b) => Number(a.attributes.Sequence) - Number(b.attributes.Sequence));
    const buttons = inOrder.flatMap((action) =>
        controlsIn(action).map(({ control, list, isInline }) => {
            const { attributes } = control;
            const lists = menuLists(control);
            return {
                id: attributes.Id ?? "",
                action: action.attributes.Id ?? "",
                label: labelOf(control),
                icon: iconOf(attributes.ModernImage),
                command: commandOf(attributes),
                location: locationAt(action.attributes.Location ?? ""),
                sequence: attributes.Sequence === undefined ? null : Number(attributes.Sequence),
                list,
                isInline,
                menu: lists.length || control.name === "FlyoutAnchor" ? lists : null,
                canBeEntry: ENTRIES.has(control.name),
            };
        }),
    );
    return withoutCircles(buttons);
}

/**
 * The own entries of a list in the order of the app: those written into it keep theirs whatever their numbers, the others find
 * their place among them. Measured on a real environment.
 * @param buttons Those of one bar.
 */
export function entriesOf(buttons: OwnButton[], list: string): OwnButton[] {
    const inList = buttons.filter((button) => button.list === list);
    return sortedIn(
        inList.filter(({ isInline }) => isInline),
        inList.filter(({ isInline }) => !isInline),
    );
}
