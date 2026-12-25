/** What is different between two states of a ribbon. */
import type { XmlElement, XmlNode } from "../xml/xml";
import type { OwnRibbon } from "./ownRibbon";

/** Names a part of a ribbon: its element, e.g. "CommandDefinition", and its id. */
export interface PartName {
    kind: string;
    id: string;
}

export interface RibbonChange {
    part: PartName;
    /** Null for a part that is new. */
    before: XmlElement | null;
    /** Null for a part that is gone. */
    after: XmlElement | null;
}

const isMeant = (node: XmlNode) => node.kind === "element" || (node.kind === "text" && node.text.trim() !== "");

/** The order of attributes, the space between elements and comments mean nothing. Dataverse itself drops comments. */
function meaningOf(node: XmlNode): unknown {
    if (node.kind !== "element") return node.text;
    const attributes = Object.entries(node.attributes).sort(([a], [b]) => (a < b ? -1 : 1));
    return [node.name, attributes, node.children.filter(isMeant).map(meaningOf)];
}
const sameMeaning = (a: XmlElement, b: XmlElement) => JSON.stringify(meaningOf(a)) === JSON.stringify(meaningOf(b));

export function changesBetween(before: OwnRibbon, after: OwnRibbon): RibbonChange[] {
    const byName = ({ parts }: OwnRibbon) => new Map(parts.map(({ id, xml }) => [`${xml.name}|${id}`, { part: { kind: xml.name, id }, xml }]));
    const old = byName(before);
    const current = byName(after);
    const gone = [...old].filter(([name]) => !current.has(name)).map(([, { part, xml }]) => ({ part, before: xml, after: null }));
    const newOrChanged = [...current].flatMap(([name, { part, xml }]) => {
        const was = old.get(name)?.xml ?? null;
        return was && sameMeaning(was, xml) ? [] : [{ part, before: was, after: xml }];
    });
    return [...gone, ...newOrChanged];
}

/**
 * Puts the changes of a draft onto a state somebody else has published in the meantime. Null when both have changed the same part:
 * then only the user can tell what is right.
 */
export function carryOver(base: OwnRibbon, draft: OwnRibbon, current: OwnRibbon): OwnRibbon | null {
    const nameOf = ({ kind, id }: PartName) => `${kind}|${id}`;
    const mine = new Map(changesBetween(base, draft).map((change) => [nameOf(change.part), change]));
    if (changesBetween(base, current).some(({ part }) => mine.has(nameOf(part)))) return null;
    const kept = current.parts.flatMap((part) => {
        const change = mine.get(nameOf({ kind: part.xml.name, id: part.id }));
        if (!change) return [part];
        return change.after ? [{ id: part.id, xml: change.after }] : [];
    });
    const added = [...mine.values()].flatMap(({ part, before, after }) => (!before && after ? [{ id: part.id, xml: after }] : []));
    return { ...current, parts: [...kept, ...added] };
}
