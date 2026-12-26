/** What the parts of a ribbon define and what they point to. A name that points nowhere is how most ribbons break. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { labelIdOf, webResourceName } from "./conditions";

export interface Reference {
    what: "command" | "enableRule" | "displayRule" | "label" | "template" | "place" | "webResource" | "file" | "function";
    id: string;
}

/** What a part defines. Nothing points to an action or a rule for tabs, but there may be only one of each id. */
interface Definition {
    what: Reference["what"] | "action" | "tabRule";
    id: string;
}

/**
 * Tried in the real app: it finds commands and web resources whatever their case. Rules, places and texts must match to
 * the letter; a rule that does not is ignored without a word.
 */
const ANY_CASE = new Set<Definition["what"]>(["command", "webResource"]);

/** Stands for the name of the table in parts that belong to every table. */
export const TABLE_NAME = "{!EntityLogicalName}";

/** Two references with the same key mean the same. */
export const referenceKey = ({ what, id }: Definition) => `${what}|${ANY_CASE.has(what) ? id.toLowerCase() : id}`;

const COMMAND_ATTRIBUTES = new Set(["Command", "QueryCommand", "PopulateQueryCommand", "TabCommand"]);
export const WEB_RESOURCE = /^\$webresource:/i;

/** The place an action names, without the ending that says "inside of it". */
export const placeOf = (action: XmlElement) => (action.attributes.Location ?? "").replace(/\._children$/, "");

const PART_KINDS = {
    CommandDefinition: "command",
    EnableRule: "enableRule",
    DisplayRule: "displayRule",
    LocLabel: "label",
    GroupTemplate: "template",
    TabDisplayRule: "tabRule",
} as const;

/** What other parts can point to in this one. */
export function definitionsIn(id: string, xml: XmlElement): Definition[] {
    if (xml.name === "CustomAction" || xml.name === "HideCustomAction") {
        const added = elementsOf(xml).flatMap(withDescendants);
        return [{ what: "action", id }, ...added.flatMap(({ attributes }) => (attributes.Id ? [{ what: "place" as const, id: attributes.Id }] : []))];
    }
    const what = Object.hasOwn(PART_KINDS, xml.name) ? PART_KINDS[xml.name as keyof typeof PART_KINDS] : undefined;
    return what ? [{ what, id }] : [];
}

/** The commands an element runs or asks. */
export const commandsOf = ({ attributes }: XmlElement): string[] =>
    Object.entries(attributes).flatMap(([name, value]) => (COMMAND_ATTRIBUTES.has(name) && value ? [value] : []));

function fromAttributes(element: XmlElement): Reference[] {
    const { attributes } = element;
    const found: Reference[] = commandsOf(element).map((id) => ({ what: "command", id }));
    for (const [name, value] of Object.entries(attributes)) {
        const label = labelIdOf(value);
        if (COMMAND_ATTRIBUTES.has(name)) continue;
        if (name === "Template") found.push({ what: "template", id: value });
        else if (label !== null) found.push({ what: "label", id: label });
        else if (WEB_RESOURCE.test(value)) found.push({ what: "webResource", id: webResourceName(value) });
    }
    const { Library: library = "", FunctionName: id } = attributes;
    if (WEB_RESOURCE.test(library)) {
        if (id) found.push({ what: "function", id });
    }
    // The app runs nothing but web resources.
    else if (library) found.push({ what: "file", id: library });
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
