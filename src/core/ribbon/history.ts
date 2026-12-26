/**
 * The states of a ribbon that were published, kept on the user's computer. The state from before the first change stays forever, so
 * the user can always return to it. The history also tells what the app may still show: a state nobody found there does not
 * replace the one before it.
 */
import { ProblemError } from "../errors";
import type { LocalStore } from "../ports";
import { elementsOf, parseXml, writeXml } from "../xml/xml";
import { groupChanges, type ChangeGroup } from "./changeGroups";
import { ofModern, ofRibbon } from "./modernParts";
import { changedRows } from "./modernRows";
import { partOf, type OwnRibbon } from "./ownRibbon";
import { changesBetween } from "./ribbonChanges";
import { element } from "./ribbonEdits";
import { readFile, ribbonFile } from "./solutionFile";

/**
 * "original": the state before the first change with this tool on this computer. "found": somebody changed the ribbon elsewhere.
 * "open": sent, but nobody knows what became of it. The others say how the publish ended.
 */
const STATES = ["original", "found", "open", "proven", "notVisible", "missing"] as const;
type VersionState = (typeof STATES)[number];

export interface Version {
    number: number;
    /** ISO 8601. */
    savedAt: string;
    state: VersionState;
    /** The import file of the state, in Base64. */
    file: string;
    /** Its modern commands, which no import file can hold, as the tool writes them. A version without them cannot be brought back. */
    modern?: string;
    /** The file that was sent before it, when it took two (see `translations.ts`). */
    between?: string;
    /** The version the environment held before it. The one before may never have arrived there. */
    base?: number;
}

/** Null when the file is damaged. That must not keep the user from the other versions, nor from publishing. */
function readable(version: Pick<Version, "file" | "modern">): OwnRibbon | null {
    try {
        return ribbonOf(version);
    } catch {
        return null;
    }
}

/** The app is known to show them, or was before the tool changed anything. */
const SETTLED = new Set<VersionState>(["original", "proven", "notVisible"]);

/** More of them would only slow down every publish. The original counts extra. */
const KEPT_VERSIONS = 100;

const isVersion = (value: unknown): value is Version => {
    const { number, savedAt, state, file, modern = "", between = "", base = 0 } = (value ?? {}) as Partial<Version>;
    return (
        typeof number === "number" &&
        typeof savedAt === "string" &&
        STATES.some((known) => known === state) &&
        typeof file === "string" &&
        typeof modern === "string" &&
        typeof between === "string" &&
        typeof base === "number"
    );
};

export function ribbonOf({ file, modern }: Pick<Version, "file" | "modern">): OwnRibbon {
    const { ribbon } = readFile(file);
    if (!ribbon || modern === undefined) throw new ProblemError("unreadable", "A version of the history does not hold the whole ribbon.");
    return { ...ribbon, parts: [...ribbon.parts, ...elementsOf(parseXml(modern)).map(partOf)] };
}

const modernText = (ribbon: OwnRibbon) =>
    writeXml(
        element(
            "ModernCommands",
            {},
            ofModern(ribbon).parts.map(({ xml }) => xml),
        ),
    );

/** A version as the user looks at it. */
export interface HistoryEntry extends Pick<Version, "number" | "savedAt" | "state"> {
    /** Null when it cannot be read. The others can still be. */
    ribbon: OwnRibbon | null;
    /** An earlier version of the tool has kept it, without the modern commands. */
    lacksModern: boolean;
    /** What its publish has changed. Null when nobody knows any more. */
    changes: ChangeGroup[] | null;
}

/** The newest first. */
export function historyEntries(versions: Version[]): HistoryEntry[] {
    const ribbons = new Map(versions.map((version) => [version.number, readable(version)]));
    return versions
        .map(({ number, savedAt, state, modern, base = number - 1 }) => {
            const [before, ribbon] = [ribbons.get(base), ribbons.get(number) ?? null];
            return { number, savedAt, state, ribbon, lacksModern: modern === undefined, changes: before && ribbon ? groupChanges(before, ribbon) : null };
        })
        .reverse();
}

/** From the last version of that kind to the newest one. All of them when there is none. */
const sinceLast = (versions: Version[], isIt: (version: Version) => boolean) => versions.slice(Math.max(versions.map(isIt).lastIndexOf(true), 0));

function holds(version: Pick<Version, "file" | "modern">, ribbon: OwnRibbon): boolean {
    const kept = readable(version);
    if (!kept || changesBetween(ofRibbon(kept), ofRibbon(ribbon)).length) return false;
    // The same rows can be written in more than one way.
    const { changed, gone } = changedRows(kept, ribbon);
    return !changed.length && !gone.length;
}

interface PublishStates {
    base: OwnRibbon;
    current: OwnRibbon;
    between: OwnRibbon | null;
    draft: OwnRibbon;
}

export interface PublishBegun {
    /** The version of the draft. */
    number: number;
    /** The states the app may show, the oldest first and the draft last: everything since the last one that was found there. */
    mayShow: OwnRibbon[];
    /** Whether an earlier publish was not found in the app, so nobody knows which state it shows. */
    isAfterFailure: boolean;
}

export type History = ReturnType<typeof createHistory>;

/** @param environment The address of the environment. Each one has its own history. */
export function createHistory(store: LocalStore, environment: string) {
    const keyOf = (table: string) => `history|${environment}|${table}`;

    /** The oldest first. Throws when the history cannot be read, because the next publish would overwrite it. */
    async function load(table: string): Promise<Version[]> {
        const stored = (await store.get(keyOf(table))) ?? [];
        if (!Array.isArray(stored) || !stored.every(isVersion)) throw new ProblemError("unreadable", `The history of ${table} cannot be read.`);
        return stored;
    }
    const save = (table: string, versions: Version[]) => {
        const [original, ...others] = versions;
        return store.set(keyOf(table), original ? [original, ...others.slice(-KEPT_VERSIONS)] : []);
    };
    const add = (
        versions: Version[],
        state: VersionState,
        ribbon: OwnRibbon,
        sent: { between: OwnRibbon | null; base?: number } = { between: null },
    ): Version[] => [
        ...versions,
        {
            number: (versions.at(-1)?.number ?? 0) + 1,
            savedAt: new Date().toISOString(),
            state,
            file: ribbonFile(ribbon),
            modern: modernText(ribbon),
            ...(sent.between && { between: ribbonFile(sent.between) }),
            ...(sent.base && { base: sent.base }),
        },
    ];

    return {
        load,
        /**
         * Keeps what the environment holds and the draft, before anything is sent.
         * @param base The state the draft was made from.
         * @param between The step that is published before the draft, if there is one.
         * @param current What the environment holds: the base, or the draft when an earlier publish of it broke off.
         */
        async begin(table: string, { base, current, between, draft }: PublishStates): Promise<PublishBegun> {
            let versions = await load(table);
            const known = versions.length;
            if (!versions.length) versions = add(versions, "original", base);
            const isKnown = (version: Version) =>
                holds(version, current) || (version.between !== undefined && holds({ ...version, file: version.between }, current));
            const latest = () =>
                sinceLast(versions, ({ state }) => state !== "open")
                    .filter(isKnown)
                    .at(-1);
            if (!latest()) versions = add(versions, "found", current);
            const before = latest()?.number;
            if (!versions.slice(-1).some((newest) => holds(newest, draft))) versions = add(versions, "open", draft, { between, base: before });
            // The one from before is what the user can always return to.
            if (versions.slice(known).some((version) => !readable(version)))
                throw new ProblemError("unreadable", `The history cannot keep what ${table} has now.`);
            await save(table, versions);

            const inDoubt = sinceLast(versions, ({ state }) => SETTLED.has(state));
            const files = inDoubt.flatMap(({ state, between: step, file, modern }) =>
                (step && !SETTLED.has(state) ? [step, file] : [file]).map((each) => ({ file: each, modern })),
            );
            const ribbons = files.map(readable);
            return {
                number: versions.at(-1)?.number ?? 0,
                mayShow: ribbons.filter((ribbon) => ribbon !== null),
                isAfterFailure: ribbons.includes(null) || inDoubt.slice(0, -1).some(({ state }) => state === "open" || state === "missing"),
            };
        },
        /** Notes how the publish of a version ended. The original stays the original. */
        async finish(table: string, number: number, state: "proven" | "notVisible" | "missing"): Promise<void> {
            const versions = await load(table);
            const isIt = (version: Version) => version.number === number && version.state !== "original";
            await save(
                table,
                versions.map((version) => (isIt(version) ? { ...version, state } : version)),
            );
        },
    };
}
