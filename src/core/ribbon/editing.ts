/** The texts and the icon of an own button. Every function returns a new ribbon, or the same one when there is nothing to change. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { labelIdOf } from "./conditions";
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

/** The icon as the ribbon names it, or null without one. */
export const imageOf = (ribbon: OwnRibbon, button: ButtonName): string | null => attributesOf(ribbon, button).ModernImage || null;

export const setImage = (ribbon: OwnRibbon, button: ButtonName, image: string | null): OwnRibbon =>
    image === imageOf(ribbon, button) ? ribbon : withAttribute(ribbon, button, "ModernImage", image);

/** What XML can hold. Anything else, such as a control character from a copied text, would make the ribbon unreadable. */
const NOT_IN_XML = /[^\t\n\r\u{20}-\u{D7FF}\u{E000}-\u{FFFD}\u{10000}-\u{10FFFF}]/gu;

export interface TextField {
    attribute: TextAttribute;
    language: string | null;
}

const TOOLTIP: TextAttribute[] = ["ToolTipTitle", "ToolTipDescription"];

/**
 * Changes one text of a button in one language. The label must not become empty. A tooltip that becomes empty is taken away in every
 * language, because the app shows the id of a text that is empty or missing in the language of the user. That was tried in a real
 * environment. A tooltip that says the same as the label goes along with it.
 * @param languages Those the user can choose from. A text that begins to differ between languages gets one for each of them.
 */
export function setText(
    ribbon: OwnRibbon,
    button: ButtonName,
    field: TextField,
    wanted: string,
    surroundings: Surroundings | null,
    languages: string[] = [],
): OwnRibbon {
    const cleaned = wanted.replace(NOT_IN_XML, "");
    const text = cleaned.trim() ? cleaned : "";
    const [{ language: only, text: everywhere } = { language: "", text: "" }] = textsOf(ribbon, button, field.attribute);
    if (field.language !== null && only === null) {
        if (text === everywhere) return ribbon;
        // The first text goes for every language, so that nobody is left without one.
        if (!text || !everywhere) return setText(ribbon, button, { ...field, language: null }, text, surroundings);
        const along = field.attribute === "LabelText" ? TOOLTIP.filter((each) => attributesOf(ribbon, button)[each] === everywhere) : [];
        const translated = withLanguages(ribbon, button, [field.attribute, ...along], [...new Set([...languages, field.language])], surroundings);
        return setText(translated, button, field, text, surroundings);
    }
    const current = textsOf(ribbon, button, field.attribute).find(({ language }) => language === field.language)?.text;
    if (text === current) return ribbon;
    if (field.attribute !== "LabelText") return withText(ribbon, button, [field.attribute], field.language, text, surroundings);
    if (!text) return ribbon;
    // A tooltip that is written into the button shows in every language. It only changes in this one.
    const everywhereElse = field.language === null || languages.length < 2 ? [] : TOOLTIP.filter((each) => attributesOf(ribbon, button)[each] === current);
    if (current && everywhereElse.length) {
        const translated = withLanguages(ribbon, button, everywhereElse, languages, surroundings);
        return setText(translated, button, field, text, surroundings, languages);
    }
    const isShownWith = (language: string | null) => [language, field.language].includes(null) || language === field.language;
    const along = TOOLTIP.flatMap((attribute) =>
        textsOf(ribbon, button, attribute)
            .filter((tooltip) => tooltip.text && tooltip.text === current && isShownWith(tooltip.language))
            .map(({ language }) => ({ attribute, language })),
    );
    // Where the text is missing in this language, whatever uses the same one lacks it too.
    const stored = attributesOf(ribbon, button);
    if (!current) for (const attribute of TOOLTIP) if (stored[attribute] === stored.LabelText) along.push({ attribute, language: field.language });
    // Those that are one and the same text in the ribbon stay one.
    const texts = new Map<string, { attributes: [TextAttribute, ...TextAttribute[]]; language: string | null }>();
    for (const { attribute, language } of [field, ...along]) {
        const key = `${stored[attribute]}|${language}`;
        const known = texts.get(key);
        texts.set(key, { attributes: known ? [...known.attributes, attribute] : [attribute], language });
    }
    return [...texts.values()].reduce((draft, { attributes, language }) => withText(draft, button, attributes, language, text, surroundings), ribbon);
}

/**
 * Gives a text that is written into the button every language. All say the same at first.
 * @param attributes The ones that say it. They share it from now on.
 */
function withLanguages(ribbon: OwnRibbon, button: ButtonName, attributes: TextAttribute[], languages: string[], surroundings: Surroundings | null): OwnRibbon {
    const [attribute = "LabelText"] = attributes;
    const text = attributesOf(ribbon, button)[attribute] ?? "";
    const id = newId(ribbon, `${button.id}.${attribute}`, surroundings);
    const titles = languages.map((language) => element("Title", { description: text, languagecode: language }));
    const label = { id, xml: element("LocLabel", { Id: id }, [element("Titles", {}, titles)]) };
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
    const uses = ribbon.parts.flatMap(({ xml }) => withDescendants(xml)).flatMap((element) => Object.values(element.attributes));
    if (uses.filter((value) => labelIdOf(value) === label.id).length === attributes.length)
        return mapParts(ribbon, ({ xml }) => (xml === label.xml ? mapInside(xml, inTitles) : xml));
    // Another button says the same, or another attribute of this one. They keep their text.
    const id = newId(ribbon, `${button.id}.${attribute}`, surroundings);
    const own = mapInside({ ...label.xml, attributes: { ...label.xml.attributes, Id: id } }, inTitles);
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
