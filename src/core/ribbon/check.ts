/** Finds everything that would break a ribbon. Dataverse itself takes most broken ribbons without an error. */
import type { XmlElement } from "../xml/xml";
import type { BarLocation } from "./location";
import { locationFinder } from "./ownButtons";
import type { OwnRibbon } from "./ownRibbon";
import { definitionsIn, placeOf, referenceKey, referencesIn, type Reference } from "./references";
import { schemaProblems, type SchemaProblem } from "./schema";
import type { Surroundings } from "./surroundings";

export type RibbonProblem =
    | SchemaProblem
    | { kind: "missing"; what: Reference["what"]; id: string }
    | { kind: "duplicate"; id: string }
    /** The action is worked off before the own one that creates its place. */
    | { kind: "tooEarly"; place: string; sequence: number };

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
    const sameBar = (a: BarLocation | null, b: BarLocation | null) => a === null || b === null || a === b;
    const isDoubled = ({ key, bar }: (typeof all)[number]) => all.filter((other) => other.key === key && sameBar(other.bar, bar)).length > 1;
    return definitions.map((own) => [...new Set(own.filter(isDoubled).map(({ id }) => id))]);
}

/**
 * Dataverse works off the actions by their sequence and drops one whose place is not there yet, without a word. With the
 * same sequence it works. Tried on a real environment.
 */
function tooEarly(action: XmlElement, parts: OwnRibbon["parts"], surroundings: Surroundings): RibbonProblem[] {
    const place = placeOf(action);
    if (action.name !== "CustomAction" || surroundings.has(referenceKey({ what: "place", id: place }))) return [];
    const sequenceOf = ({ attributes }: XmlElement) => Number(attributes.Sequence);
    const creators = parts.filter(({ id, xml }) => definitionsIn(id, xml).some((definition) => definition.what === "place" && definition.id === place));
    const sequence = Math.min(...creators.map(({ xml }) => sequenceOf(xml)));
    return creators.length && sequenceOf(action) < sequence ? [{ kind: "tooEarly", place, sequence }] : [];
}

export function checkRibbon({ parts }: OwnRibbon, surroundings: Surroundings): Finding[] {
    const defined = new Set(parts.flatMap(({ id, xml }) => definitionsIn(id, xml).map(referenceKey)));
    const doubled = doubledIds(parts);

    return parts.flatMap(({ id, xml }, index) => {
        const problems: RibbonProblem[] = schemaProblems(xml);
        for (const each of doubled[index] ?? []) problems.push({ kind: "duplicate", id: each });
        const missing = referencesIn(xml).filter((reference) => !defined.has(referenceKey(reference)) && !surroundings.has(referenceKey(reference)));
        // Without its script a function is missing too; the script is the news.
        const noScript = missing.some((reference) => reference.what === "webResource");
        for (const { what, id: name } of missing) if (!(noScript && what === "function")) problems.push({ kind: "missing", what, id: name });
        problems.push(...tooEarly(xml, parts, surroundings));
        return problems.map((problem) => ({ part: { kind: xml.name, id }, problem, blocks: blocks(xml, problem) }));
    });
}
