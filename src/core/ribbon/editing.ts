/** What a user can change at an own button. Every function returns a new ribbon, or the same one when there is nothing to change. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import type { AppBar } from "./appBar";
import { numbersFor, ordersOf } from "./barOrder";
import { labelIdOf } from "./conditions";
import { CONTROLS, type OwnButton } from "./ownButtons";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { definitionsIn, placeOf, referenceKey, referencesIn, type Reference } from "./references";
import type { Surroundings } from "./surroundings";

/** The same id may be in the view and in the subgrid, so the action is needed too. */
export type ButtonName = Pick<OwnButton, "id" | "action">;

export type TextAttribute = "LabelText" | "ToolTipTitle" | "ToolTipDescription";

export interface ButtonText {
    /** The code of the language, e.g. "1033". Null for a text that is written into the button and shows in every language. */
    language: string | null;
    text: string;
}

const isActionOf =
    ({ action }: ButtonName) =>
    ({ id, xml }: RibbonPart) =>
        xml.name === "CustomAction" && id === action;

const attributesOf = ({ parts }: OwnRibbon, button: ButtonName) =>
    parts
        .filter(isActionOf(button))
        .flatMap(({ xml }) => withDescendants(xml))
        .find((element) => CONTROLS.has(element.name) && element.attributes.Id === button.id)?.attributes ?? {};

/** Changes every element inside of this one. Null takes it out. */
function mapInside(element: XmlElement, change: (element: XmlElement) => XmlElement | null): XmlElement {
    const children = element.children.flatMap((child) => (child.kind === "element" ? (change(mapInside(child, change)) ?? []) : child));
    return { ...element, children };
}

const mapParts = (ribbon: OwnRibbon, change: (part: RibbonPart) => XmlElement): OwnRibbon => ({
    ...ribbon,
    parts: ribbon.parts.map((part) => ({ ...part, xml: change(part) })),
});

/** Changes an attribute of a button. Null takes it away. */
function withAttribute(ribbon: OwnRibbon, button: ButtonName, name: string, value: string | null): OwnRibbon {
    const inButton = (element: XmlElement) => {
        if (!CONTROLS.has(element.name) || element.attributes.Id !== button.id) return element;
        const attributes = { ...element.attributes, [name]: value ?? "" };
        if (value === null) Reflect.deleteProperty(attributes, name);
        return { ...element, attributes };
    };
    return mapParts(ribbon, (part) => (isActionOf(button)(part) ? mapInside(part.xml, inButton) : part.xml));
}

const titlesOf = (label: XmlElement) => withDescendants(label).filter(({ name }) => name === "Title");
const labelIn = ({ parts }: OwnRibbon, id: string | null) => parts.find((part) => part.xml.name === "LocLabel" && part.id === id);

/** What a button says, in every language it has. */
export function textsOf(ribbon: OwnRibbon, button: ButtonName, attribute: TextAttribute): ButtonText[] {
    const stored = attributesOf(ribbon, button)[attribute] ?? "";
    const label = labelIn(ribbon, labelIdOf(stored));
    const titles = label ? titlesOf(label.xml) : [];
    if (!titles.length) return [{ language: null, text: stored }];
    return titles.map(({ attributes: { languagecode = "", description = "" } }) => ({ language: languagecode, text: description }));
}

/**
 * Takes parts out that nothing in the ribbon points to any more, with everything only they needed.
 * @param surroundings What others define stays: an own version of a command of Microsoft is there for its buttons. While they are
 * not known, everything stays.
 */
function withoutUnused(ribbon: OwnRibbon, candidates: Reference[], surroundings: Surroundings | null): OwnRibbon {
    if (!surroundings) return ribbon;
    let { parts } = ribbon;
    const toCheck = [...candidates];
    for (const reference of toCheck) {
        const key = referenceKey(reference);
        if (surroundings.has(key) || parts.some(({ xml }) => referencesIn(xml).some((each) => referenceKey(each) === key))) continue;
        const isIt = ({ id, xml }: RibbonPart) => xml.name !== "CustomAction" && definitionsIn(id, xml).some((each) => referenceKey(each) === key);
        toCheck.push(...parts.filter(isIt).flatMap(({ xml }) => referencesIn(xml)));
        parts = parts.filter((part) => !isIt(part));
    }
    return { ...ribbon, parts };
}

function newLabelId({ parts }: OwnRibbon, wanted: string): string {
    const taken = new Set(parts.map(({ id }) => id));
    let id = wanted;
    for (let count = 2; taken.has(id); count++) id = `${wanted}.${count}`;
    return id;
}

/** What XML can hold. Anything else, such as a control character from a copied text, would make the ribbon unreadable. */
const NOT_IN_XML = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;

/** Changes one text of a button in one language. The label must not become empty; a tooltip without any text is taken away. */
export function setText(
    ribbon: OwnRibbon,
    button: ButtonName,
    { attribute, language }: { attribute: TextAttribute; language: string | null },
    wanted: string,
    surroundings: Surroundings | null,
): OwnRibbon {
    const text = wanted.replace(NOT_IN_XML, "");
    if (attribute === "LabelText" && !text.trim()) return ribbon;
    const texts = textsOf(ribbon, button, attribute).map((each) => (each.language === language ? { language, text } : each));
    const stored = attributesOf(ribbon, button)[attribute] ?? "";
    const label = labelIn(ribbon, labelIdOf(stored));
    if (texts.every((each) => !each.text)) {
        const without = withAttribute(ribbon, button, attribute, null);
        return label ? withoutUnused(without, [{ what: "label", id: label.id }], surroundings) : without;
    }
    if (language === null || !label) return withAttribute(ribbon, button, attribute, text);

    const inTitle = (element: XmlElement) =>
        element.name === "Title" && element.attributes.languagecode === language
            ? { ...element, attributes: { ...element.attributes, description: text } }
            : element;
    const uses = ribbon.parts.flatMap(({ xml }) => withDescendants(xml)).flatMap(({ attributes }) => Object.values(attributes));
    if (uses.filter((value) => labelIdOf(value) === label.id).length === 1)
        return mapParts(ribbon, ({ xml }) => (xml === label.xml ? mapInside(xml, inTitle) : xml));
    // Another button says the same, or another attribute of this one. They keep their text.
    const id = newLabelId(ribbon, `${button.id}.${attribute}`);
    const own = mapInside({ ...label.xml, attributes: { ...label.xml.attributes, Id: id } }, inTitle);
    const pointed = withAttribute(ribbon, button, attribute, `$LocLabels:${id}`);
    return { ...pointed, parts: [...pointed.parts, { id, xml: own }] };
}

/** A button an action of its own puts into a list, as nearly every one. */
export interface PlacedButton extends ButtonName {
    list: string;
    sequence: number | null;
}

/** The placed buttons in the order Dataverse works them off. */
export function placedButtons({ parts }: OwnRibbon): PlacedButton[] {
    const actions = parts.filter(({ xml }) => xml.name === "CustomAction" && xml.attributes.Location?.endsWith("._children"));
    const inOrder = actions.sort((a, b) => Number(a.xml.attributes.Sequence) - Number(b.xml.attributes.Sequence));
    return inOrder.flatMap(({ id: action, xml }) =>
        elementsOf(xml)
            .flatMap(elementsOf)
            .filter(({ name }) => CONTROLS.has(name))
            .map(({ attributes: { Id: id = "", Sequence } }) => ({
                id,
                action,
                list: (xml.attributes.Location ?? "").replace(/\._children$/, ""),
                sequence: Sequence === undefined ? null : Number(Sequence),
            })),
    );
}

/** Whether a button stands in the place of another one, which comes back without it. A button inside an own group does not. */
export const replacesAnother = ({ parts }: OwnRibbon, button: ButtonName): boolean =>
    parts.some(
        (part) =>
            isActionOf(button)(part) &&
            !part.xml.attributes.Location?.endsWith("._children") &&
            elementsOf(part.xml)
                .flatMap(elementsOf)
                .some(({ attributes }) => attributes.Id === button.id),
    );

export interface Place {
    /** The id of the button it shall stand next to. */
    beside: string;
    side: "before" | "after";
}

/**
 * Dataverse works off the actions by their sequence and drops one whose place is not there yet. So an action, and all that build on
 * it, must come after the one that creates its place.
 */
function inTime(ribbon: OwnRibbon, moved: string): OwnRibbon {
    const actions = ribbon.parts.filter(({ xml }) => xml.name === "CustomAction");
    const sequenceOf = ({ xml }: RibbonPart) => Number(xml.attributes.Sequence);
    const creates = (place: string) => (part: RibbonPart) =>
        part.id !== moved && definitionsIn(part.id, part.xml).some(({ what, id }) => what === "place" && id === place);
    const action = actions.find(({ id }) => id === moved);
    const creator = action && actions.find(creates(placeOf(action.xml)));
    const sequence = creator ? sequenceOf(creator) + 1 : NaN;
    if (!action || !(sequence > sequenceOf(action))) return ribbon;
    const raised = mapParts(ribbon, (part) =>
        part === action ? { ...part.xml, attributes: { ...part.xml.attributes, Sequence: String(sequence) } } : part.xml,
    );
    const inside = new Set(definitionsIn(action.id, action.xml).flatMap(({ what, id }) => (what === "place" ? [id] : [])));
    return actions.filter((each) => each !== action && inside.has(placeOf(each.xml))).reduce((result, each) => inTime(result, each.id), raised);
}

/**
 * Puts a button beside another one of the bar, whatever its group. Where the numbers of Microsoft's buttons leave no room, it goes on
 * to the next place on that side. Without any, it stays.
 */
export function moveButton(ribbon: OwnRibbon, bar: AppBar, button: ButtonName, { beside, side }: Place): OwnRibbon {
    const group = bar.groups.find(({ controls }) => controls.some(({ id }) => id === beside));
    const placed = placedButtons(ribbon);
    const moved = placed.find(({ id, action }) => id === button.id && action === button.action);
    if (!group || !moved || beside === button.id) return ribbon;

    const others = group.controls.filter(({ id }) => id !== button.id);
    const orders = ordersOf(others.map(({ sequence }) => sequence));
    const own = others.map(({ id }) => placed.find((each) => each.id === id && each.list === group.list));
    /** The places of the buttons whose numbers are given. */
    const fixed = own.flatMap((each, index) => (each ? [] : [index]));
    const step = side === "after" ? 1 : -1;
    const start = others.findIndex(({ id }) => id === beside) + (side === "after" ? 1 : 0);
    for (let at = start; at >= 0 && at <= others.length; at += step) {
        const previous = fixed.filter((index) => index < at).at(-1) ?? -1;
        const next = fixed.find((index) => index >= at) ?? own.length;
        const run = [...own.slice(previous + 1, at), moved, ...own.slice(at, next)].filter((each) => each !== undefined);
        const numbers = numbersFor(
            run.map(({ sequence }) => sequence),
            run.indexOf(moved),
            Math.ceil(orders[previous] ?? 0),
            Math.ceil(orders[next] ?? Infinity),
        );
        if (numbers) {
            const numbered = run.reduce((result, each, index) => withAttribute(result, each, "Sequence", String(numbers[index])), ribbon);
            const placedThere = mapParts(numbered, (part) =>
                isActionOf(button)(part) ? { ...part.xml, attributes: { ...part.xml.attributes, Location: `${group.list}._children` } } : part.xml,
            );
            return inTime(placedThere, button.action);
        }
    }
    return ribbon;
}

/** Deletes a button with its command, its rules and its texts, unless something else uses them. */
export function deleteButton(ribbon: OwnRibbon, button: ButtonName, surroundings: Surroundings | null): OwnRibbon {
    const isIt = isActionOf(button);
    const old = ribbon.parts.find(isIt);
    if (!old) return ribbon;
    const isButton = ({ name, attributes }: XmlElement) => CONTROLS.has(name) && attributes.Id === button.id;
    const xml = mapInside(old.xml, (element) =>
        isButton(element) || (element.name === "CommandUIDefinition" && !elementsOf(element).length) ? null : element,
    );
    const parts = ribbon.parts.flatMap((part) => (part !== old ? [part] : elementsOf(xml).length ? [{ ...part, xml }] : []));
    return withoutUnused({ ...ribbon, parts }, referencesIn(old.xml), surroundings);
}
