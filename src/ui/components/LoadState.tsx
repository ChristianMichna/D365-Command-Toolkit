import type { Loadable } from "../../app/ribbonStore";
import { useMessages } from "../i18n";

/** Says that something is loading or why it failed. Shows nothing once the current answer is there. */
export function LoadState({ of, onRetry }: { of: Loadable<unknown>; onRetry: () => void }) {
    const m = useMessages().load;
    const outdated = of.status === "ready" && of.outdated;
    if (of.status === "loading" || outdated)
        return (
            <p className="hint" role="status">
                {outdated ? m.refreshing : m.loading}
            </p>
        );
    if (of.status !== "failed") return null;
    return (
        <div className="failure" role="alert">
            {of.reason !== "error" && <span>{m.problems[of.reason]}</span>}
            {of.reason !== "timeLimit" && <span className={of.reason === "error" ? undefined : "secondary"}>{of.message}</span>}
            <button type="button" className="button" onClick={onRetry}>
                {m.retry}
            </button>
        </div>
    );
}
