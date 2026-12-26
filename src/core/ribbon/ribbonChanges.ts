/** What is different between two states of a ribbon. */
import type { XmlElement, XmlNode } from "../xml/xml";
import { isModernPart } from "./modernParts";
import type { OwnRibbon, RibbonPart } from "./ownRibbon";
import { definitionsIn, referenceKey, referencesIn, WEB_RESOURCE } from "./references";
import { idIn } from "./wholeApp";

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
const RULE_LISTS = new Set(["EnableRules", "DisplayRules"]);
/** Dataverse gives the rules of a modern command back in any order, and web resources in the case of their own names. */
const asStored = (xml: XmlElement): XmlElement => {
    const inside = xml.children.map((child) => (child.kind === "element" ? asStored(child) : child));
    const idOf = (node: XmlNode) => (node.kind === "element" && node.attributes.Id) || "";
    return {
        ...xml,
        attributes: Object.fromEntries(Object.entries(xml.attributes).map(([name, value]) => [name, WEB_RESOURCE.test(value) ? value.toLowerCase() : value])),
        children: RULE_LISTS.has(xml.name) ? inside.sort((a, b) => (idOf(a) < idOf(b) ? -1 : 1)) : inside,
    };
};
const meaningOfPart = (xml: XmlElement) => JSON.stringify(meaningOf(isModernPart({ xml }) ? asStored(xml) : xml));
const sameMeaning = (a: XmlElement, b: XmlElement) => meaningOfPart(a) === meaningOfPart(b);

/** Names a state of a ribbon: two that mean the same have the same one. The order of the parts means nothing. */
export function versionOf({ parts }: OwnRibbon): string {
    const text = parts
        .map(({ id, xml }) => JSON.stringify([id, meaningOfPart(xml)]))
        .sort()
        .join("\n");
    // FNV-1a with 64 bits. It tells states apart and protects nothing.
    let hash = 0xcbf29ce484222325n;
    for (const byte of new TextEncoder().encode(text)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
    return hash.toString(36);
}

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

const nameOf = ({ part: { kind, id } }: RibbonChange) => `${kind}|${id}`;

function withChanges(ribbon: OwnRibbon, changes: RibbonChange[]): OwnRibbon {
    const byName = new Map(changes.map((change) => [nameOf(change), change]));
    const parts = ribbon.parts.flatMap((part) => {
        const change = byName.get(`${part.xml.name}|${part.id}`);
        if (!change) return [part];
        return change.after ? [{ id: part.id, xml: change.after }] : [];
    });
    const added = changes.flatMap(({ part, before, after }) => (!before && after ? [{ id: part.id, xml: after }] : []));
    return { ...ribbon, parts: [...parts, ...added] };
}

/** The changes of a draft, by whether a state already holds them. An own publish that arrived late has brought some along. */
function byArrival(base: OwnRibbon, draft: OwnRibbon, current: OwnRibbon) {
    const missing = new Set(changesBetween(current, draft).map(nameOf));
    const mine = changesBetween(base, draft);
    return { arrived: mine.filter((change) => !missing.has(nameOf(change))), open: mine.filter((change) => missing.has(nameOf(change))) };
}

/** The places a ribbon writes anew more than once, or hides as well. Only one of both can have an effect. */
function contestedPlaces({ parts, table }: OwnRibbon): string[] {
    const placesIn = (kind: string) => parts.flatMap(({ xml }) => (xml.name === kind ? [idIn(table, xml.attributes.Location ?? "")] : []));
    const written = placesIn("CustomAction").filter((place) => !place.endsWith("._children"));
    const hidden = new Set(placesIn("HideCustomAction"));
    return written.filter((place, index) => hidden.has(place) || written.indexOf(place) !== index);
}

/** What a button names, apart from places and web resources. */
const NEEDED = new Set(["CommandDefinition", "EnableRule", "DisplayRule", "LocLabel"]);
/** Brings back what one side has deleted while the other one has begun to use it. */
function withNeeded(both: OwnRibbon, base: OwnRibbon, sides: OwnRibbon[]): OwnRibbon {
    const openIn = ({ parts }: OwnRibbon) => {
        const defined = new Set(parts.flatMap(({ id, xml }) => definitionsIn(id, xml).map(referenceKey)));
        return parts.flatMap(({ xml }) => referencesIn(xml).map(referenceKey)).filter((key) => !defined.has(key));
    };
    const openBefore = new Set(sides.flatMap(openIn));
    const wanted = new Set(openIn(both).filter((key) => !openBefore.has(key)));
    const isWanted = ({ id, xml }: RibbonPart) => NEEDED.has(xml.name) && definitionsIn(id, xml).some((each) => wanted.has(referenceKey(each)));
    const back = base.parts.filter(isWanted);
    // What comes back may need more.
    return back.length ? withNeeded({ ...both, parts: [...both.parts, ...back] }, base, sides) : both;
}

/**
 * Puts the changes of a draft onto a state somebody else has published in the meantime. Null when both have changed the same part
 * in different ways, or the same button by different parts: then only the user can tell what is right.
 */
export function carryOver(base: OwnRibbon, draft: OwnRibbon, current: OwnRibbon): OwnRibbon | null {
    const { open } = byArrival(base, draft, current);
    const theirs = new Set(changesBetween(base, current).map(nameOf));
    if (open.some((change) => theirs.has(nameOf(change)))) return null;
    const both = withNeeded(withChanges(current, open), base, [draft, current]);
    const before = new Set([draft, current].flatMap(contestedPlaces));
    return contestedPlaces(both).every((place) => before.has(place)) ? both : null;
}

/** The state a draft was made from, with the changes that have arrived. What is different in the current one comes from somebody else. */
export const withArrived = (base: OwnRibbon, draft: OwnRibbon, current: OwnRibbon): OwnRibbon => withChanges(base, byArrival(base, draft, current).arrived);
