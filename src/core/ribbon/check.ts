/** Finds everything that would break a ribbon. Dataverse itself takes most broken ribbons without an error. */
import type { OwnRibbon } from "./ownRibbon";
import { definitionsIn, referenceKey, referencesIn, type Reference } from "./references";
import { schemaProblems, type SchemaProblem } from "./schema";
import type { Surroundings } from "./surroundings";

export type RibbonProblem = SchemaProblem | { kind: "missing"; what: Reference["what"]; id: string } | { kind: "duplicate"; id: string };

export interface Finding {
    /** The part with the problem: its element, e.g. "CommandDefinition", and its id. */
    part: { kind: string; id: string };
    problem: RibbonProblem;
    /** False for something that breaks nothing. */
    blocks: boolean;
}

export function checkRibbon({ parts }: OwnRibbon, surroundings: Surroundings): Finding[] {
    const definitions = parts.flatMap(({ id, xml }) => definitionsIn(id, xml).map(referenceKey));
    const defined = new Set(definitions);
    const doubled = new Set(definitions.filter((key, index) => definitions.indexOf(key) !== index));

    return parts.flatMap(({ id, xml }) => {
        const problems: RibbonProblem[] = schemaProblems(xml);
        const twice = definitionsIn(id, xml).filter((definition) => doubled.has(referenceKey(definition)));
        for (const each of new Set(twice.map((definition) => definition.id))) problems.push({ kind: "duplicate", id: each });
        const missing = referencesIn(xml).filter((reference) => !defined.has(referenceKey(reference)) && !surroundings.has(referenceKey(reference)));
        // Without its script a function is missing too; the script is the news.
        const noScript = missing.some((reference) => reference.what === "webResource");
        for (const { what, id: name } of missing) if (!(noScript && what === "function")) problems.push({ kind: "missing", what, id: name });
        // Everything else blocks, also what Microsoft itself ships here and there, such as a command without its lists:
        // nothing says what Dataverse makes of it. Hiding something that is not there changes nothing.
        return problems.map((problem) => ({ part: { kind: xml.name, id }, problem, blocks: !(xml.name === "HideCustomAction" && problem.kind === "missing") }));
    });
}
