/** What the user has changed at a ribbon and not published yet, kept on their computer: for the next window, and for an AI to build on. */
import type { LocalStore } from "../ports";
import { parseXml, writeXml } from "../xml/xml";
import { partOf, type OwnRibbon } from "./ownRibbon";

/** A draft with the state it was made from. */
export interface Draft {
    base: OwnRibbon;
    draft: OwnRibbon;
}

export interface KeptDraft extends Draft {
    /** ISO 8601. */
    savedAt: string;
}

const textsOf = ({ parts }: OwnRibbon) => parts.map(({ xml }) => writeXml(xml));
const isTexts = (value: unknown): value is string[] => Array.isArray(value) && value.every((each) => typeof each === "string");

/** @param environment The address of the environment. Each one has its own drafts. */
export function createDrafts(store: LocalStore, environment: string) {
    const keyOf = (table: string) => `draft|${environment}|${table}`;
    return {
        async load(table: string): Promise<KeptDraft | null> {
            const kept = await store.get(keyOf(table));
            if (kept === undefined || kept === null) return null;
            const { base, draft, savedAt } = kept as Record<string, unknown>;
            if (!isTexts(base) || !isTexts(draft) || typeof savedAt !== "string") throw new Error(`The draft of ${table} cannot be read.`);
            const ribbonOf = (texts: string[]): OwnRibbon => ({ table, parts: texts.map(parseXml).map(partOf) });
            return { base: ribbonOf(base), draft: ribbonOf(draft), savedAt };
        },
        /** @param kept Null when there is nothing left to publish. */
        save: (table: string, kept: Draft | null) =>
            store.set(keyOf(table), kept && { base: textsOf(kept.base), draft: textsOf(kept.draft), savedAt: new Date().toISOString() }),
    };
}
