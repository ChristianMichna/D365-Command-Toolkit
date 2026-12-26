/** What the tool itself finds wrong. The window explains it in the user's language; the message holds the technical details. */
export type Problem =
    | "timeLimit"
    | "unreadable"
    | "draftUnread"
    | "outdatedPlan"
    | "failingPlan"
    | "incomplete"
    | "noBar"
    | "otherEnvironment"
    | "noSvg"
    | "nameTaken"
    | "notInSolution"
    | "busy"
    | "noTransactions";

export class ProblemError extends Error {
    constructor(
        readonly problem: Problem,
        message: string,
    ) {
        super(message);
    }
}

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));
