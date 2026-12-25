import { ProblemError } from "../core/errors";

/** The owner's rule: nobody waits longer than this for a query. */
export const TIME_LIMIT_MS = 30_000;

/** The host cannot cancel a request, so a late answer is ignored. */
export async function within<T>(limitMs: number, work: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new ProblemError("timeLimit", `Dataverse did not answer within ${limitMs / 1000} seconds.`)), limitMs);
    });
    try {
        return await Promise.race([work, limit]);
    } finally {
        clearTimeout(timer);
    }
}
