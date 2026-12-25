/** What is known about one click on the button. A new click gets its own, so that what an earlier one still does cannot mix with it. */
export interface Click {
    startedAt: number;
    /** How many of its functions have started and not ended yet. */
    running: number;
    hasSeenFunction: boolean;
    /** It has had the time a function usually needs to start. */
    isOverdue: boolean;
    hasFailed: boolean;
    /** The error came after a made-up answer, so it may be about that. */
    isDoubtful: boolean;
    /** Whether a script has got an answer that did not come from the server. */
    hasMadeUp: boolean;
    /** What was blocked, in the words of the user. */
    held: Set<string>;
    lines: string[];
}

export const newClick = (): Click => ({
    startedAt: performance.now(),
    running: 0,
    hasSeenFunction: false,
    isOverdue: false,
    hasFailed: false,
    isDoubtful: false,
    hasMadeUp: false,
    held: new Set(),
    lines: [],
});

export type Result = "running" | "failed" | "silent" | "clean";

/** `hasActions` tells whether the click should run any function at all. */
export function resultOf(click: Click, hasActions: boolean): Result {
    if (click.running > 0 || (!click.hasSeenFunction && !click.isOverdue)) return "running";
    if (click.hasFailed) return "failed";
    return hasActions && !click.hasSeenFunction ? "silent" : "clean";
}
