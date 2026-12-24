/** What the parts of a ribbon define and what they point to. A name that points nowhere is how most ribbons break. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { webResourceName } from "./conditions";

export interface Reference {
    what: "command" | "enableRule" | "displayRule" | "label" | "template" | "place" | "action" | "webResource" | "file" | "function";
    id: string;
}

/**
 * Tried in the real app: it finds commands and web resources whatever their case. Rules, places and texts must match to
 * the letter; a rule that does not is ignored without a word.
 */
const ANY_CASE = new Set<Reference["what"]>(["command", "webResource"]);

/** Two references with the same key mean the same. */
export const referenceKey = ({ what, id }: Reference) => `${what}|${ANY_CASE.has(what) ? id.toLowerCase() : id}`;

const COMMAND_ATTRIBUTES = new Set(["Command", "QueryCommand", "PopulateQueryCommand", "TabCommand"]);
const WEB_RESOURCE = /^\$webresource:/i;
const LABEL = "$LocLabels:";

/** The place an action names, without the ending that says "inside of it". */
const placeOf = (action: XmlElement) => (action.attributes.Location ?? "").replace(/\._children$/, "");

const PART_KINDS = {
    CommandDefinition: "command",
    EnableRule: "enableRule",
    DisplayRule: "displayRule",
    LocLabel: "label",
    GroupTemplate: "template",
} as const;

/** What other parts can point to in this one. */
export function definitionsIn(id: string, xml: XmlElement): Reference[] {
    if (xml.name === "CustomAction" || xml.name === "HideCustomAction") {
        const added = elementsOf(xml).flatMap(withDescendants);
        return [{ what: "action", id }, ...added.flatMap(({ attributes }) => (attributes.Id ? [{ what: "place" as const, id: attributes.Id }] : []))];
    }
    const what = Object.hasOwn(PART_KINDS, xml.name) ? PART_KINDS[xml.name as keyof typeof PART_KINDS] : undefined;
    return what ? [{ what, id }] : [];
}

function fromAttributes({ attributes }: XmlElement): Reference[] {
    const found: Reference[] = [];
    for (const [name, value] of Object.entries(attributes)) {
        if (COMMAND_ATTRIBUTES.has(name) && value) found.push({ what: "command", id: value });
        else if (name === "Template") found.push({ what: "template", id: value });
        else if (value.startsWith(LABEL)) found.push({ what: "label", id: value.slice(LABEL.length) });
        else if (WEB_RESOURCE.test(value)) found.push({ what: "webResource", id: webResourceName(value) });
    }
    const { Library: library = "", FunctionName: id } = attributes;
    if (WEB_RESOURCE.test(library)) {
        if (id) found.push({ what: "function", id });
    }
    // Microsoft's own scripts are files of the app, named from its root. Nobody can look into them.
    else if (library && !library.startsWith("/")) found.push({ what: "file", id: library });
    return found;
}

const rulesIn = (command: XmlElement, list: string) =>
    elementsOf(command)
        .filter((child) => child.name === list)
        .flatMap(elementsOf)
        .map((rule) => rule.attributes.Id ?? "");

/** Everything a part points to, each once. */
export function referencesIn(xml: XmlElement): Reference[] {
    const found = withDescendants(xml).flatMap(fromAttributes);
    if (xml.name === "CustomAction" || xml.name === "HideCustomAction") found.push({ what: "place", id: placeOf(xml) });
    if (xml.name === "CommandDefinition") {
        found.push(...rulesIn(xml, "EnableRules").map((id) => ({ what: "enableRule" as const, id })));
        found.push(...rulesIn(xml, "DisplayRules").map((id) => ({ what: "displayRule" as const, id })));
    }
    return [...new Map(found.map((reference) => [referenceKey(reference), reference])).values()];
}
