/** The buttons inside a table's own ribbon, the way a user thinks of them. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import type { ModernFacts } from "./appBar";
import { labelIdOf } from "./conditions";
import { iconOf, type ButtonIcon } from "./icon";
import { locationOf, modernPlace, sameBar, type BarLocation } from "./location";
import { sortedIn } from "./barOrder";
import { APP, MODERN, OFF_COLUMNS, ROW_NAME, rowNameOf } from "./modernParts";
import type { OwnRibbon } from "./ownRibbon";
import { placeOf } from "./references";

export interface OwnButton {
    id: string;
    /** The id of the CustomAction that adds it. */
    action: string;
    /** The title of its label in the wanted language, or else the first one. A text of Microsoft ("$Resources:…") stays as it is stored. */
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
    /** Missing for a button of the ribbon. */
    modern?: ModernFacts & {
        /** What the running app calls it on the page. A button of the ribbon has its id there. */
        nameInApp: string;
    };
    /** A modern command somebody has switched off, so that the app does not show it. */
    isOff?: true;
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
export const ENTRIES = new Set(["Button", "ToggleButton", "FlyoutAnchor", "ColorPicker", "InsertTable"]);

type Standing = Pick<OwnButton, "list" | "isInline"> & { control: XmlElement };

/** The controls an action adds: a single one, or a whole group or menu with everything in it. */
function controlsIn(action: XmlElement): Standing[] {
    const inside = (parent: XmlElement, list: string | null, isInline: boolean): Standing[] =>
        elementsOf(parent).flatMap((element) => {
            if (element.name === "Controls") return inside(element, element.attributes.Id ?? null, true);
            if (!CONTROLS.has(element.name)) return inside(element, list, isInline);
            return [{ control: element, list, isInline }, ...inside(element, null, true)];
        });
    return inside(action, action.attributes.Location?.endsWith("._children") ? placeOf(action) : null, false);
}

/** The lists for the entries of a menu, without the ones of the menus in it. Nothing can be put into one without an id. */
const menuLists = (control: XmlElement): string[] =>
    elementsOf(control).flatMap((element) => (element.name === "Controls" ? (element.attributes.Id ?? []) : menuLists(element)));

/** Every label in the wanted language, or by its first title where that is missing. */
function labelTexts(ribbon: OwnRibbon, language?: string): Map<string, string> {
    const titleOf = (label: XmlElement) => {
        const titles = elementsOf(label)
            .flatMap(elementsOf)
            .map(({ attributes }) => attributes);
        return (titles.find((title) => title.languagecode === language && title.description) ?? titles[0])?.description;
    };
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
    const all: OwnButton[] = [];
    const menusWith = (list: string | null, { location }: OwnButton) =>
        all.filter(({ menu, location: other }) => list !== null && menu?.includes(list) && sameBar(other, location));
    for (const button of buttons) all.push({ ...button, menu: button.menu && [...new Set(button.menu)].filter((list) => !menusWith(list, button).length) });
    const isInCircle = (button: OwnButton, inside: OwnButton[] = []): boolean =>
        inside.includes(button) || menusWith(button.list, button).some((menu) => isInCircle(menu, [...inside, button]));
    return all.map((button) => (isInCircle(button) ? { ...button, list: null } : button));
}

/**
 * Every own button and menu entry, in the order Dataverse works them off.
 * @param language The one for the labels, where they have it.
 */
export function ownButtons(ribbon: OwnRibbon, language?: string): OwnButton[] {
    const labels = labelTexts(ribbon, language);
    const readable = (text: string) => labels.get(labelIdOf(text) ?? "") ?? text;
    const labelOf = ({ attributes }: XmlElement) => readable(attributes.LabelText ?? attributes.Id ?? "");
    const actions = ribbon.parts.map((part) => part.xml).filter((xml) => xml.name === "CustomAction");
    const locationAt = locationFinder(actions);
    // The app finds a command whatever its case. From here on it has the spelling of its definition.
    const definedCommands = new Map(ribbon.parts.flatMap(({ id, xml }) => (xml.name === "CommandDefinition" ? [[id.toLowerCase(), id]] : [])));
    const commandOf = ({ Command: name }: XmlElement["attributes"]) => (name === undefined ? null : (definedCommands.get(name.toLowerCase()) ?? name));
    const inOrder = [...actions].sort((a, b) => Number(a.attributes.Sequence) - Number(b.attributes.Sequence));
    const buttons = inOrder.flatMap((action) => {
        const controls = controlsIn(action);
        const outermost = controls[0]?.control;
        return controls.map(({ control, list, isInline }) => {
            const { attributes } = control;
            const lists = menuLists(control);
            const isModern = action.attributes[MODERN] !== undefined;
            const location = isModern
                ? locationOf(modernPlace(Number(action.attributes.location), 0))
                : // A moved button of Microsoft tells its bar where the place does not, as in a group of an installed solution.
                  (locationAt(action.attributes.Location ?? "") ?? locationOf(outermost?.attributes.Id ?? ""));
            return {
                id: attributes.Id ?? "",
                action: action.attributes.Id ?? "",
                label: labelOf(control),
                icon: iconOf(attributes.ModernImage, { isModern, isAtTop: location === "top" }),
                command: commandOf(attributes),
                location,
                sequence: attributes.Sequence === undefined ? null : Number(attributes.Sequence),
                list,
                isInline,
                menu: lists.length || control.name === "FlyoutAnchor" ? lists : null,
                canBeEntry: ENTRIES.has(control.name),
                ...(isModern && { modern: { app: attributes[APP.name] ?? null, nameInApp: attributes[ROW_NAME] ?? rowNameOf(attributes.Id ?? "") } }),
                ...(isModern && OFF_COLUMNS.some((column) => attributes[column]) && { isOff: true as const }),
            };
        });
    });
    return withAppOfMenu(withoutCircles(buttons));
}

/** The app shows an entry where it shows the menu. */
function withAppOfMenu(buttons: OwnButton[]): OwnButton[] {
    const appOf = ({ modern, list }: OwnButton): string | null => {
        const menu = list === null ? undefined : buttons.find((each) => each.menu?.includes(list));
        return modern?.app ?? (menu ? appOf(menu) : null);
    };
    return buttons.map((button) => (button.modern ? { ...button, modern: { ...button.modern, app: appOf(button) } } : button));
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
