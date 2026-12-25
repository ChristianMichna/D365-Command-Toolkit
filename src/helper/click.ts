/** What is known about one click on the button. A new click gets its own, so that what an earlier one still does cannot mix with it. */
export interface Click {
    startedAt: number;
    /** The functions the click should run and that nobody has seen starting yet. */
    missing: Set<string>;
    /** How many functions have started and not ended yet. */
    running: number;
    /** The functions have had the time they usually need to start. */
    isOverdue: boolean;
    /** The user has gone on to something else since. What happens from there on is probably not about the button. */
    isOver: boolean;
    hasFailed: boolean;
    /** The trial run had stepped in before the error, so the error may be about that. */
    isDoubtful: boolean;
    /** The log has said that answers are made up. */
    hasMadeUp: boolean;
    /** What was blocked, in the words of the user. */
    held: Set<string>;
    /** The same after the user has gone on. Nobody can tell whose doing it is. */
    heldLater: Set<string>;
    /** There was an error after the user has gone on. */
    hasFailedLater: boolean;
    lines: string[];
}

export const newClick = (functions: readonly string[]): Click => ({
    startedAt: performance.now(),
    missing: new Set(functions),
    running: 0,
    isOverdue: false,
    isOver: false,
    hasFailed: false,
    isDoubtful: false,
    hasMadeUp: false,
    held: new Set(),
    heldLater: new Set(),
    hasFailedLater: false,
    lines: [],
});

export type Result = "running" | "failed" | "silent" | "clean";

export function resultOf({ running, isOverdue, hasFailed, missing }: Click, functions: readonly string[]): Result {
    const mayStart = !isOverdue && (missing.size > 0 || !functions.length);
    if (running > 0 || (mayStart && !hasFailed)) return "running";
    if (hasFailed) return "failed";
    return missing.size ? "silent" : "clean";
}
