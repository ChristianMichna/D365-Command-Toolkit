/**
 * Taking a language out of a text. An import adds its titles to those Dataverse has and never removes one. Only a text
 * that is gone from the published ribbon starts anew. Tried on a real environment.
 */
import { withDescendants, type XmlElement } from "../xml/xml";
import { labelIdOf } from "./conditions";
import { ofRibbon } from "./modernParts";
import type { OwnRibbon } from "./ownRibbon";

const titlesOf = (label: XmlElement) => withDescendants(label).filter((element) => element.name === "Title");
const languagesOf = (label: XmlElement) => titlesOf(label).map((title) => title.attributes.languagecode);

/**
 * The state to publish before the draft when a text loses a language: the draft without these texts. The buttons carry
 * them as plain words meanwhile, so this ribbon is as sound as the draft. Null when the draft can go straight in.
 */
export function stepBetween(current: OwnRibbon, draft: OwnRibbon): OwnRibbon | null {
    // A modern command takes any text at any time.
    const labels = (ribbon: OwnRibbon) => ofRibbon(ribbon).parts.filter(({ xml }) => xml.name === "LocLabel");
    const old = new Map(labels(current).map(({ id, xml }) => [id, languagesOf(xml)]));
    const shorter = labels(draft).filter(({ id, xml }) => old.get(id)?.some((language) => !languagesOf(xml).includes(language)));
    if (!shorter.length) return null;

    const words = new Map(shorter.map(({ id, xml }) => [id, titlesOf(xml)[0]?.attributes.description ?? id]));
    const inWords = (element: XmlElement): XmlElement => ({
        ...element,
        attributes: Object.fromEntries(Object.entries(element.attributes).map(([name, value]) => [name, words.get(labelIdOf(value) ?? "") ?? value])),
        children: element.children.map((child) => (child.kind === "element" ? inWords(child) : child)),
    });
    return { ...draft, parts: draft.parts.filter((part) => !shorter.includes(part)).map(({ id, xml }) => ({ id, xml: inWords(xml) })) };
}
