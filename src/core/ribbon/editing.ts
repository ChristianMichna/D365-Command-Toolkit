/** The texts and the icon of an own button. Every function returns a new ribbon, or the same one when there is nothing to change. */
import { elementsOf, fitForXml, withDescendants, type XmlElement } from "../xml/xml";
import { labelIdOf } from "./conditions";
import { FONT_ICON, isModernPart, MODERN, OFF_COLUMNS } from "./modernParts";
import type { OwnRibbon } from "./ownRibbon";
import { attributesOf, element, isActionOf, mapInside, mapParts, newId, withAttribute, withoutUnused, type ButtonName } from "./ribbonEdits";
import type { Surroundings } from "./surroundings";

export type TextAttribute = "LabelText" | "ToolTipTitle" | "ToolTipDescription";

export interface ButtonText {
    /** The code of the language, e.g. "1033". Null for a text that is written into the button and shows in every language. */
    language: string | null;
    text: string;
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

/** What somebody with this language reads. Empty where there is nothing. */
export const textIn = (texts: ButtonText[], language: string | null): string =>
    texts.find((each) => each.language === null || each.language === language)?.text ?? "";

/** The icon as the ribbon names it, or null without one. */
export const imageOf = (ribbon: OwnRibbon, button: ButtonName): string | null => attributesOf(ribbon, button).ModernImage || null;

export const setImage = (ribbon: OwnRibbon, button: ButtonName, image: string | null): OwnRibbon =>
    image === imageOf(ribbon, button) ? ribbon : withAttribute(withAttribute(ribbon, button, FONT_ICON, null), button, "ModernImage", image);

/** Lets the app show a modern command again. */
export const switchOn = (ribbon: OwnRibbon, button: ButtonName): OwnRibbon =>
    OFF_COLUMNS.reduce((draft, column) => withAttribute(draft, button, column, null), ribbon);

/** What the ribbon gets of an input. Nothing but spaces is no text. */
export function textFrom(input: string): string {
    const text = fitForXml(input);
    return text.trim() ? text : "";
}

export interface TextField {
    attribute: TextAttribute;
    language: string | null;
}

const TOOLTIP: TextAttribute[] = ["ToolTipTitle", "ToolTipDescription"];

/** Whether a text only points to one, of Microsoft or of a label the ribbon does not have. */
export const isReference = (text: string): boolean => /^\$(LocLabels|Resources)\b/i.test(text);

/**
 * The texts of a tooltip that say the same as the label and change with it in one language.
 * @param languages As for `setText`.
 */
export function followersOf(label: ButtonText[], tooltip: ButtonText[], language: string | null, languages: string[]): ButtonText[] {
    const text = textIn(label, language);
    const canDiffer = languages.length > 1 && !isReference(text);
    const isForAll = !canDiffer && label.some((each) => each.language === null);
    // A tooltip for everybody stays while another language still says the same.
    const isInOthers = !canDiffer && !isForAll && label.some((each) => each.language !== language && each.text === text);
    const follows = (each: ButtonText) => isForAll || each.language === language || (each.language === null && !isInOthers);
    return tooltip.filter((each) => text && each.text === text && follows(each));
}

/**
 * Changes one text of a button in one language. The label must not become empty. A tooltip that becomes empty is taken away in every
 * language, because the app shows the id of a text that is empty or missing in the language of the user. That was tried in a real
 * environment. A tooltip that says the same as the label goes along with it.
 * @param languages All a user may have, if they are known. Then a text for everybody can begin to differ between them. Otherwise it
 * changes for everybody.
 */
export function setText(
    ribbon: OwnRibbon,
    button: ButtonName,
    field: TextField,
    wanted: string,
    surroundings: Surroundings | null,
    languages: string[] = [],
): OwnRibbon {
    const text = textFrom(wanted);
    const stored = attributesOf(ribbon, button);
    const isForAll = (attribute: TextAttribute) => textsOf(ribbon, button, attribute).some((each) => each.language === null);
    const language = isForAll(field.attribute) ? null : field.language;
    const current = textIn(textsOf(ribbon, button, field.attribute), language);
    if (text === current || (!text && field.attribute === "LabelText")) return ribbon;

    const isLabel = field.attribute === "LabelText";
    if (field.language !== null && languages.length > 1 && text && current && !isReference(current)) {
        const affected = [field.attribute, ...(isLabel ? TOOLTIP : [])].filter((each) => isForAll(each) && stored[each] === current);
        const [first, ...others] = affected;
        if (first) return setText(withLanguages(ribbon, button, [first, ...others], languages, surroundings), button, field, text, surroundings, languages);
    }
    if (!isLabel) return withText(ribbon, button, [field.attribute], language, text, surroundings);

    const label = textsOf(ribbon, button, "LabelText");
    const along = TOOLTIP.flatMap((attribute) => {
        // Where the label is missing in this language, whatever uses the same text lacks it too.
        if (!current) return language !== null && stored[attribute] === stored.LabelText ? [{ attribute, language }] : [];
        const same = followersOf(label, textsOf(ribbon, button, attribute), language, languages);
        return same.map((tooltip) => ({ attribute, language: tooltip.language }));
    });
    // Those that are one and the same text in the ribbon stay one.
    const texts = new Map<string, { attributes: [TextAttribute, ...TextAttribute[]]; language: string | null }>();
    for (const each of [{ attribute: field.attribute, language }, ...along]) {
        const key = `${stored[each.attribute]}|${each.language}`;
        const known = texts.get(key);
        texts.set(key, { attributes: known ? [...known.attributes, each.attribute] : [each.attribute], language: each.language });
    }
    return [...texts.values()].reduce((draft, change) => withText(draft, button, change.attributes, change.language, text, surroundings), ribbon);
}

/**
 * Gives a text that is written into the button every language. All say the same at first.
 * @param attributes The ones that say it. They share it from now on.
 */
function withLanguages(
    ribbon: OwnRibbon,
    button: ButtonName,
    attributes: [TextAttribute, ...TextAttribute[]],
    languages: string[],
    surroundings: Surroundings | null,
): OwnRibbon {
    const [attribute] = attributes;
    const text = attributesOf(ribbon, button)[attribute] ?? "";
    const id = newId(ribbon, `${button.id}.${attribute}`, surroundings);
    const titles = languages.map((language) => element("Title", { description: text, languagecode: language }));
    const marks: XmlElement["attributes"] = ribbon.parts.some((part) => isActionOf(button)(part) && isModernPart(part)) ? { [MODERN]: "true" } : {};
    const label = { id, xml: element("LocLabel", { Id: id, ...marks }, [element("Titles", {}, titles)]) };
    const pointed = attributes.reduce((draft, each) => withAttribute(draft, button, each, `$LocLabels:${id}`), ribbon);
    return { ...pointed, parts: [...pointed.parts, label] };
}

/** @param attributes The ones that hold the text. More than one share it. */
function withText(
    ribbon: OwnRibbon,
    button: ButtonName,
    attributes: [TextAttribute, ...TextAttribute[]],
    language: string | null,
    text: string,
    surroundings: Surroundings | null,
): OwnRibbon {
    const [attribute] = attributes;
    const pointedTo = (value: string | null) => attributes.reduce((draft, each) => withAttribute(draft, button, each, value), ribbon);
    const label = labelIn(ribbon, labelIdOf(attributesOf(ribbon, button)[attribute] ?? ""));
    if (!text) return label ? withoutUnused(pointedTo(null), [{ what: "label", id: label.id }], surroundings) : pointedTo(null);
    if (language === null || !label) return pointedTo(text);

    const isKnown = titlesOf(label.xml).some(({ attributes: { languagecode } }) => languagecode === language);
    const inTitles = (each: XmlElement) => {
        if (each.name === "Titles" && !isKnown)
            return { ...each, children: [...each.children, element("Title", { description: text, languagecode: language })] };
        return each.name === "Title" && each.attributes.languagecode === language ? { ...each, attributes: { ...each.attributes, description: text } } : each;
    };
    const changed = mapInside(label.xml, inTitles);
    // A modern button has a text for every language, so one that says the same in all of them is one for everybody again.
    if (isModernPart(label) && titlesOf(changed).every(({ attributes: { description } }) => description === text))
        return withoutUnused(pointedTo(text), [{ what: "label", id: label.id }], surroundings);
    const uses = ribbon.parts.flatMap(({ xml }) => withDescendants(xml)).flatMap((element) => Object.values(element.attributes));
    if (uses.filter((value) => labelIdOf(value) === label.id).length === attributes.length)
        return mapParts(ribbon, ({ xml }) => (xml === label.xml ? changed : xml));
    // Another button says the same, or another attribute of this one. They keep their text.
    const id = newId(ribbon, `${button.id}.${attribute}`, surroundings);
    const own = { ...changed, attributes: { ...changed.attributes, Id: id } };
    const pointed = pointedTo(`$LocLabels:${id}`);
    return { ...pointed, parts: [...pointed.parts, { id, xml: own }] };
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
