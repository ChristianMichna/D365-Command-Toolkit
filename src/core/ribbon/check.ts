/** Finds everything that would break a ribbon. Dataverse itself takes most broken ribbons without an error. */
import type { OwnRibbon } from "./ownRibbon";
import { definitionsIn, referenceKey, referencesIn, type Reference } from "./references";
import { schemaProblems, type SchemaProblem } from "./schema";
import type { Surroundings } from "./surroundings";

export type Problem = SchemaProblem | { kind: "missing"; what: Reference["what"]; id: string } | { kind: "duplicate"; id: string };

export interface Finding {
    /** The part with the problem: its element, e.g. "CommandDefinition", and its id. */
    part: { kind: string; id: string };
    problem: Problem;
    /** False for something that breaks nothing. */
    blocks: boolean;
}

export function checkRibbon({ parts }: OwnRibbon, surroundings: Surroundings): Finding[] {
    const definitions = parts.flatMap(({ id, xml }) => definitionsIn(id, xml).map(referenceKey));
    const defined = new Set(definitions);
    const doubled = new Set(definitions.filter((key, index) => definitions.indexOf(key) !== index));

    return parts.flatMap(({ id, xml }) => {
        const problems: Problem[] = schemaProblems(xml);
        for (const definition of definitionsIn(id, xml)) if (doubled.has(referenceKey(definition))) problems.push({ kind: "duplicate", id: definition.id });
        const references = referencesIn(xml);
        const missing = references.filter((reference) => !defined.has(referenceKey(reference)) && !surroundings.has(referenceKey(reference)));
        for (const reference of missing) {
            // Without its script, every function is missing; the script is the news.
            const noScript = reference.what === "function" && missing.some((other) => other.what === "webResource" && other.id === reference.library);
            if (!noScript) problems.push({ kind: "missing", what: reference.what, id: reference.id });
        }
        // Hiding something that is not there changes nothing.
        return problems.map((problem) => ({ part: { kind: xml.name, id }, problem, blocks: !(xml.name === "HideCustomAction" && problem.kind === "missing") }));
    });
}
