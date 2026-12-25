import { ProblemError } from "../core/errors";
import type { Environment } from "../core/ports";
import { within } from "./within";

/** PPTB may be connected with another environment by now than the one the window was opened for. Nothing may be written there. */
export async function checkConnection(
    host: { loadEnvironment: () => Promise<Environment | null> },
    timeLimitMs: number,
    expected: Environment | null | undefined,
): Promise<Environment> {
    const now = await within(timeLimitMs, host.loadEnvironment());
    if (!now || now.url !== expected?.url)
        throw new ProblemError(
            "otherEnvironment",
            `Connected with ${now?.url ?? "nothing"}. The window was opened for ${expected?.url ?? "an unknown environment"}.`,
        );
    return now;
}
