/** Finds everything that would break a ribbon. Dataverse itself takes most broken ribbons without an error. */
import { elementsOf, withDescendants, type XmlElement } from "../xml/xml";
import { sameBar } from "./location";
import { isModernPart, RULE_ROW_TYPES } from "./modernParts";
import { canBeIn } from "./modernRules";
import { locationFinder } from "./ownButtons";
import { FORMULA } from "./ownChains";
import type { OwnRibbon } from "./ownRibbon";
import { definitionsIn, placeOf, referenceKey, referencesIn, type Reference } from "./references";
import { changesBetween } from "./ribbonChanges";
import { schemaProblems, type SchemaProblem } from "./schema";
import { isNeededByTables, type Surroundings } from "./surroundings";

export type RibbonProblem =
    | SchemaProblem
    | { kind: "missing"; what: Reference["what"]; id: string }
    | { kind: "duplicate"; id: string }
    /** The action is worked off before the own one that creates its place. */
    | { kind: "tooEarly"; place: string; sequence: number }
    /** A part of the ribbon of no table that is gone in the draft, while buttons of tables use it. */
    | { kind: "neededByTables" };

export interface Finding {
    /** The part with the problem: its element, e.g. "CommandDefinition", and its id. */
    part: { kind: string; id: string };
    problem: RibbonProblem;
    /** False for something that breaks nothing. */
    blocks: boolean;
}

/** Files of the old client. */
const OLD_FILE = /^\/_(static|common)\//i;

function blocks(part: XmlElement, problem: RibbonProblem): boolean {
    if (problem.kind !== "missing") return true;
    // Hiding something that is not there changes nothing.
    if (part.name === "HideCustomAction") return false;
    // Many of Microsoft's commands and rules still name such a file, so every customized copy of them does. The app never runs it.
    return !(problem.what === "file" && OLD_FILE.test(problem.id));
}

/**
 * The ids each part shares with another one. The same button may sit in the view and in the subgrid, as some of Microsoft's
 * do, but not twice in one bar. Where nothing tells the bar, it counts as the same one.
 */
function doubledIds(parts: OwnRibbon["parts"]): string[][] {
    const barAt = locationFinder(parts.map(({ xml }) => xml).filter((xml) => xml.name === "CustomAction"));
    const definitions = parts.map(({ id, xml }) => {
        const bar = barAt(xml.attributes.Location ?? "");
        return definitionsIn(id, xml).map((definition) => ({
            key: referenceKey(definition),
            id: definition.id,
            bar: definition.what === "place" ? bar : null,
        }));
    });
    const all = definitions.flat();
    const isDoubled = ({ key, bar }: (typeof all)[number]) => all.filter((other) => other.key === key && sameBar(other.bar, bar)).length > 1;
    return definitions.map((own) => [...new Set(own.filter(isDoubled).map(({ id }) => id))]);
}

/**
 * Dataverse works off the actions by their sequence and drops one whose place is not there yet, without a word. With the
 * same sequence it works. Tried on a real environment. So the place must come from another action, and not later.
 */
function problemsOfPlace(action: XmlElement, parts: OwnRibbon["parts"], surroundings: Surroundings): RibbonProblem[] {
    const place = { what: "place" as const, id: placeOf(action) };
    if (action.name !== "CustomAction" || surroundings.has(referenceKey(place))) return [];
    const creators = parts.map(({ xml }) => xml).filter((xml) => withDescendants(xml).some((element) => element !== xml && element.attributes.Id === place.id));
    const others = creators.filter((creator) => creator !== action);
    if (!others.length) return creators.length ? [{ kind: "missing", ...place }] : [];
    const sequenceOf = ({ attributes }: XmlElement) => Number(attributes.Sequence);
    // Nobody knows where Dataverse puts an action without a sequence.
    if ([action, ...others].some((each) => Number.isNaN(sequenceOf(each)))) return [{ kind: "missingAttribute", element: action.name, attribute: "Sequence" }];
    const sequence = Math.min(...others.map(sequenceOf));
    return sequenceOf(action) < sequence ? [{ kind: "tooEarly", place: place.id, sequence }] : [];
}

/** Dataverse stores a modern command that calls nothing. Everything else it refuses, but then nothing of the publish arrives. */
function problemsOfModern(xml: XmlElement): RibbonProblem[] {
    if (xml.name in RULE_ROW_TYPES && !canBeIn(xml, true)) return [{ kind: "arrangement", element: xml.name }];
    if (xml.name !== "CommandDefinition") return [];
    const actions = elementsOf(xml)
        .filter(({ name }) => name === "Actions")
        .flatMap(elementsOf);
    const unknown = actions.filter(({ name }) => name !== "JavaScriptFunction" && name !== FORMULA);
    const calls = actions.filter(({ name }) => name === "JavaScriptFunction");
    return [
        ...unknown.map(({ name }): RibbonProblem => ({ kind: "unknownElement", element: name, parent: "Actions" })),
        ...(actions.length > 1 ? [{ kind: "arrangement" as const, element: "Actions" }] : []),
        ...calls.flatMap(({ name, attributes }) =>
            ["Library", "FunctionName"].flatMap((attribute): RibbonProblem[] =>
                attributes[attribute] ? [] : [{ kind: "missingAttribute", element: name, attribute }],
            ),
        ),
    ];
}
/** Dataverse itself makes sure that these are there, and `requestsFor` that no publish takes them away. A rule of somebody else is no part of this ribbon. */
const KEPT_BY_DATAVERSE = new Set<Reference["what"]>(["place", "enableRule", "displayRule"]);

const keysIn = ({ parts }: OwnRibbon) => new Set(parts.flatMap(({ id, xml }) => definitionsIn(id, xml).map(referenceKey)));

/** What the ribbon takes away from the tables that use it. Those then have the broken ribbon. */
export function takenFromTables(published: OwnRibbon, ribbon: OwnRibbon, surroundings: Surroundings): Finding[] {
    const defined = keysIn(ribbon);
    const isLost = (key: string) => isNeededByTables(surroundings, key) && !defined.has(key);
    return published.parts
        .filter(({ id, xml }) => definitionsIn(id, xml).map(referenceKey).some(isLost))
        .map(({ id, xml }) => ({ part: { kind: xml.name, id }, problem: { kind: "neededByTables" }, blocks: true }));
}

/** @param published A publish does not send the modern commands that are the same there. So what is wrong with them does not hold it up. */
export function checkRibbon(ribbon: OwnRibbon, surroundings: Surroundings, published: OwnRibbon): Finding[] {
    const { parts } = ribbon;
    const changed = new Set(changesBetween(published, ribbon).map(({ part }) => `${part.kind}|${part.id}`));
    const defined = keysIn(ribbon);
    const doubled = doubledIds(parts);

    const found = parts.flatMap(({ id, xml }, index) => {
        const isModern = isModernPart({ xml });
        const problems: RibbonProblem[] = isModern ? problemsOfModern(xml) : schemaProblems(xml);
        for (const each of doubled[index] ?? []) problems.push({ kind: "duplicate", id: each });
        const missing = referencesIn(xml).filter(
            (reference) =>
                !defined.has(referenceKey(reference)) && !surroundings.has(referenceKey(reference)) && !(isModern && KEPT_BY_DATAVERSE.has(reference.what)),
        );
        // Without its script a function is missing too; the script is the news.
        const noScript = missing.some((reference) => reference.what === "webResource");
        for (const { what, id: name } of missing) if (!(noScript && what === "function")) problems.push({ kind: "missing", what, id: name });
        if (!isModern) problems.push(...problemsOfPlace(xml, parts, surroundings));
        return problems.map((problem) => ({
            part: { kind: xml.name, id },
            problem,
            blocks: blocks(xml, problem) && (!isModern || changed.has(`${xml.name}|${id}`)),
        }));
    });
    return [...found, ...takenFromTables(published, ribbon, surroundings)];
}
