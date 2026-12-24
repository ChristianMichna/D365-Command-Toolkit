/**
 * What may stand in a ribbon part. Dataverse takes a part with unknown attributes or elements in the wrong order without
 * an error, so the tool checks every part against Microsoft's schema itself. `ribbonSchema.json` holds that schema as a
 * table, made from the three XSD files on https://learn.microsoft.com/power-apps/developer/model-driven-apps/ribbon-core-schema
 * (also ribbon-types-schema and ribbon-wss-schema): one entry per complex type that RibbonEntityDiffXmlType reaches, with
 * groups resolved, the content model as a pattern over <Name>, and simple types as patterns.
 */
import { elementsOf, type XmlElement } from "../xml/xml";
import schema from "./ribbonSchema.json";

interface ElementType {
    /** The type of each child element. */
    elements?: Record<string, string>;
    /** Which children may follow each other, as a pattern over their names. */
    content?: string;
    /** `value` is a pattern; without one, every text is fine. */
    attributes?: Record<string, { value?: string; required?: boolean }>;
}

export type SchemaProblem =
    | { kind: "unknownElement"; element: string; parent: string }
    /** A child is missing, there are too many, or their order is wrong. */
    | { kind: "arrangement"; element: string }
    | { kind: "unknownAttribute"; element: string; attribute: string }
    | { kind: "missingAttribute"; element: string; attribute: string }
    | { kind: "badValue"; element: string; attribute: string; value: string }
    | { kind: "strayText"; element: string };

const TYPES: Record<string, ElementType> = schema;

/** The lists of a RibbonDiffXml whose entries Dataverse stores as single parts. */
const LISTS = [
    "CustomActionsType",
    "RibbonTemplatesType",
    "CommandDefinitionsType",
    "TabDisplayRulesEntityType",
    "DisplayRulesType",
    "EnableRulesType",
    "RibbonLocLabelsType",
];
const PART_TYPES = Object.fromEntries(LISTS.flatMap((list) => Object.entries(TYPES[list]?.elements ?? {})));

/** The schema allows them to be empty, but then the button does nothing. */
const NEVER_EMPTY = new Set(["Command", "Library"]);

const matches = (pattern: string, text: string) => new RegExp(`^(?:${pattern})$`).test(text);

function problemsOf(element: XmlElement, type: ElementType): SchemaProblem[] {
    const { name, attributes, children } = element;
    const allowed = type.attributes ?? {};
    const own: SchemaProblem[] = [];
    for (const [attribute, value] of Object.entries(attributes)) {
        const rule = Object.hasOwn(allowed, attribute) ? allowed[attribute] : undefined;
        if (!rule) own.push({ kind: "unknownAttribute", element: name, attribute });
        else if (rule.value ? !matches(rule.value, value) : NEVER_EMPTY.has(attribute) && !value)
            own.push({ kind: "badValue", element: name, attribute, value });
    }
    for (const [attribute, rule] of Object.entries(allowed))
        if (rule.required && !Object.hasOwn(attributes, attribute)) own.push({ kind: "missingAttribute", element: name, attribute });
    if (children.some((child) => child.kind === "text" && child.text.trim())) own.push({ kind: "strayText", element: name });

    const types = type.elements ?? {};
    const inside = elementsOf(element);
    const known = inside.filter((child) => Object.hasOwn(types, child.name));
    for (const child of inside) if (!known.includes(child)) own.push({ kind: "unknownElement", element: child.name, parent: name });
    // An unknown element breaks the order anyway; one message about it is enough.
    const names = inside.map((child) => `<${child.name}>`).join("");
    if (known.length === inside.length && !matches(type.content ?? "", names)) own.push({ kind: "arrangement", element: name });
    return [...own, ...known.flatMap((child) => problemsOf(child, TYPES[types[child.name] ?? ""] ?? {}))];
}

/** Everything in a ribbon part that the schema does not allow. */
export const schemaProblems = (part: XmlElement): SchemaProblem[] => problemsOf(part, TYPES[PART_TYPES[part.name] ?? ""] ?? {});
